import nodemailer from "nodemailer";

function getTransporter() {
  const emailUser = process.env.EMAIL_NAME?.trim();
  const emailPass = process.env.EMAIL_PASS?.trim();

  if (!emailUser || !emailPass) {
    throw new Error(
      "EMAIL_NAME and EMAIL_PASS must be configured in .env to send emails.",
    );
  }

  const customHost = process.env.EMAIL_HOST?.trim();
  const customPort = process.env.EMAIL_PORT
    ? Number(process.env.EMAIL_PORT)
    : 465;

  if (customHost) {
    return nodemailer.createTransport({
      host: customHost,
      port: customPort,
      secure: customPort === 465,
      auth: {
        user: emailUser,
        pass: emailPass,
      },
    });
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: emailUser,
      pass: emailPass,
    },
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendVerificationEmail(params: {
  to: string;
  name?: string | null;
  verificationUrl: string;
}) {
  const fromEmail = process.env.EMAIL_NAME?.trim();
  if (!fromEmail) {
    throw new Error("EMAIL_NAME is not configured.");
  }

  const transporter = getTransporter();
  const safeName = escapeHtml(params.name?.trim() || "there");
  const safeUrl = params.verificationUrl;

  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#0b0c0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4f4f5;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b0c0f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#13151b;border:1px solid #242731;border-radius:16px;padding:32px;">
            <tr>
              <td style="padding-bottom:20px;">
                <span style="font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">
                  Meet<span style="color:#fb923c;">uplex</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="font-size:20px;font-weight:700;color:#ffffff;padding-bottom:12px;">
                Verify your email address
              </td>
            </tr>
            <tr>
              <td style="font-size:14px;line-height:1.6;color:#a1a1aa;padding-bottom:24px;">
                Hi ${safeName},<br/><br/>
                Thanks for signing up for <strong style="color:#f4f4f5;">Meetuplex</strong>. Please confirm your email address by clicking the button below to activate your account and access your event workspaces.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:24px;">
                <a href="${safeUrl}" style="display:inline-block;background-color:#f97316;color:#0b0c0f;font-size:14px;font-weight:700;text-decoration:none;padding:12px 28px;border-radius:10px;">
                  Verify Email Address
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.6;color:#71717a;border-top:1px solid #242731;padding-top:18px;word-break:break-all;">
                If the button doesn't work, copy and paste this link into your browser:<br/>
                <a href="${safeUrl}" style="color:#fb923c;text-decoration:underline;">${safeUrl}</a>
              </td>
            </tr>
            <tr>
              <td style="font-size:11px;color:#52525b;padding-top:16px;">
                If you didn't create a Meetuplex account, you can safely ignore this email.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
  `.trim();

  const text = `Hi ${params.name?.trim() || "there"},\n\nPlease verify your Meetuplex account by opening this link:\n${safeUrl}\n\nIf you didn't sign up for Meetuplex, you can ignore this email.`;

  await transporter.sendMail({
    from: `"Meetuplex" <${fromEmail}>`,
    to: params.to,
    subject: "Verify your Meetuplex email address",
    text,
    html,
  });
}
