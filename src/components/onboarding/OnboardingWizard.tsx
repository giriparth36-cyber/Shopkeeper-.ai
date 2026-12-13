import React, {useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Pill,
  Shirt,
  ShoppingBasket,
  Store,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  createClientTxId,
  enqueueSyncMutation,
  offlineDb,
  recordAuditLog,
  type BusinessRecord,
} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {
  BUSINESS_CATEGORIES,
  getDefaultBatchExpiryForCategory,
  isSafeLogoDataUrl,
  processLogoImageFile,
  type BusinessCategory,
} from '../../lib/categoryDefaults';
import {syncPendingQueue} from '../../lib/syncEngine';

interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  existingBusiness: BusinessRecord | null;
  defaultEmail?: string;
  defaultOwnerName?: string;
  defaultPhone?: string;
  language: Language;
  proMode: boolean;
  onComplete: (saved: BusinessRecord) => void;
}

const CATEGORY_ICONS: Record<BusinessCategory, React.ComponentType<{className?: string}>> = {
  pharmacy: Pill,
  grocery: ShoppingBasket,
  hardware: Wrench,
  clothing: Shirt,
  electronics: Cpu,
  general: Store,
};

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  onClose,
  existingBusiness,
  defaultEmail = '',
  defaultOwnerName = '',
  defaultPhone = '',
  language,
  proMode,
  onComplete,
}) => {
  const isHi = language === 'hi';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(existingBusiness?.name ?? '');
  const [ownerName, setOwnerName] = useState(existingBusiness?.owner_name ?? defaultOwnerName);
  const [category, setCategory] = useState<BusinessCategory>(existingBusiness?.category ?? 'grocery');
  const [phone, setPhone] = useState(existingBusiness?.phone ?? defaultPhone);
  const [email, setEmail] = useState(existingBusiness?.email ?? defaultEmail);
  const [address, setAddress] = useState(existingBusiness?.address ?? '');
  const [city, setCity] = useState(existingBusiness?.city ?? '');
  const [stateName, setStateName] = useState(existingBusiness?.state ?? '');
  const [pincode, setPincode] = useState(existingBusiness?.pincode ?? '');
  const [gstin, setGstin] = useState(existingBusiness?.gstin ?? '');
  const [upiId, setUpiId] = useState(existingBusiness?.upi_id ?? '');
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'AED'>(
    existingBusiness?.currency ?? 'INR',
  );
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(
    existingBusiness?.logo_data_url,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const autoBatchEnabled = getDefaultBatchExpiryForCategory(category);

  const handleNextStep = () => {
    setError(null);
    if (step === 1) {
      if (!name.trim() || !ownerName.trim()) {
        setError(
          isHi
            ? 'दुकान का नाम और मालिक का नाम दोनों भरना ज़रूरी है।'
            : 'Please enter both Business Name and Owner Name.',
        );
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      const cleanPhone = phone.replace(/\D/g, '');
      const cleanPin = pincode.replace(/\D/g, '');
      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        setError(
          isHi
            ? 'कृपया सही 10-अंकों का भारतीय मोबाइल नंबर डालें।'
            : 'Please enter a valid 10-digit Indian mobile number.',
        );
        return;
      }
      if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
        setError(
          isHi ? 'कृपया सही 6-अंकों का पिनकोड डालें।' : 'Please enter a valid 6-digit Indian pincode.',
        );
        return;
      }
      setStep(3);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const processed = await processLogoImageFile(file);
      setLogoDataUrl(processed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanGstin = gstin.trim().toUpperCase();
    if (cleanGstin && !GSTIN_REGEX.test(cleanGstin)) {
      setError(
        isHi
          ? 'GSTIN 15 अक्षरों के सही फॉर्मेट में होना चाहिए (जैसे 27AABCS1429B1Z5)।'
          : 'GSTIN must match valid 15-character Indian GST format (e.g. 27AABCS1429B1Z5).',
      );
      return;
    }

    const cleanUpi = upiId.trim();
    if (cleanUpi && !cleanUpi.includes('@')) {
      setError(
        isHi
          ? 'सही UPI ID डालें (जैसे yourshop@okaxis)।'
          : 'Enter a valid UPI ID containing "@" (e.g. yourshop@okaxis).',
      );
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const businessId = existingBusiness?.business_id ?? createClientTxId();
      const payload: BusinessRecord = {
        business_id: businessId,
        name: name.trim(),
        owner_name: ownerName.trim(),
        category,
        phone: phone.replace(/\D/g, ''),
        email: email.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim() || 'India',
        pincode: pincode.replace(/\D/g, ''),
        gstin: cleanGstin || undefined,
        upi_id: cleanUpi || undefined,
        logo_data_url: logoDataUrl,
        currency,
        language,
        pro_mode: proMode,
        enable_batch_expiry: autoBatchEnabled,
        onboarding_completed: true,
        created_at: existingBusiness?.created_at ?? now,
        updated_at: now,
        is_demo: false,
      };

      if (existingBusiness?.id !== undefined) {
        await offlineDb.businesses.update(existingBusiness.id, payload);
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

      await recordAuditLog({
        actor_name: ownerName.trim(),
        actor_role: 'owner',
        action: 'COMPLETE_ONBOARDING',
        entity_type: 'businesses',
        entity_id: businessId,
        summary: `Configured ${name.trim()} (${category}, batch/expiry=${autoBatchEnabled ? 'ON' : 'OFF'})`,
        is_demo: false,
      });

      // Attempt background sync if cloud session is active
      void syncPendingQueue();

      onComplete(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save onboarding profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 id="onboarding-title" className="font-display text-lg font-bold text-[#0F172A]">
                {isHi ? 'अपनी दुकान सेटअप करें' : 'Store Onboarding Wizard'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? `चरण ${step} / 3 · कैटेगरी के हिसाब से स्मार्ट डिफ़ॉल्ट्स अपने-आप सेट होंगे`
                  : `Step ${step} of 3 · Category-aware defaults configure your counter automatically`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close onboarding"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="grid grid-cols-3 border-b border-slate-100 bg-slate-50 px-6 py-2.5 text-xs font-semibold">
          {(
            [
              {num: 1, label: isHi ? '1. दुकान और कैटेगरी' : '1. Store & Category'},
              {num: 2, label: isHi ? '2. संपर्क और पता' : '2. Contact & Address'},
              {num: 3, label: isHi ? '3. GST, UPI और लोगो' : '3. GST, UPI & Logo'},
            ] as const
          ).map((item) => (
            <div
              key={item.num}
              className={`truncate ${
                step === item.num
                  ? 'text-[#2563EB]'
                  : step > item.num
                    ? 'text-[#10B981]'
                    : 'text-slate-400'
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => void handleFinish(e)}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {step === 1 && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'दुकान / बिज़नेस का नाम *' : 'Business Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Sharma Kirana & General Store"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'मालिक का नाम *' : 'Owner Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. Rajesh Sharma"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isHi ? 'बिज़नेस कैटेगरी चुनें *' : 'Select Business Category *'}
                  </label>
                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {BUSINESS_CATEGORIES.map((cat) => {
                      const Icon = CATEGORY_ICONS[cat.id];
                      const selected = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                            selected
                              ? 'border-[#2563EB] bg-blue-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              selected
                                ? 'bg-[#2563EB] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#0F172A]">
                              {isHi ? cat.labelHi : cat.labelEn}
                            </div>
                            <div className="mt-0.5 text-xs leading-snug text-slate-600">
                              {isHi ? cat.descriptionHi : cat.descriptionEn}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Smart Default Preview */}
                <div
                  className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium ${
                    autoBatchEnabled
                      ? 'bg-emerald-50 text-emerald-950'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      autoBatchEnabled ? 'text-[#10B981]' : 'text-[#2563EB]'
                    }`}
                  />
                  <span>
                    {autoBatchEnabled
                      ? isHi
                        ? 'स्मार्ट डिफ़ॉल्ट: इस कैटेगरी के लिए Batch & Expiry (FEFO) ट्रैकिंग अपने-आप ON रहेगी।'
                        : 'Smart Default: Batch & Expiry (FEFO) tracking will be automatically enabled for this category.'
                      : isHi
                        ? 'स्मार्ट डिफ़ॉल्ट: आसान काउंटर के लिए Batch & Expiry डिफ़ॉल्ट रूप से OFF रहेगा (आप Settings से कभी भी ON कर सकते हैं)।'
                        : 'Smart Default: Batch & Expiry tracking stays hidden by default for a cleaner workflow (override anytime in Settings).'}
                  </span>
                </div>
              </>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'मोबाइल नंबर (+91) *' : 'Mobile Number (+91) *'}
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9820411234"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'बिज़नेस ईमेल' : 'Business Email'}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="billing@sharmakirana.in"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isHi ? 'दुकान का पूरा पता' : 'Shop Address'}
                  </label>
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop 14, Station Road Market"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'शहर' : 'City'}
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Pune"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'राज्य' : 'State'}
                    </label>
                    <input
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Maharashtra"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? '6-अंकों का पिनकोड' : '6-Digit Pincode'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                      placeholder="411001"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'GSTIN (वैकल्पिक)' : 'GSTIN (Optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="27AABCS1429B1Z5"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isHi ? 'UPI ID (डायनामिक QR के लिए)' : 'UPI ID (for Dynamic QR)'}
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="sharmakirana@okaxis"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isHi ? 'करेंसी (Currency)' : 'Currency'}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD' | 'AED')}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value="INR">INR (₹) — Indian Rupee (Default)</option>
                    <option value="USD">USD ($) — US Dollar</option>
                    <option value="AED">AED — UAE Dirham</option>
                  </select>
                </div>

                {/* Safe Business Logo Upload */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isHi ? 'दुकान का लोगो (PNG / JPG / WebP)' : 'Business Logo (PNG / JPG / WebP)'}
                  </label>
                  <div className="mt-2 flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    {isSafeLogoDataUrl(logoDataUrl) ? (
                      <img
                        src={logoDataUrl}
                        alt="Business logo preview"
                        className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                        <ImagePlus className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-600">
                        {isHi
                          ? 'रसीद और GST बिल पर दिखने के लिए लोगो अपलोड करें (अधिकतम 1.5 MB)।'
                          : 'Appears on thermal receipts and GST invoices (max 1.5 MB).'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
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
                          {isHi ? 'लोगो चुनें' : 'Upload Logo'}
                        </button>
                        {logoDataUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoDataUrl(undefined)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {isHi ? 'हटाएं' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep((prev) => (prev === 3 ? 2 : 1));
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" />
                {isHi ? 'पीछे' : 'Back'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] items-center rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:text-[#0F172A]"
              >
                {isHi ? 'बाद में' : 'Skip for Now'}
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
              >
                {isHi ? 'आगे बढ़ें' : 'Continue'}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving
                  ? isHi
                    ? 'सेव हो रहा है…'
                    : 'Saving Store…'
                  : isHi
                    ? 'स्टोर सेटअप पूरा करें'
                    : 'Complete Store Setup'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
