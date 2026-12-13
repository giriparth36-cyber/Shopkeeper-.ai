import React, {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Cloud,
  Database,
  Layers,
  Languages,
  Lock,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {clearDemoData, loadSampleStoreData} from '../../db/demoData';
import {ALL_OFFLINE_TABLES, offlineDb, type TeamRole} from '../../db/offlineDb';
import type {AuthState} from '../../hooks/useAuth';
import type {LiveSyncSnapshot} from '../../hooks/useSyncStatus';
import {interpolate, type Language, type TranslationDictionary} from '../../i18n';
import {getRolePermissions} from '../../lib/rbac';
import {PWAInstallButton} from '../PWAInstallButton';
import {RoleRestrictedNotice} from '../rbac/RoleRestrictedNotice';
import {BackupRestoreCard} from '../settings/BackupRestoreCard';
import {CloudSyncPanel} from '../settings/CloudSyncPanel';
import {ProfileSection} from '../settings/ProfileSection';

export type SettingsSectionTab = 'general' | 'profile' | 'cloud';

interface SettingsViewProps {
  initialSection?: SettingsSectionTab;
  proMode: boolean;
  onToggleProMode: (enabled: boolean) => void;
  enableBatchExpiry: boolean;
  onToggleBatchExpiry: (enabled: boolean) => void;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  auth: AuthState;
  syncStatus: LiveSyncSnapshot;
  onOpenSyncDrawer: () => void;
  onOpenAuth: () => void;
  onOpenOnboarding: () => void;
  onDeviceWiped: () => void;
  activeRole: TeamRole;
  actorName: string;
  cloudRoleLocked: boolean;
  onChangeLocalTerminalRole: (role: TeamRole) => void;
  t: TranslationDictionary;
}

interface TableStat {
  name: string;
  total: number;
  demo: number;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialSection = 'general',
  proMode,
  onToggleProMode,
  enableBatchExpiry,
  onToggleBatchExpiry,
  language,
  onChangeLanguage,
  auth,
  syncStatus,
  onOpenSyncDrawer,
  onOpenAuth,
  onOpenOnboarding,
  onDeviceWiped,
  activeRole,
  actorName,
  cloudRoleLocked,
  onChangeLocalTerminalRole,
  t,
}) => {
  const isHi = language === 'hi';
  const perms = getRolePermissions(activeRole);
  const canEditSettings = perms.canEditBusinessSettings;
  const [section, setSection] = useState<SettingsSectionTab>(initialSection);
  const [demoBusy, setDemoBusy] = useState<'load' | 'clear' | null>(null);
  const [demoFeedback, setDemoFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(
    null,
  );

  // Sync external section switches (e.g. "Open Cloud Sync Guide" button from AuthModal)
  React.useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const realBusiness = useLiveQuery(async () => {
    const all = await offlineDb.businesses.toArray();
    return all.find((b) => !b.is_demo) ?? null;
  }, []);

  const tableStats = useLiveQuery(async (): Promise<{
    rows: TableStat[];
    totalDemo: number;
    totalReal: number;
  }> => {
    const rows: TableStat[] = [];
    let totalDemo = 0;
    let totalReal = 0;

    for (const tableName of ALL_OFFLINE_TABLES) {
      const all = await offlineDb.table(tableName).toArray();
      const demoCount = all.filter((item: {is_demo?: boolean}) => item.is_demo === true).length;
      const realCount = all.length - demoCount;
      totalDemo += demoCount;
      totalReal += realCount;
      rows.push({
        name: tableName,
        total: all.length,
        demo: demoCount,
      });
    }

    return {rows, totalDemo, totalReal};
  }, []);

  const handleLoadSample = async () => {
    setDemoBusy('load');
    setDemoFeedback(null);
    try {
      const {insertedCount} = await loadSampleStoreData();
      setDemoFeedback({
        type: 'success',
        text: interpolate(t.settings.demoLoadedAlert, {count: insertedCount}),
      });
    } catch (error) {
      setDemoFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : t.common.errorDesc,
      });
    } finally {
      setDemoBusy(null);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy('clear');
    setDemoFeedback(null);
    try {
      const removed = await clearDemoData();
      setDemoFeedback({
        type: 'success',
        text: interpolate(t.settings.demoClearedAlert, {count: removed}),
      });
    } catch (error) {
      setDemoFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : t.common.errorDesc,
      });
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Intro + Segmented Settings Navigation */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
            {t.settings.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{t.settings.subtitle}</p>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
        >
          {(
            [
              {
                id: 'general' as const,
                icon: SlidersHorizontal,
                label: isHi ? 'जनरल और मोड' : 'General & Mode',
              },
              {
                id: 'profile' as const,
                icon: UserCheck,
                label: isHi ? 'अकाउंट और बिज़नेस' : 'Account & Store',
              },
              {
                id: 'cloud' as const,
                icon: Cloud,
                label: isHi ? 'क्लाउड सिंक' : 'Cloud Sync',
              },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(item.id)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Staff Role Banner with Local Terminal Switcher when not cloud-locked */}
      {!canEditSettings && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              {isHi
                ? 'स्टाफ भूमिका सक्रिय है — बिज़नेस सेटिंग्स, प्रो मोड और बैकअप केवल Owner/Manager बदल सकते हैं।'
                : 'Staff Role active — Business Settings, Pro Mode, and Backup/Restore require Owner or Manager role.'}
            </span>
          </div>
          {!cloudRoleLocked && (
            <button
              type="button"
              onClick={() => onChangeLocalTerminalRole('owner')}
              className="min-h-[36px] rounded-xl bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Switch Back to Owner
            </button>
          )}
        </div>
      )}

      {/* SECTION 1: General, Simple/Pro Mode, Category Batch Override, Demo Mode, PWA */}
      {section === 'general' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Workspace Mode + Batch & Expiry Override */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="font-display text-base font-bold text-[#0F172A]">
                    {t.settings.modeCardTitle}
                  </h3>
                </div>
                <p className="mt-1 text-sm text-slate-600">{t.settings.modeCardDesc}</p>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {proMode ? t.settings.proModeLabel : t.settings.simpleModeLabel}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {proMode ? t.settings.proModeDesc : t.settings.simpleModeDesc}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  disabled={!canEditSettings}
                  aria-checked={proMode}
                  aria-label={t.settings.proModeLabel}
                  onClick={() => onToggleProMode(!proMode)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-45 ${
                    proMode ? 'bg-[#2563EB]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                      proMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Category-Aware Batch & Expiry Tracking Override */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                    <CalendarClock className="h-4 w-4 text-[#2563EB]" />
                    <span>
                      {isHi ? 'बैच और एक्सपायरी ट्रैकिंग (FEFO)' : 'Batch & Expiry Tracking (FEFO)'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {isHi
                      ? 'मेडिकल/किराना के लिए अपने-आप ON; हार्डवेयर/कपड़ों के लिए OFF (यहाँ से बदलें)।'
                      : 'Auto-enabled for Pharmacy & Grocery; hidden by default for Hardware/Clothing. Override anytime.'}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  disabled={!canEditSettings}
                  aria-checked={enableBatchExpiry}
                  aria-label="Toggle Batch and Expiry tracking"
                  onClick={() => onToggleBatchExpiry(!enableBatchExpiry)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-45 ${
                    enableBatchExpiry ? 'bg-[#10B981]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                      enableBatchExpiry ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                <span className="font-semibold text-slate-700">{t.settings.proModeLabel}:</span>{' '}
                {t.settings.proModulesList}
              </p>
            </section>

            {/* Language & Offline PWA */}
            <section className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div>
                <div className="flex items-center gap-2">
                  <Languages className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="font-display text-base font-bold text-[#0F172A]">
                    {t.settings.languageCardTitle}
                  </h3>
                </div>
                <p className="mt-1 text-sm text-slate-600">{t.settings.languageCardDesc}</p>

                <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => onChangeLanguage('en')}
                    className={`min-h-[42px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      language === 'en'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {t.lang.english}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLanguage('hi')}
                    className={`min-h-[42px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      language === 'hi'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {t.lang.hinglish}
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#10B981]" />
                  <h4 className="font-display text-sm font-bold text-[#0F172A]">
                    {t.settings.pwaCardTitle}
                  </h4>
                </div>
                <p className="mt-1 text-xs text-slate-600">{t.settings.pwaCardDesc}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <PWAInstallButton t={t} variant="card" />
                  <button
                    type="button"
                    onClick={onOpenSyncDrawer}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw className="h-4 w-4 text-[#2563EB]" />
                    {t.common.viewSyncQueue}
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Demo Mode Separation */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#F59E0B]" />
                  <h3 className="font-display text-base font-bold text-[#0F172A]">
                    {t.settings.demoCardTitle}
                  </h3>
                </div>
                <p className="mt-1 text-sm text-slate-600">{t.settings.demoCardDesc}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={demoBusy !== null || !canEditSettings}
                  onClick={() => void handleLoadSample()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-45 whitespace-nowrap"
                >
                  <Database className="h-4 w-4 shrink-0" />
                  {demoBusy === 'load' ? t.settings.loadingSampleBtn : t.settings.loadSampleBtn}
                </button>

                <button
                  type="button"
                  disabled={demoBusy !== null || !canEditSettings || (tableStats?.totalDemo ?? 0) === 0}
                  onClick={() => void handleClearDemo()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-45 whitespace-nowrap"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  {demoBusy === 'clear' ? t.settings.clearingDemoBtn : t.settings.clearDemoBtn}
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
              <div className="rounded-xl bg-slate-50 px-4 py-3">
                <div className="text-xs text-slate-500">{t.settings.demoRecordsLabel}</div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
                  {tableStats ? tableStats.totalDemo : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-4 py-3">
                <div className="text-xs text-slate-500">{t.settings.realRecordsLabel}</div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
                  {tableStats ? tableStats.totalReal : '—'}
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs text-slate-500">{t.settings.demoSafetyNote}</p>

            {demoFeedback && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  demoFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-800'
                }`}
              >
                {demoFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                )}
                <span>{demoFeedback.text}</span>
              </div>
            )}
          </section>

          {/* Stage 6: Full Local JSON Backup & Schema-Validated Restore */}
          <BackupRestoreCard
            language={language}
            actorName={actorName}
            activeRole={activeRole}
            canEdit={canEditSettings}
          />

          {/* Dexie Local-First Inspector */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#0F172A]">
                  {t.settings.storageCardTitle}
                </h3>
                <p className="mt-0.5 text-sm text-slate-600">{t.settings.storageCardDesc}</p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Dexie · IndexedDB · {ALL_OFFLINE_TABLES.length} tables
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">{t.settings.tableNameCol}</th>
                    <th className="py-2.5 px-4 text-right">{t.settings.totalRowsCol}</th>
                    <th className="py-2.5 pl-4 text-right">{t.settings.demoRowsCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableStats ? (
                    tableStats.rows.map((row) => (
                      <tr key={row.name} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-4 font-mono text-xs font-medium text-[#0F172A]">
                          {row.name}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                          {row.total}
                        </td>
                        <td className="py-2.5 pl-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {row.demo}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="py-6 text-center text-xs text-slate-500">
                        {t.common.loadingTitle}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: User Profile, Business Profile, Onboarding & Device Wipe */}
      {section === 'profile' &&
        (canEditSettings ? (
          <ProfileSection
            auth={auth}
            realBusiness={realBusiness ?? null}
            language={language}
            proMode={proMode}
            enableBatchExpiry={enableBatchExpiry}
            onApplyCategoryBatchDefault={onToggleBatchExpiry}
            onOpenAuth={onOpenAuth}
            onOpenOnboarding={onOpenOnboarding}
            onDeviceWiped={onDeviceWiped}
          />
        ) : (
          <RoleRestrictedNotice
            language={language}
            activeRole={activeRole}
            featureName={isHi ? 'बिज़नेस और अकाउंट सेटिंग्स' : 'Business & Account Settings'}
          />
        ))}

      {/* SECTION 3: Cloud Sync, Sync Now, Error Retry & Copyable supabase_schema.sql Guide */}
      {section === 'cloud' && (
        <CloudSyncPanel
          auth={auth}
          syncStatus={syncStatus}
          language={language}
          onOpenAuth={onOpenAuth}
        />
      )}
    </div>
  );
};
