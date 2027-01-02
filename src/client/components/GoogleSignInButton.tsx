export function formatOAuthErrorMessage(
  code: string | null | undefined,
  t: (bn: string, en: string) => string
): string | null {
  switch ((code ?? "").trim()) {
    case "":
      return null;
    case "google_not_configured":
      return t(
        "Google লগইন চালু করতে Cloudflare Secrets-এ GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET সেট করতে হবে।",
        "Google Sign-In requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to be configured in Cloudflare Secrets."
      );
    case "access_denied":
      return t(
        "Google সাইন-ইন বাতিল করা হয়েছে। চাইলে আবার চেষ্টা করুন অথবা ইমেইল দিয়ে লগইন করুন।",
        "Google sign-in was cancelled. You can try again or sign in with email."
      );
    case "invalid_state":
      return t(
        "নিরাপত্তা যাচাইয়ের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Google বাটনে ক্লিক করুন।",
        "Security state expired or mismatched. Please click Continue with Google again."
      );
    case "email_unverified":
      return t(
        "এই Google অ্যাকাউন্টের ইমেইল যাচাইকৃত নয়। অনুগ্রহ করে একটি ভেরিফায়েড Google অ্যাকাউন্ট ব্যবহার করুন।",
        "Your Google account email is not verified. Please use a verified Google account."
      );
    case "account_suspended":
      return t(
        "এই অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা রয়েছে।",
        "This account is currently suspended."
      );
    default:
      return t(
        "Google দিয়ে সাইন-ইন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
        "Could not complete Google sign-in. Please try again."
      );
  }
}

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

interface GoogleSignInButtonProps {
  nextPath?: string;
  label: string;
  googleEnabled?: boolean;
  t: (bn: string, en: string) => string;
  onUnavailable?: (message: string) => void;
  testId?: string;
}

export function GoogleSignInButton({
  nextPath = "/profile",
  label,
  googleEnabled,
  t,
  onUnavailable,
  testId = "google-signin-button",
}: GoogleSignInButtonProps) {
  const startHref = `/api/auth/google/start?next=${encodeURIComponent(nextPath || "/profile")}`;

  if (googleEnabled === false) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={() => {
          onUnavailable?.(formatOAuthErrorMessage("google_not_configured", t) ?? "");
        }}
        className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-soft)] bg-[#C6B199] px-4 py-2.5 text-sm font-semibold text-[#17201c] shadow-xs transition-colors hover:bg-[#B8A186] dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] dark:hover:bg-white/15 cursor-pointer"
      >
        <GoogleLogoSvg />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <a
      href={startHref}
      data-testid={testId}
      className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-soft)] bg-[#C6B199] px-4 py-2.5 text-sm font-semibold text-[#17201c] shadow-xs transition-colors hover:bg-[#B8A186] dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] dark:hover:bg-white/15"
    >
      <GoogleLogoSvg />
      <span>{label}</span>
    </a>
  );
}
