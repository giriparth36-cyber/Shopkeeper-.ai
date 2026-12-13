import React, {useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {Check, QrCode, Smartphone} from 'lucide-react';
import {formatINR, type Language} from '../../i18n';
import {buildUpiPaymentUri} from '../../lib/invoiceGenerator';

interface DynamicUpiQrCardProps {
  upiId: string;
  businessName: string;
  amount: number;
  note?: string;
  language: Language;
  onSaveUpiId?: (newUpiId: string) => Promise<void> | void;
}

export const DynamicUpiQrCard: React.FC<DynamicUpiQrCardProps> = ({
  upiId,
  businessName,
  amount,
  note,
  language,
  onSaveUpiId,
}) => {
  const isHi = language === 'hi';
  const [draftUpi, setDraftUpi] = useState(upiId);
  const [editing, setEditing] = useState(!upiId.trim());
  const [savedNotice, setSavedNotice] = useState(false);

  const activeUpi = upiId.trim() || draftUpi.trim();
  const validUpi = /^[\w.-]+@[\w.-]+$/.test(activeUpi);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftUpi.trim();
    if (!/^[\w.-]+@[\w.-]+$/.test(cleaned)) return;
    if (onSaveUpiId) {
      await onSaveUpiId(cleaned);
    }
    setEditing(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  if (!validUpi || editing) {
    return (
      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
          <QrCode className="h-4 w-4 text-[#2563EB]" />
          <span>{isHi ? 'डायनामिक UPI QR के लिए दुकान की UPI ID डालें' : 'Set Shop UPI ID for Live QR'}</span>
        </div>
        <form onSubmit={(e) => void handleSave(e)} className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={draftUpi}
            onChange={(e) => setDraftUpi(e.target.value)}
            placeholder="e.g. mystore@okaxis"
            className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!/^[\w.-]+@[\w.-]+$/.test(draftUpi.trim())}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45 whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" />
            {isHi ? 'सेव करें' : 'Save UPI'}
          </button>
        </form>
      </div>
    );
  }

  const upiUri = buildUpiPaymentUri({
    upiId: activeUpi,
    payeeName: businessName,
    amount,
    note,
  });

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2.5">
          <QRCodeSVG
            value={upiUri}
            size={132}
            level="M"
            bgColor="#FFFFFF"
            fgColor="#0F172A"
            includeMargin={false}
          />
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#2563EB] sm:justify-start">
            <Smartphone className="h-3.5 w-3.5" />
            <span>{isHi ? 'लाइव डायनामिक UPI QR' : 'Live Dynamic UPI QR'}</span>
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-[#0F172A] tabular-nums">
            {formatINR(amount)}
          </div>
          <div className="mt-0.5 truncate font-mono text-xs text-slate-600">{activeUpi}</div>
          <p className="mt-1 text-[11px] text-slate-500">
            {isHi
              ? 'GPay, PhonePe, Paytm या BHIM से स्कैन करें — सही राशि अपने-आप भर जाएगी।'
              : 'Scan with GPay, PhonePe, Paytm, or BHIM — exact amount is pre-locked.'}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
            <button
              type="button"
              onClick={() => {
                setDraftUpi(activeUpi);
                setEditing(true);
              }}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              {isHi ? 'UPI ID बदलें' : 'Change UPI ID'}
            </button>
            {savedNotice && (
              <span className="text-xs font-semibold text-[#10B981]">
                {isHi ? 'UPI सेव हुआ' : 'UPI Saved'}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
