/**
 * Optional runtime secrets & configuration bindings for Google OAuth and transactional email.
 * Kept outside auto-generated `worker-configuration.d.ts` so `npx wrangler types` never overwrites them.
 */
interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
}
