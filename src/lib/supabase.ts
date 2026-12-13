import {createClient, type SupabaseClient} from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
const rawTurnstileKey =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? '';

function isConfiguredValue(val: string, placeholder: string): boolean {
  return val.length > 0 && val !== placeholder && !val.startsWith('YOUR_');
}

export const SUPABASE_URL_CONFIGURED = isConfiguredValue(rawUrl, 'MY_SUPABASE_URL');
export const SUPABASE_KEY_CONFIGURED = isConfiguredValue(rawAnonKey, 'MY_SUPABASE_ANON_KEY');
export const isCloudEnabled = SUPABASE_URL_CONFIGURED && SUPABASE_KEY_CONFIGURED;
export const turnstileSiteKey = isConfiguredValue(rawTurnstileKey, 'MY_TURNSTILE_SITE_KEY')
  ? rawTurnstileKey
  : null;

/**
 * Browser Supabase client using public anon credentials only.
 * Gracefully returns null in Offline-Only mode when VITE_SUPABASE_URL or
 * VITE_SUPABASE_ANON_KEY is not configured.
 * SECURITY: Never reference SUPABASE_SERVICE_ROLE_KEY or GEMINI_API_KEY in frontend code.
 */
export const supabase: SupabaseClient | null = isCloudEnabled
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export interface CloudConfigStatus {
  isCloudEnabled: boolean;
  hasUrl: boolean;
  hasAnonKey: boolean;
  hasTurnstile: boolean;
  projectHost: string | null;
}

export function getCloudConfigStatus(): CloudConfigStatus {
  let projectHost: string | null = null;
  if (SUPABASE_URL_CONFIGURED) {
    try {
      projectHost = new URL(rawUrl).host;
    } catch {
      projectHost = null;
    }
  }
  return {
    isCloudEnabled,
    hasUrl: SUPABASE_URL_CONFIGURED,
    hasAnonKey: SUPABASE_KEY_CONFIGURED,
    hasTurnstile: Boolean(turnstileSiteKey),
    projectHost,
  };
}
