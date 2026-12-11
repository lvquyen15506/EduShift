/** Build-time public site settings (NEXT_PUBLIC_* values are inlined by Next.js). */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || 'support@edushift.site';
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'http://localhost:3000').replace(
  /\/+$/,
  '',
);
export const LEGAL_EFFECTIVE_DATE = '11/12/2026';
