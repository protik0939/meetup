import crypto from "node:crypto";

export interface WebPushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  badge?: string;
  image?: string;
  tag?: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  gone: boolean;
  error?: string;
}

function toBase64Url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

function hmacSha256(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

export function getVapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() ||
    (process.env.ADMIN_EMAIL ? `mailto:${process.env.ADMIN_EMAIL.trim()}` : "") ||
    "mailto:notifications@meetup.local";

  const configured =
    Boolean(publicKey) &&
    Boolean(privateKey) &&
    !publicKey.includes("your-vapid") &&
    !privateKey.includes("your-vapid");

  return { publicKey, privateKey, subject, configured };
}

function createVapidJwt(
  endpoint: string,
  publicKeyB64: string,
  privateKeyB64: string,
  subject: string,
): string {
  const origin = new URL(endpoint).origin;
  const pubBuf = fromBase64Url(publicKeyB64);
  const privBuf = fromBase64Url(privateKeyB64);

  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error("VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 key.");
  }
  if (privBuf.length !== 32) {
    throw new Error("VAPID_PRIVATE_KEY must be a 32-byte P-256 private key.");
  }

  const x = toBase64Url(pubBuf.subarray(1, 33));
  const y = toBase64Url(pubBuf.subarray(33, 65));
  const d = toBase64Url(privBuf);

  const privateKey = crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });

  const header = toBase64Url(
    Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const claims = toBase64Url(
    Buffer.from(
      JSON.stringify({
        aud: origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: subject,
      }),
    ),
  );

  const unsigned = `${header}.${claims}`;
  const signature = crypto.sign("sha256", Buffer.from(unsigned), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });

  return `${unsigned}.${toBase64Url(signature)}`;
}

/**
 * RFC 8291 Web Push Content Encryption (aes128gcm) using pure Node.js crypto.
 */
function encryptPayloadAes128Gcm(
  subscription: WebPushSubscriptionInput,
  payloadJson: string,
): Buffer {
  const uaPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);

  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);

  // HKDF-Extract & Expand for IKM (RFC 8291 Section 3.3)
  const prkKey = hmacSha256(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPublic,
    asPublic,
  ]);
  const ikm = hmacSha256(prkKey, Buffer.concat([keyInfo, Buffer.from([0x01])]));

  // Content encryption key & nonce (RFC 8188 + RFC 8291 Section 3.4)
  const salt = crypto.randomBytes(16);
  const prk = hmacSha256(salt, ikm);
  const cek = hmacSha256(
    prk,
    Buffer.concat([
      Buffer.from("Content-Encoding: aes128gcm\0", "utf8"),
      Buffer.from([0x01]),
    ]),
  ).subarray(0, 16);

  const nonce = hmacSha256(
    prk,
    Buffer.concat([
      Buffer.from("Content-Encoding: nonce\0", "utf8"),
      Buffer.from([0x01]),
    ]),
  ).subarray(0, 12);

  // Delimiter 0x02 marks final record
  const plaintext = Buffer.concat([
    Buffer.from(payloadJson, "utf8"),
    Buffer.from([0x02]),
  ]);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // RFC 8188 aes128gcm header: salt(16) || rs(4) || idlen(1) || keyid(65)
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  const header = Buffer.concat([
    salt,
    rs,
    Buffer.from([asPublic.length]),
    asPublic,
  ]);

  return Buffer.concat([header, ciphertext, authTag]);
}

export async function sendWebPush(
  subscription: WebPushSubscriptionInput,
  payload: WebPushPayload,
): Promise<WebPushSendResult> {
  const { publicKey, privateKey, subject, configured } = getVapidConfig();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      gone: false,
      error: "VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not configured.",
    };
  }

  try {
    const jwt = createVapidJwt(
      subscription.endpoint,
      publicKey,
      privateKey,
      subject,
    );
    const body = encryptPayloadAes128Gcm(
      subscription,
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/dashboard",
        icon: payload.icon ?? "/Logo.png",
        badge: payload.badge ?? "/Logo.png",
        image: payload.image ?? undefined,
        tag: payload.tag ?? "meetup-notification",
      }),
    );

    const res = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        TTL: "86400",
        Urgency: "normal",
        Authorization: `vapid t=${jwt}, k=${publicKey}`,
      },
      body: new Uint8Array(body),
    });

    if (res.ok) {
      return { ok: true, status: res.status, gone: false };
    }

    const gone = res.status === 404 || res.status === 410;
    const text = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      gone,
      error: text || `Push service responded with ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      gone: false,
      error: err instanceof Error ? err.message : "Push dispatch failed",
    };
  }
}
