import {useCallback, useEffect, useState} from 'react';
import type {Session, User} from '@supabase/supabase-js';
import {isCloudEnabled, supabase} from '../lib/supabase';
import {performSecureDeviceLogout} from '../lib/syncEngine';

export interface LocalUserProfile {
  fullName: string;
  email: string;
  phone: string;
  role: 'owner' | 'manager' | 'staff';
}

const PROFILE_STORAGE_KEY = 'stocksmart_local_user_profile';

function loadSavedLocalProfile(): LocalUserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalUserProfile>;
      return {
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
        email: typeof parsed.email === 'string' ? parsed.email : '',
        phone: typeof parsed.phone === 'string' ? parsed.phone : '',
        role:
          parsed.role === 'manager' || parsed.role === 'staff' ? parsed.role : 'owner',
      };
    }
  } catch {
    // Ignore malformed storage
  }
  return {fullName: '', email: '', phone: '', role: 'owner'};
}

export interface AuthState {
  isCloudEnabled: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  localProfile: LocalUserProfile;
  saveUserProfile: (profile: LocalUserProfile) => Promise<void>;
  signIn: (email: string, password: string, captchaToken?: string) => Promise<{error: string | null}>;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    captchaToken?: string;
  }) => Promise<{error: string | null; needsEmailVerification?: boolean}>;
  sendPasswordReset: (email: string) => Promise<{error: string | null}>;
  logoutAndWipeDevice: () => Promise<void>;
}

export function useAuth(): AuthState {
  const [loading, setLoading] = useState<boolean>(isCloudEnabled);
  const [session, setSession] = useState<Session | null>(null);
  const [localProfile, setLocalProfile] = useState<LocalUserProfile>(loadSavedLocalProfile);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    void supabase.auth.getSession().then(({data}) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      if (data.session?.user) {
        const meta = data.session.user.user_metadata ?? {};
        setLocalProfile((prev) => ({
          fullName: prev.fullName || String(meta.full_name ?? ''),
          email: data.session?.user.email ?? prev.email,
          phone: prev.phone || String(meta.phone ?? ''),
          role: prev.role,
        }));
      }
      setLoading(false);
    });

    const {
      data: {subscription},
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      if (nextSession?.user) {
        const meta = nextSession.user.user_metadata ?? {};
        setLocalProfile((prev) => ({
          fullName: prev.fullName || String(meta.full_name ?? ''),
          email: nextSession.user.email ?? prev.email,
          phone: prev.phone || String(meta.phone ?? ''),
          role: prev.role,
        }));
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const saveUserProfile = useCallback(async (profile: LocalUserProfile) => {
    setLocalProfile(profile);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage failures
    }

    if (supabase && session?.user) {
      await supabase
        .from('profiles')
        .upsert({
          id: session.user.id,
          full_name: profile.fullName.trim(),
          phone: profile.phone.trim(),
          email: profile.email.trim() || session.user.email,
          updated_at: new Date().toISOString(),
        });
    }
  }, [session]);

  const signIn = useCallback(
    async (email: string, password: string, captchaToken?: string) => {
      if (!supabase) {
        return {error: 'Cloud Auth is unavailable in Offline-Only mode.'};
      }
      const {error} = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: captchaToken ? {captchaToken} : undefined,
      });
      return {error: error ? error.message : null};
    },
    [],
  );

  const signUp = useCallback(
    async (params: {
      email: string;
      password: string;
      fullName: string;
      phone: string;
      captchaToken?: string;
    }) => {
      if (!supabase) {
        return {error: 'Cloud Auth is unavailable in Offline-Only mode.'};
      }
      const {data, error} = await supabase.auth.signUp({
        email: params.email.trim(),
        password: params.password,
        options: {
          data: {
            full_name: params.fullName.trim(),
            phone: params.phone.trim(),
          },
          captchaToken: params.captchaToken,
        },
      });
      if (error) {
        return {error: error.message};
      }
      const nextProfile: LocalUserProfile = {
        fullName: params.fullName.trim(),
        email: params.email.trim(),
        phone: params.phone.trim(),
        role: 'owner',
      };
      setLocalProfile(nextProfile);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
      } catch {
        // Ignore
      }
      return {
        error: null,
        needsEmailVerification: !data.session,
      };
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) {
      return {error: 'Cloud Auth is unavailable in Offline-Only mode.'};
    }
    const {error} = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    return {error: error ? error.message : null};
  }, []);

  const logoutAndWipeDevice = useCallback(async () => {
    await performSecureDeviceLogout();
    setSession(null);
    setLocalProfile({fullName: '', email: '', phone: '', role: 'owner'});
  }, []);

  return {
    isCloudEnabled,
    loading,
    session,
    user: session?.user ?? null,
    localProfile,
    saveUserProfile,
    signIn,
    signUp,
    sendPasswordReset,
    logoutAndWipeDevice,
  };
}
