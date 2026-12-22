import crypto from "node:crypto";

function toBase64Url(buf) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

const ecdh = crypto.createECDH("prime256v1");
ecdh.generateKeys();

const publicKey = toBase64Url(ecdh.getPublicKey());
const privateKey = toBase64Url(ecdh.getPrivateKey());
const cronSecret = crypto.randomBytes(24).toString("base64url");

console.log("\nAdd these values to your .env file:\n");
console.log(`VAPID_PUBLIC_KEY="${publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${privateKey}"`);
console.log(`VAPID_SUBJECT="mailto:admin@example.com"`);
console.log(`CRON_SECRET="${cronSecret}"\n`);
