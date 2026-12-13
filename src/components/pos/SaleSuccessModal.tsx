import React, {useState} from 'react';
import {CheckCircle2, FileText, MessageCircle, Printer, Receipt, X} from 'lucide-react';
import type {BusinessRecord, SaleItemRecord, SaleRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {buildWhatsAppBillLink, generateInvoicePdf} from '../../lib/invoiceGenerator';

interface SaleSuccessModalProps {
  open: boolean;
  onClose: () => void;
  sale: SaleRecord | null;
  saleItems: SaleItemRecord[];
  business: BusinessRecord | null;
  syncTriggered: boolean;
  language: Language;
}

export const SaleSuccessModal: React.FC<SaleSuccessModalProps> = ({
  open,
  onClose,
  sale,
  saleItems,
  business,
  syncTriggered,
  language,
}) => {
  const isHi = language === 'hi';
  const [phoneOverride, setPhoneOverride] = useState('');

  if (!open || !sale) return null;

  const targetPhone = phoneOverride.trim() || sale.customer_phone || '';
  const businessName = business?.name || 'StockSmart Store';

  const whatsappUrl = buildWhatsAppBillLink({
    phone: targetPhone,
    businessName,
    gstin: business?.gstin,
    upiId: business?.upi_id,
    sale,
    items: saleItems,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/50 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-success-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3
                id="sale-success-title"
                className="font-display text-lg font-bold text-[#0F172A]"
              >
                {isHi ? 'बिल सफलतापूर्वक पूरा हुआ' : 'Sale Completed & Saved'}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-[#0F172A]">
                  {sale.invoice_number}
                </span>
                <span aria-hidden="true">·</span>
                <span>{sale.payment_mode.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#10B981]">
                  {syncTriggered
                    ? isHi
                      ? 'ऑनलाइन सिंक शुरू'
                      : 'Cloud sync triggered'
                    : isHi
                      ? 'ऑफ़लाइन क्यू में सुरक्षित'
                      : 'Queued offline'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">{isHi ? 'कुल बिल' : 'Grand Total'}</div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#0F172A] tabular-nums">
              {formatINR(sale.total_amount)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">FEFO COGS</div>
            <div className="mt-0.5 font-mono text-base font-bold text-slate-700 tabular-nums">
              {formatINR(sale.cost_amount)}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5">
            <div className="text-[11px] text-emerald-800">{isHi ? 'अनुमानित लाभ' : 'Est. Profit'}</div>
            <div className="mt-0.5 font-mono text-base font-bold text-[#10B981] tabular-nums">
              {formatINR(sale.profit_amount)}
            </div>
          </div>
        </div>

        {/* Payment Split Breakdown if Split */}
        {sale.payment_mode === 'split' && sale.payment_splits && sale.payment_splits.length > 0 && (
          <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
            <span className="font-semibold">{isHi ? 'स्प्लिट पेमेंट:' : 'Split Payment:'}</span>{' '}
            {sale.payment_splits
              .map((s) => `${s.mode.toUpperCase()} ${formatINR(s.amount)}`)
              .join(' + ')}
          </div>
        )}

        {/* Offline PDF Invoice Buttons */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() =>
              generateInvoicePdf({
                format: 'thermal80',
                business,
                sale,
                items: saleItems,
              })
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            <Printer className="h-4 w-4 text-[#2563EB]" />
            <span>{isHi ? 'थर्मल PDF (80mm)' : 'Thermal PDF (80mm)'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              generateInvoicePdf({
                format: 'a4',
                business,
                sale,
                items: saleItems,
              })
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-[#2563EB]" />
            <span>{isHi ? 'A4 GST इनवॉइस PDF' : 'A4 GST Invoice PDF'}</span>
          </button>
        </div>

        {/* 1-Click WhatsApp Digital Bill */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <label className="block text-xs font-semibold text-slate-700">
            {isHi
              ? 'ग्राहक WhatsApp मोबाइल नंबर (वैकल्पिक, 10 अंक)'
              : 'Customer WhatsApp Number (optional, 10 digits)'}
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phoneOverride || sale.customer_phone || ''}
              onChange={(e) => setPhoneOverride(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="e.g. 9890123401"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#10B981] focus:outline-none"
            />
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>{isHi ? 'WhatsApp बिल भेजें' : 'Send WhatsApp Bill'}</span>
            </a>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Receipt className="h-4 w-4" />
          <span>{isHi ? 'नया बिल बनाएं' : 'Start New Bill'}</span>
        </button>
      </div>
    </div>
  );
};
