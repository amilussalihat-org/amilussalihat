export type EmailProviderKind = "resend" | "brevo" | "none";

export interface EmailProviderStatus {
  enabled: boolean;
  provider: EmailProviderKind;
  fromAddress: string;
}

const DEFAULT_EMAIL_FROM = "Amilus Salihat <noreply@amilussalihat.org>";

function parseSenderIdentity(rawFrom: string): { name: string; email: string; formatted: string } {
  const clean = (rawFrom || DEFAULT_EMAIL_FROM).trim();
  const match = /^(.*?)<([^<>@\s]+@[^<>@\s]+)>\s*$/.exec(clean);
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, "") || "Amilus Salihat";
    const email = match[2].trim();
    return { name, email, formatted: `${name} <${email}>` };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { name: "Amilus Salihat", email: clean, formatted: `Amilus Salihat <${clean}>` };
  }
  return {
    name: "Amilus Salihat",
    email: "noreply@amilussalihat.org",
    formatted: DEFAULT_EMAIL_FROM,
  };
}

export function getEmailProviderStatus(env: Env): EmailProviderStatus {
  const resendKey = (env.RESEND_API_KEY ?? "").trim();
  const brevoKey = (env.BREVO_API_KEY ?? "").trim();
  const sender = parseSenderIdentity(env.EMAIL_FROM ?? "");

  if (resendKey) {
    return { enabled: true, provider: "resend", fromAddress: sender.formatted };
  }
  if (brevoKey) {
    return { enabled: true, provider: "brevo", fromAddress: sender.formatted };
  }
  return { enabled: false, provider: "none", fromAddress: sender.formatted };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildResetEmailContent(opts: {
  fullName: string;
  resetUrl: string;
  expiresMinutes: number;
}): { subject: string; html: string; text: string } {
  const greetingName = opts.fullName.trim() || "সম্মানিত সদস্য";
  const safeName = escapeHtml(greetingName);
  const safeUrl = escapeHtml(opts.resetUrl);
  const mins = opts.expiresMinutes;

  const subject = "পাসওয়ার্ড রিসেট করুন | Reset your Amilus Salihat password";
  const text = [
    `আসসালামু আলাইকুম ${greetingName},`,
    "",
    "আপনার আমিলুস সালিহাত (Amilus Salihat) অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার অনুরোধ পাওয়া গেছে।",
    `নিচের লিংকে ক্লিক করে নতুন পাসওয়ার্ড সেট করুন (মেয়াদ: ${mins} মিনিট):`,
    opts.resetUrl,
    "",
    "আপনি যদি এই অনুরোধ না করে থাকেন, অনুগ্রহ করে ইমেইলটি উপেক্ষা করুন — আপনার বর্তমান পাসওয়ার্ড অপরিবর্তিত থাকবে।",
    "",
    "— আমিলুস সালিহাত (Amilus Salihat)",
    "https://www.amilussalihat.org/",
  ].join("\n");

  const html = `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#FFF3E3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',Arial,sans-serif;color:#1F2421;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5D9C5;border-radius:18px;overflow:hidden;">
    <tr>
      <td style="background:#0F5E45;padding:20px 26px;color:#FFFFFF;">
        <div style="font-size:20px;font-weight:700;line-height:1.3;">আমিলুস সালিহাত · Amilus Salihat</div>
        <div style="font-size:12px;opacity:0.9;margin-top:4px;">কুরআনের আলোকে সমাজ গঠন ও মানবসেবা</div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px;font-size:15px;line-height:1.7;">
        <p style="margin:0 0 14px;">আসসালামু আলাইকুম <strong>${safeName}</strong>,</p>
        <p style="margin:0 0 14px;">আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার অনুরোধ পাওয়া গেছে। নতুন পাসওয়ার্ড সেট করতে নিচের বাটনে ক্লিক করুন:</p>
        <p style="margin:22px 0;text-align:center;">
          <a href="${safeUrl}" style="display:inline-block;background:#0F5E45;color:#FFFFFF;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:12px;font-size:14px;">
            নতুন পাসওয়ার্ড সেট করুন / Reset Password
          </a>
        </p>
        <p style="margin:0 0 12px;font-size:13px;color:#55605A;">
          এই লিংকটি আগামী <strong>${mins} মিনিট</strong> কার্যকর থাকবে এবং একবারই ব্যবহার করা যাবে। বাটন কাজ না করলে নিচের ঠিকানাটি ব্রাউজারে খুলুন:
        </p>
        <p style="margin:0 0 16px;font-size:12px;word-break:break-all;background:#FAF5EC;padding:10px 12px;border-radius:10px;border:1px solid #EDE2CE;">
          <a href="${safeUrl}" style="color:#0F5E45;">${safeUrl}</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6A736D;border-top:1px solid #EEE3D1;padding-top:14px;">
          If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

export async function sendPasswordResetEmail(
  env: Env,
  opts: { to: string; fullName: string; resetUrl: string; expiresMinutes: number }
): Promise<{
  sent: boolean;
  configured: boolean;
  provider: EmailProviderKind;
  error?: string;
}> {
  const status = getEmailProviderStatus(env);
  if (!status.enabled) {
    return {
      sent: false,
      configured: false,
      provider: "none",
      error: "Email delivery service is not configured.",
    };
  }

  const content = buildResetEmailContent(opts);
  const sender = parseSenderIdentity(env.EMAIL_FROM ?? "");

  if (status.provider === "resend") {
    const apiKey = (env.RESEND_API_KEY ?? "").trim();
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: sender.formatted,
        to: [opts.to],
        subject: content.subject,
        html: content.html,
        text: content.text,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(
        JSON.stringify({
          level: "error",
          message: "resend email delivery failed",
          status: res.status,
          detail: errBody.slice(0, 400),
        })
      );
      return {
        sent: false,
        configured: true,
        provider: "resend",
        error: `Email delivery failed (${res.status}).`,
      };
    }

    return { sent: true, configured: true, provider: "resend" };
  }

  // Brevo v3 SMTP HTTP API
  const brevoKey = (env.BREVO_API_KEY ?? "").trim();
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": brevoKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: sender.name, email: sender.email },
      to: [{ email: opts.to, name: opts.fullName || opts.to }],
      subject: content.subject,
      htmlContent: content.html,
      textContent: content.text,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    console.error(
      JSON.stringify({
        level: "error",
        message: "brevo email delivery failed",
        status: res.status,
        detail: errBody.slice(0, 400),
      })
    );
    return {
      sent: false,
      configured: true,
      provider: "brevo",
      error: `Email delivery failed (${res.status}).`,
    };
  }

  return { sent: true, configured: true, provider: "brevo" };
}
