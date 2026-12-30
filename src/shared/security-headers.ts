// SHA-256 digest of the single-line boot script in `index.html` (kept in sync by `scripts/prerender-home.mjs`).
export const BOOT_SCRIPT_CSP_HASH = "sha256-ApTM88rYZtXq+G/6k3GPSTT1tVd4BCplfjaYf4c+lYE=";

export function buildContentSecurityPolicy(scriptHashes: readonly string[] = [BOOT_SCRIPT_CSP_HASH]): string {
  const scriptSrcTokens = [
    "'self'",
    ...scriptHashes.map((h) => `'${h}'`),
    "https://static.cloudflareinsights.com",
  ].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scriptSrcTokens}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https://everyayah.com https://verses.quran.com https://audio.qurancdn.com https://download.quranicaudio.com",
    "connect-src 'self' data: blob: https://api.cloudinary.com https://api.qurancdn.com https://everyayah.com https://verses.quran.com https://audio.qurancdn.com https://download.quranicaudio.com https://fonts.googleapis.com https://fonts.gstatic.com https://cloudflareinsights.com https://static.cloudflareinsights.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
    "frame-ancestors 'self'",
    "worker-src 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function buildSecurityHeaders(
  scriptHashes: readonly string[] = [BOOT_SCRIPT_CSP_HASH]
): Record<string, string> {
  return {
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
    "Content-Security-Policy": buildContentSecurityPolicy(scriptHashes),
  };
}

export const SECURITY_HEADERS: Record<string, string> = buildSecurityHeaders();

export function renderPublicHeadersFile(
  scriptHashes: readonly string[] = [BOOT_SCRIPT_CSP_HASH]
): string {
  const headers = buildSecurityHeaders(scriptHashes);
  const globalHeaderLines = Object.entries(headers)
    .map(([key, value]) => `  ${key}: ${value}`)
    .join("\n");

  return `/*\n${globalHeaderLines}\n\n/logo-96.webp\n  Cache-Control: public, max-age=31536000, immutable\n\n/sw.js\n  Cache-Control: no-cache, no-store, must-revalidate\n`;
}
