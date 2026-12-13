import React from 'react';
import {Lock, ShieldAlert} from 'lucide-react';
import type {TeamRole} from '../../db/offlineDb';
import type {Language} from '../../i18n';
import {getRoleLabel} from '../../lib/rbac';

interface RoleRestrictedNoticeProps {
  language: Language;
  activeRole: TeamRole;
  featureName: string;
  requiredRoles?: string;
  onGoToPos?: () => void;
}

export const RoleRestrictedNotice: React.FC<RoleRestrictedNoticeProps> = ({
  language,
  activeRole,
  featureName,
  requiredRoles = 'Owner or Manager',
  onGoToPos,
}) => {
  const isHi = language === 'hi';
  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-[#F59E0B]">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="mt-4 font-display text-lg font-bold text-[#0F172A]">
        {isHi ? `${featureName} के लिए अनुमति आवश्यक है` : `Access Restricted — ${featureName}`}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {isHi
          ? `आपकी वर्तमान भूमिका "${getRoleLabel(activeRole, true)}" है। यह मॉड्यूल केवल ${requiredRoles} के लिए उपलब्ध है (UI और Supabase RLS दोनों स्तरों पर सुरक्षित)।`
          : `Your active role is ${getRoleLabel(activeRole, false)}. ${featureName} requires ${requiredRoles} privileges (enforced in both UI guards and Supabase Row-Level Security).`}
      </p>
      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <ShieldAlert className="h-4 w-4 text-[#2563EB]" />
        <span>
          {isHi
            ? 'स्टाफ POS बिलिंग, स्कैनिंग और स्टॉक व्यू का उपयोग कर सकते हैं।'
            : 'Staff accounts can continue running POS Billing, Scanning, and viewing Stock.'}
        </span>
      </div>
      {onGoToPos && (
        <div className="mt-6">
          <button
            type="button"
            onClick={onGoToPos}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            {isHi ? 'POS बिलिंग पर वापस जाएं' : 'Back to POS Billing'}
          </button>
        </div>
      )}
    </section>
  );
};
