import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  LogIn,
  LogOut,
  ShieldAlert,
  Sparkles,
  Store,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type BusinessRecord,
} from '../../db/offlineDb';
import type {AuthState} from '../../hooks/useAuth';
import type {Language} from '../../i18n';
import {
  BUSINESS_CATEGORIES,
  getDefaultBatchExpiryForCategory,
  isSafeLogoDataUrl,
  processLogoImageFile,
  type BusinessCategory,
} from '../../lib/categoryDefaults';

interface ProfileSectionProps {
  auth: AuthState;
  realBusiness: BusinessRecord | null;
  language: Language;
  proMode: boolean;
  enableBatchExpiry: boolean;
  onApplyCategoryBatchDefault: (enabled: boolean) => void;
  onOpenAuth: () => void;
  onOpenOnboarding: () => void;
  onDeviceWiped: () => void;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const ProfileSection: React.FC<ProfileSectionProps> = ({
  auth,
  realBusiness,
  language,
  proMode,
  enableBatchExpiry,
  onApplyCategoryBatchDefault,
  onOpenAuth,
  onOpenOnboarding,
  onDeviceWiped,
}) => {
  const isHi = language === 'hi';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // User Profile Form
  const [userFullName, setUserFullName] = useState(auth.localProfile.fullName);
  const [userEmail, setUserEmail] = useState(auth.user?.email ?? auth.localProfile.email);
  const [userPhone, setUserPhone] = useState(auth.localProfile.phone);
  const [userSaving, setUserSaving] = useState(false);
  const [userFeedback, setUserFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(
    null,
  );

  // Logout & Device Wipe Confirmation
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);

  // Business Profile Form
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [category, setCategory] = useState<BusinessCategory>('grocery');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [upiId, setUpiId] = useState('');
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'AED'>('INR');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [address, setAddress] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [bizSaving, setBizSaving] = useState(false);
  const [bizFeedback, setBizFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(
    null,
  );

  useEffect(() => {
    setUserFullName(auth.localProfile.fullName);
    setUserEmail(auth.user?.email ?? auth.localProfile.email);
    setUserPhone(auth.localProfile.phone);
  }, [auth.localProfile, auth.user?.email]);

  useEffect(() => {
    if (realBusiness) {
      setShopName(realBusiness.name);
      setOwnerName(realBusiness.owner_name);
      setCategory(realBusiness.category ?? 'grocery');
      setPhone(realBusiness.phone);
      setEmail(realBusiness.email ?? '');
      setGstin(realBusiness.gstin ?? '');
      setUpiId(realBusiness.upi_id ?? '');
      setCurrency(realBusiness.currency ?? 'INR');
      setPincode(realBusiness.pincode);
      setCity(realBusiness.city);
      setStateName(realBusiness.state);
      setAddress(realBusiness.address);
      setLogoDataUrl(realBusiness.logo_data_url);
    }
  }, [realBusiness]);

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);
    const cleanPhone = userPhone.replace(/\D/g, '');
    if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setUserFeedback({
        type: 'error',
        text: isHi
          ? 'सही 10-अंकों का भारतीय मोबाइल नंबर डालें।'
          : 'Enter a valid 10-digit Indian mobile number.',
      });
      return;
    }

    setUserSaving(true);
    try {
      await auth.saveUserProfile({
        fullName: userFullName.trim(),
        email: userEmail.trim(),
        phone: cleanPhone,
        role: auth.localProfile.role,
      });
      setUserFeedback({
        type: 'success',
        text: isHi ? 'यूज़र प्रोफ़ाइल सेव हो गई।' : 'User profile saved.',
      });
    } catch (err) {
      setUserFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save user profile.',
      });
    } finally {
      setUserSaving(false);
    }
  };

  const handleConfirmLogoutWipe = async () => {
    setWiping(true);
    try {
      await auth.logoutAndWipeDevice();
      setConfirmWipe(false);
      onDeviceWiped();
    } finally {
      setWiping(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBizFeedback(null);
    try {
      const processed = await processLogoImageFile(file);
      setLogoDataUrl(processed);
    } catch (err) {
      setBizFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Logo upload failed.',
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBizFeedback(null);

    const trimmedShop = shopName.trim();
    const trimmedOwner = ownerName.trim();
    const cleanPhone = phone.replace(/\D/g, '');
    const cleanPin = pincode.replace(/\D/g, '');
    const cleanGstin = gstin.trim().toUpperCase();
    const cleanUpi = upiId.trim();

    if (!trimmedShop || !trimmedOwner) {
      setBizFeedback({
        type: 'error',
        text: isHi
          ? 'दुकान का नाम और मालिक का नाम ज़रूरी है।'
          : 'Business name and owner name are required.',
      });
      return;
    }
    if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setBizFeedback({
        type: 'error',
        text: isHi
          ? 'सही 10-अंकों का भारतीय मोबाइल नंबर डालें।'
          : 'Enter a valid 10-digit Indian mobile number.',
      });
      return;
    }
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      setBizFeedback({
        type: 'error',
        text: isHi ? 'सही 6-अंकों का पिनकोड डालें।' : 'Enter a valid 6-digit Indian pincode.',
      });
      return;
    }
    if (cleanGstin && !GSTIN_REGEX.test(cleanGstin)) {
      setBizFeedback({
        type: 'error',
        text: isHi
          ? 'सही 15-अंकों का GSTIN फॉर्मेट डालें।'
          : 'Enter a valid 15-character Indian GSTIN.',
      });
      return;
    }
    if (cleanUpi && !cleanUpi.includes('@')) {
      setBizFeedback({
        type: 'error',
        text: isHi ? 'सही UPI ID डालें (जैसे shop@okaxis)।' : 'Enter a valid UPI ID (e.g. shop@okaxis).',
      });
      return;
    }

    setBizSaving(true);
    try {
      const now = new Date().toISOString();
      const businessId = realBusiness?.business_id ?? createClientTxId();
      const categoryChanged = realBusiness && realBusiness.category !== category;
      const nextBatchSetting = categoryChanged
        ? getDefaultBatchExpiryForCategory(category)
        : enableBatchExpiry;

      const payload: BusinessRecord = {
        business_id: businessId,
        name: trimmedShop,
        owner_name: trimmedOwner,
        category,
        phone: cleanPhone,
        email: email.trim() || undefined,
        gstin: cleanGstin || undefined,
        upi_id: cleanUpi || undefined,
        logo_data_url: logoDataUrl,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim() || 'India',
        pincode: cleanPin,
        currency,
        language,
        pro_mode: proMode,
        enable_batch_expiry: nextBatchSetting,
        onboarding_completed: true,
        created_at: realBusiness?.created_at ?? now,
        updated_at: now,
        is_demo: false,
      };

      if (realBusiness?.id !== undefined) {
        await offlineDb.businesses.update(realBusiness.id, payload);
        await enqueueSyncMutation({
          entity_type: 'businesses',
          action: 'update',
          payload: payload as unknown as Record<string, unknown>,
          is_demo: false,
        });
      } else {
        await offlineDb.businesses.add(payload);
        await enqueueSyncMutation({
          entity_type: 'businesses',
          action: 'create',
          payload: payload as unknown as Record<string, unknown>,
          is_demo: false,
        });
      }

      if (categoryChanged) {
        onApplyCategoryBatchDefault(nextBatchSetting);
      }

      await recordAuditLog({
        actor_name: trimmedOwner,
        actor_role: 'owner',
        action: 'UPDATE_BUSINESS_PROFILE',
        entity_type: 'businesses',
        entity_id: businessId,
        summary: `Updated business profile: ${trimmedShop} (${category})`,
        is_demo: false,
      });

      setBizFeedback({
        type: 'success',
        text: isHi
          ? 'बिज़नेस प्रोफ़ाइल लोकल सेव हो गई और सिंक क्यू में जुड़ गई।'
          : 'Business profile saved locally and queued in sync_queue.',
      });
    } catch (err) {
      setBizFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save business profile.',
      });
    } finally {
      setBizSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* 1. User Profile & Shared Device Safety */}
      <section className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-[#2563EB]" />
                <h3 className="font-display text-base font-bold text-[#0F172A]">
                  {isHi ? 'यूज़र प्रोफ़ाइल और अकाउंट' : 'User Profile & Account'}
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {auth.user
                  ? `${auth.user.email} · Role: ${auth.localProfile.role.toUpperCase()}`
                  : isHi
                    ? 'लोकल-फर्स्ट अकाउंट · क्लाउड सिंक के लिए साइन इन करें'
                    : 'Local-first profile · Sign in to enable multi-device cloud backup'}
              </p>
            </div>

            {!auth.user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                {isHi ? 'लॉगिन / साइन अप' : 'Login / Sign Up'}
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSaveUserProfile(e)} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'पूरा नाम' : 'Full Name'}
              </label>
              <input
                type="text"
                value={userFullName}
                onChange={(e) => setUserFullName(e.target.value)}
                placeholder="Rajesh Sharma"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isHi ? 'ईमेल' : 'Email'}
                </label>
                <input
                  type="email"
                  value={userEmail}
                  disabled={Boolean(auth.user)}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="owner@shop.in"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isHi ? 'मोबाइल (+91)' : 'Mobile (+91)'}
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={userPhone}
                  onChange={(e) => setUserPhone(e.target.value.replace(/\D/g, ''))}
                  placeholder="9820411234"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            {userFeedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  userFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-800'
                }`}
              >
                {userFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                )}
                <span>{userFeedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={userSaving}
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {userSaving
                ? isHi
                  ? 'सेव हो रहा है…'
                  : 'Saving…'
                : isHi
                  ? 'यूज़र प्रोफ़ाइल सेव करें'
                  : 'Save User Profile'}
            </button>
          </form>
        </div>

        {/* Critical Shared-Device Privacy: Logout & Complete IndexedDB Wipe */}
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-red-950">
                {isHi
                  ? 'सुरक्षित लॉगआउट और डिवाइस वाइप (Shared Device Safety)'
                  : 'Secure Logout & Wipe Device Data'}
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-red-900">
                {isHi
                  ? 'लॉगआउट करने पर Supabase से साइन-आउट होगा और इस डिवाइस का पूरा लोकल IndexedDB डेटा मिटा दिया जाएगा ताकि साझा काउंटर फोन 100% प्राइवेट रहे।'
                  : 'Signs out of Supabase Auth and completely wipes local IndexedDB storage (offlineDb.delete + clean reopen) so shared shop devices stay 100% private.'}
              </p>

              {!confirmWipe ? (
                <button
                  type="button"
                  onClick={() => setConfirmWipe(true)}
                  className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-4 w-4" />
                  {isHi ? 'लॉगआउट और डिवाइस वाइप करें' : 'Logout & Wipe Local Device'}
                </button>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={wiping}
                    onClick={() => void handleConfirmLogoutWipe()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    {wiping
                      ? isHi
                        ? 'डेटा साफ हो रहा है…'
                        : 'Wiping Device…'
                      : isHi
                        ? 'हाँ, लॉगआउट और वाइप करें'
                        : 'Confirm Logout & Wipe'}
                  </button>
                  <button
                    type="button"
                    disabled={wiping}
                    onClick={() => setConfirmWipe(false)}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {isHi ? 'रद्द करें' : 'Cancel'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Business Profile & Category Smart Defaults */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-[#2563EB]" />
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {isHi ? 'बिज़नेस प्रोफ़ाइल' : 'Business Profile'}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {isHi
                ? 'रसीद, GST, डायनामिक UPI QR और कैटेगरी स्मार्ट डिफ़ॉल्ट्स।'
                : 'Powers GST invoices, dynamic UPI QR codes, and category smart defaults.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenOnboarding}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
            {isHi ? 'ऑनबोर्डिंग विज़ार्ड' : 'Setup Wizard'}
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveBusiness(e)} className="mt-4 space-y-3.5">
          {/* Logo Upload Row */}
          <div className="flex items-center gap-3.5 rounded-xl bg-slate-50 p-3">
            {isSafeLogoDataUrl(logoDataUrl) ? (
              <img
                src={logoDataUrl}
                alt="Store logo"
                className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                <ImagePlus className="h-5 w-5" />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleLogoUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                {isHi ? 'लोगो अपलोड करें' : 'Upload Logo'}
              </button>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl(undefined)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isHi ? 'हटाएं' : 'Remove'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'दुकान का नाम *' : 'Business Name *'}
              </label>
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Sharma Kirana Store"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'मालिक का नाम *' : 'Owner Name *'}
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Rajesh Sharma"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'बिज़नेस कैटेगरी' : 'Business Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                {BUSINESS_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {isHi ? cat.labelHi : cat.labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'करेंसी' : 'Currency'}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD' | 'AED')}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="AED">AED</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'मोबाइल (+91)' : 'Mobile (+91)'}
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="9820411234"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'ईमेल' : 'Business Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@shop.in"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'GSTIN (वैकल्पिक)' : 'GSTIN (Optional)'}
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="27AABCS1429B1Z5"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'UPI ID (QR के लिए)' : 'UPI ID (Dynamic QR)'}
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="shopname@okaxis"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'शहर' : 'City'}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Pune"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'राज्य' : 'State'}
              </label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Maharashtra"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isHi ? 'पिनकोड' : 'Pincode'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="411001"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isHi ? 'दुकान का पता' : 'Shop Address'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Shop 14, Station Road Market"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {bizFeedback && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                bizFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'bg-red-50 text-red-800'
              }`}
            >
              {bizFeedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{bizFeedback.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={bizSaving}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {bizSaving
              ? isHi
                ? 'सेव हो रहा है…'
                : 'Saving…'
              : isHi
                ? 'बिज़नेस प्रोफ़ाइल सेव करें'
                : 'Save Business Profile'}
          </button>
        </form>
      </section>
    </div>
  );
};
