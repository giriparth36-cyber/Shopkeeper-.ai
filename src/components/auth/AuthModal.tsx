import React, {useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {AuthState} from '../../hooks/useAuth';
import type {Language} from '../../i18n';
import {turnstileSiteKey} from '../../lib/supabase';
import {TurnstileWidget} from './TurnstileWidget';

export type AuthModalMode = 'login' | 'signup' | 'forgot';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  onClose: () => void;
  auth: AuthState;
  language: Language;
  onOpenCloudGuide: () => void;
  onOpenOnboarding: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  onClose,
  auth,
  language,
  onOpenCloudGuide,
  onOpenOnboarding,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'error' | 'success'; text: string} | null>(null);

  if (!open) return null;

  const isHi = language === 'hi';

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setFeedback(null);
    setCaptchaToken(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!auth.isCloudEnabled) {
      setFeedback({
        type: 'error',
        text: isHi
          ? 'क्लाउड लॉगिन के लिए पहले Settings → Cloud Sync में Supabase सेट करें।'
          : 'Configure Supabase in Settings → Cloud Sync to enable cloud sign-in.',
      });
      return;
    }

    if (mode === 'forgot') {
      if (!email.trim()) {
        setFeedback({type: 'error', text: isHi ? 'कृपया ईमेल डालें।' : 'Please enter your email address.'});
        return;
      }
      setSubmitting(true);
      try {
        const res = await auth.sendPasswordReset(email);
        if (res.error) {
          setFeedback({type: 'error', text: res.error});
        } else {
          setFeedback({
            type: 'success',
            text: isHi
              ? 'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है।'
              : 'Password reset link sent to your email address.',
          });
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (turnstileSiteKey && !captchaToken) {
      setFeedback({
        type: 'error',
        text: isHi
          ? 'कृपया सुरक्षा सत्यापन (Turnstile) पूरा करें।'
          : 'Please complete the Turnstile security check.',
      });
      return;
    }

    if (mode === 'signup') {
      const cleanPhone = phone.replace(/\D/g, '');
      if (!fullName.trim()) {
        setFeedback({type: 'error', text: isHi ? 'कृपया पूरा नाम डालें।' : 'Please enter your full name.'});
        return;
      }
      if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
        setFeedback({
          type: 'error',
          text: isHi ? 'सही 10-अंकों का मोबाइल नंबर डालें।' : 'Enter a valid 10-digit Indian mobile number.',
        });
        return;
      }
      if (password.length < 8) {
        setFeedback({
          type: 'error',
          text: isHi ? 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' : 'Password must be at least 8 characters.',
        });
        return;
      }

      setSubmitting(true);
      try {
        const res = await auth.signUp({
          email,
          password,
          fullName,
          phone: cleanPhone,
          captchaToken: captchaToken ?? undefined,
        });
        if (res.error) {
          setFeedback({type: 'error', text: res.error});
        } else if (res.needsEmailVerification) {
          setFeedback({
            type: 'success',
            text: isHi
              ? 'खाता बन गया! लॉगिन करने से पहले ईमेल वेरिफाई करें।'
              : 'Account created! Please verify your email inbox, then sign in.',
          });
        } else {
          onClose();
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Login
    setSubmitting(true);
    try {
      const res = await auth.signIn(email, password, captchaToken ?? undefined);
      if (res.error) {
        setFeedback({type: 'error', text: res.error});
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="StockSmart AI" className="h-8 w-8 rounded-lg" />
            <div>
              <h2 id="auth-modal-title" className="font-display text-base font-bold text-[#0F172A]">
                {mode === 'login'
                  ? isHi
                    ? 'क्लाउड अकाउंट लॉगिन'
                    : 'Sign In to Cloud Sync'
                  : mode === 'signup'
                    ? isHi
                      ? 'नया स्टोर अकाउंट बनाएं'
                      : 'Create Store Account'
                    : isHi
                      ? 'पासवर्ड रीसेट करें'
                      : 'Reset Password'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'ऑफ़लाइन-फर्स्ट डेटा + सुरक्षित क्लाउड बैकअप'
                  : 'Local-first storage with encrypted cloud backup'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                {id: 'login', label: isHi ? 'लॉगिन' : 'Login'},
                {id: 'signup', label: isHi ? 'साइन अप' : 'Sign Up'},
                {id: 'forgot', label: isHi ? 'रीसेट' : 'Forgot'},
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchMode(item.id)}
                className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === item.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Offline-Only Notice when Supabase is not configured */}
          {!auth.isCloudEnabled && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-semibold">
                <CloudOff className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                <span>
                  {isHi
                    ? 'ऑफ़लाइन-ओनली मोड चालू है (Supabase कॉन्फ़िगर नहीं है)'
                    : 'Running in Offline-Only Mode (Supabase not configured)'}
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-amber-900">
                {isHi
                  ? 'आप बिना क्लाउड लॉगिन के पूरी दुकान ऑफ़लाइन चला सकते हैं, या Cloud Sync गाइड देखकर Supabase जोड़ सकते हैं।'
                  : 'You can run your store fully offline right now, or connect Supabase anytime from Cloud Sync settings.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOnboarding();
                  }}
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {isHi ? 'ऑफ़लाइन स्टोर सेटअप करें' : 'Run Offline Store Setup'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCloudGuide();
                  }}
                  className="inline-flex min-h-[36px] items-center rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  {isHi ? 'Supabase सेटअप गाइड' : 'Supabase Setup Guide'}
                </button>
              </div>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {isHi ? 'पूरा नाम' : 'Full Name'}
                  </label>
                  <div className="relative mt-1">
                    <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Rajesh Sharma"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {isHi ? 'मोबाइल नंबर (+91)' : 'Mobile Number (+91)'}
                  </label>
                  <div className="relative mt-1">
                    <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9820411234"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'ईमेल एड्रेस' : 'Email Address'}
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@shop.in"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isHi ? 'पासवर्ड' : 'Password'}
                </label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && <TurnstileWidget onToken={setCaptchaToken} />}

            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-800'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !auth.isCloudEnabled}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mode === 'forgot' ? (
                <KeyRound className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span>
                {submitting
                  ? isHi
                    ? 'प्रोसेस हो रहा है…'
                    : 'Please wait…'
                  : mode === 'login'
                    ? isHi
                      ? 'साइन इन करें'
                      : 'Sign In'
                    : mode === 'signup'
                      ? isHi
                        ? 'अकाउंट बनाएं'
                        : 'Create Account'
                      : isHi
                        ? 'रीसेट लिंक भेजें'
                        : 'Send Reset Link'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
