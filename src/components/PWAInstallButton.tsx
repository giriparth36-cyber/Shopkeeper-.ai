import React, {useState} from 'react';
import {CheckCircle2, Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import type {TranslationDictionary} from '../i18n';

interface PWAInstallButtonProps {
  t: TranslationDictionary;
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({t, variant = 'compact'}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="inline-flex items-center gap-2 text-sm font-medium text-[#10B981]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{t.pwa.installedLabel}</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0 ${
          variant === 'card' ? 'min-h-[44px] px-4 py-2.5 text-sm' : 'min-h-[40px] w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{t.pwa.installBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white font-medium text-[#0F172A] transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0 ${
            variant === 'card' ? 'min-h-[44px] px-4 py-2.5 text-sm' : 'min-h-[40px] w-full px-3 py-2 text-xs'
          }`}
        >
          <Smartphone className="h-4 w-4 shrink-0 text-[#2563EB]" />
          <span>{t.pwa.installIOSBtn}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-lg font-bold text-[#0F172A]">
                  {t.pwa.iosModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t.common.close}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <ol className="mt-4 space-y-3 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-xs font-semibold text-[#2563EB]">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 leading-relaxed">
                    <Share className="inline h-4 w-4 shrink-0 text-[#2563EB]" />
                    {t.pwa.iosStep1}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 font-mono text-xs font-semibold text-[#2563EB]">
                    2
                  </span>
                  <span className="leading-relaxed">{t.pwa.iosStep2}</span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 min-h-[44px] w-full rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'card') {
    return (
      <div className="inline-flex items-center gap-2 text-sm text-slate-600">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
        <span>{t.pwa.readyOffline}</span>
      </div>
    );
  }

  return null;
};
