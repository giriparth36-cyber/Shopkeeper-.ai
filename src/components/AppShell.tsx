import React, {useState} from 'react';
import {
  BookOpenText,
  CalendarClock,
  CheckCircle2,
  CloudOff,
  FileSpreadsheet,
  Languages,
  LogIn,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  RefreshCw,
  ScanBarcode,
  Settings,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {TeamRole} from '../db/offlineDb';
import type {LiveSyncSnapshot} from '../hooks/useSyncStatus';
import {interpolate, type Language, type TranslationDictionary} from '../i18n';
import {isSafeLogoDataUrl} from '../lib/categoryDefaults';
import {CORE_TAB_IDS, PRO_TAB_IDS, type AppTabId} from '../types/navigation';
import {PWAInstallButton} from './PWAInstallButton';

interface AppShellProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  proMode: boolean;
  enableBatchExpiry: boolean;
  activeRole?: TeamRole;
  language: Language;
  onToggleLanguage: () => void;
  syncStatus: LiveSyncSnapshot;
  onOpenSyncDrawer: () => void;
  onOpenAuth: () => void;
  accountEmail: string | null;
  storeName: string | null;
  storeLogoUrl?: string;
  hasDemoData: boolean;
  cartItemCount?: number;
  t: TranslationDictionary;
  children: React.ReactNode;
}

const TAB_ICONS: Record<AppTabId, React.ComponentType<{className?: string}>> = {
  pos: ReceiptText,
  scan: ScanBarcode,
  stock: Package,
  khata: BookOpenText,
  profit: TrendingUp,
  batches: CalendarClock,
  purchases: ShoppingCart,
  suppliers: Truck,
  expenses: Wallet,
  gst: FileSpreadsheet,
  team: Users,
  audit: ShieldCheck,
  settings: Settings,
};

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  proMode,
  enableBatchExpiry,
  activeRole = 'owner',
  language,
  onToggleLanguage,
  syncStatus,
  onOpenSyncDrawer,
  onOpenAuth,
  accountEmail,
  storeName,
  storeLogoUrl,
  hasDemoData,
  cartItemCount = 0,
  t,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const getTabLabel = (id: AppTabId): string => t.nav[id];

  // Respect Category-Aware Smart Default (or Settings override) for Batches & Expiry tab in Pro Mode
  const visibleProTabs = PRO_TAB_IDS.filter((tabId) =>
    tabId === 'batches' ? enableBatchExpiry : true,
  );

  const brandIconSrc = isSafeLogoDataUrl(storeLogoUrl) ? storeLogoUrl : '/icon.svg';

  const syncBadge = (() => {
    if (!syncStatus.isOnline) {
      return {
        label:
          syncStatus.pendingCount > 0
            ? interpolate(t.sync.offlinePending, {count: syncStatus.pendingCount})
            : t.sync.offlineNoPending,
        icon: CloudOff,
        classes: 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
        iconClass: 'text-[#F59E0B]',
      };
    }
    if (syncStatus.pendingCount > 0) {
      return {
        label: interpolate(t.sync.onlinePending, {count: syncStatus.pendingCount}),
        icon: RefreshCw,
        classes: 'border-blue-200 bg-blue-50 text-[#1D4ED8] hover:bg-blue-100',
        iconClass: 'text-[#2563EB]',
      };
    }
    return {
      label: t.sync.onlineSynced,
      icon: CheckCircle2,
      classes: 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
      iconClass: 'text-[#10B981]',
    };
  })();

  const SyncIcon = syncBadge.icon;

  const handleMobileNavSelect = (tab: AppTabId) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between gap-2 border-b border-slate-200 px-3.5">
          <button
            type="button"
            onClick={() => onSelectTab('pos')}
            className="flex min-w-0 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <img
              src={brandIconSrc}
              alt="StockSmart AI"
              className="h-8 w-8 shrink-0 rounded-lg object-cover"
            />
            {!sidebarCollapsed && (
              <span className="font-display text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap truncate">
                {t.appName}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            title={sidebarCollapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
            aria-label={sidebarCollapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0F172A]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-4" aria-label="Main navigation">
          {!sidebarCollapsed && (
            <div className="mb-2 px-2.5 text-xs font-semibold text-slate-400">
              {t.nav.coreSection}
            </div>
          )}
          <ul className="space-y-1">
            {CORE_TAB_IDS.map((tabId) => {
              const Icon = TAB_ICONS[tabId];
              const isActive = activeTab === tabId;
              return (
                <li key={tabId}>
                  <button
                    type="button"
                    onClick={() => onSelectTab(tabId)}
                    title={sidebarCollapsed ? getTabLabel(tabId) : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                      sidebarCollapsed ? 'justify-center px-0' : ''
                    } ${
                      isActive
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon className="h-[19px] w-[19px] shrink-0" />
                    {!sidebarCollapsed && (
                      <span className="truncate whitespace-nowrap">{getTabLabel(tabId)}</span>
                    )}
                    {tabId === 'pos' && cartItemCount > 0 && !sidebarCollapsed && (
                      <span
                        className={`ml-auto font-mono text-xs font-bold tabular-nums ${
                          isActive ? 'text-white' : 'text-[#2563EB]'
                        }`}
                      >
                        {cartItemCount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Pro Mode Modules */}
          {proMode && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              {!sidebarCollapsed && (
                <div className="mb-2 px-2.5 text-xs font-semibold text-slate-400">
                  {t.nav.proSection}
                </div>
              )}
              <ul className="space-y-1">
                {visibleProTabs.map((tabId) => {
                  const Icon = TAB_ICONS[tabId];
                  const isActive = activeTab === tabId;
                  return (
                    <li key={tabId}>
                      <button
                        type="button"
                        onClick={() => onSelectTab(tabId)}
                        title={sidebarCollapsed ? getTabLabel(tabId) : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                          sidebarCollapsed ? 'justify-center px-0' : ''
                        } ${
                          isActive
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        {!sidebarCollapsed && (
                          <span className="truncate whitespace-nowrap">{getTabLabel(tabId)}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </nav>

        {/* Sidebar Footer: Account, PWA Install & Settings */}
        <div className="space-y-2 border-t border-slate-200 p-2.5">
          {!sidebarCollapsed && <PWAInstallButton t={t} variant="compact" />}

          <button
            type="button"
            onClick={accountEmail ? () => onSelectTab('settings') : onOpenAuth}
            title={
              sidebarCollapsed
                ? accountEmail ?? (language === 'hi' ? 'क्लाउड साइन इन' : 'Cloud Sign In')
                : undefined
            }
            className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-slate-100 ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            {accountEmail ? (
              <UserCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            ) : (
              <LogIn className="h-4 w-4 shrink-0 text-[#2563EB]" />
            )}
            {!sidebarCollapsed && (
              <span className="truncate whitespace-nowrap">
                {accountEmail ?? (language === 'hi' ? 'क्लाउड साइन इन' : 'Cloud Sign In')}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            title={sidebarCollapsed ? t.nav.settings : undefined}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            } ${
              activeTab === 'settings'
                ? 'bg-[#0F172A] text-white'
                : 'text-slate-700 hover:bg-slate-100 hover:text-[#0F172A]'
            }`}
          >
            <Settings className="h-[19px] w-[19px] shrink-0" />
            {!sidebarCollapsed && (
              <span className="truncate whitespace-nowrap">{t.nav.settings}</span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Compact 56px height) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm md:px-6">
          {/* Left: Brand / Active View Title */}
          <div className="flex min-w-0 items-center gap-2.5">
            {proMode && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={t.nav.openMenu}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <img
              src={brandIconSrc}
              alt="StockSmart AI"
              className="h-7 w-7 shrink-0 rounded-lg object-cover md:hidden"
            />
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="font-display text-base font-bold text-[#0F172A] truncate">
                {getTabLabel(activeTab)}
              </h1>
              {storeName && (
                <span className="hidden text-xs text-slate-500 lg:inline truncate max-w-[260px]">
                  · {storeName}
                </span>
              )}
              {hasDemoData && (
                <span className="hidden text-xs font-medium text-[#F59E0B] xl:inline whitespace-nowrap">
                  · {t.common.demoDataTag}
                </span>
              )}
              {activeRole !== 'owner' && (
                <span className="text-xs font-semibold uppercase text-[#2563EB] whitespace-nowrap">
                  · {activeRole}
                </span>
              )}
            </div>
          </div>

          {/* Right: Live Sync Status Badge + Language Toggle + Mobile Settings */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenSyncDrawer}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${syncBadge.classes}`}
            >
              <SyncIcon className={`h-3.5 w-3.5 shrink-0 ${syncBadge.iconClass}`} />
              <span className="max-w-[140px] truncate sm:max-w-none">{syncBadge.label}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label={t.lang.toggleLabel}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
              <span>{language === 'en' ? 'EN → हिं' : 'हिं → EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              aria-label={t.nav.settings}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors md:hidden ${
                activeTab === 'settings'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Non-intrusive Offline Banner */}
        {!syncStatus.isOnline && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 md:px-6">
            <div className="mx-auto flex max-w-6xl items-center gap-2">
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              <span>{t.pwa.offlineBanner}</span>
            </div>
          </div>
        )}

        {/* Active Viewport Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-24 md:px-6 md:py-6 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile-First Fixed Bottom Navigation Bar (Strictly 5 Simple Mode Tabs) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-[60px] grid-cols-5 items-center">
          {CORE_TAB_IDS.map((tabId) => {
            const Icon = TAB_ICONS[tabId];
            const isActive = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => onSelectTab(tabId)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-[#2563EB]"
                  />
                )}
                <div className="relative">
                  <Icon className="h-5 w-5 shrink-0" />
                  {tabId === 'pos' && cartItemCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {cartItemCount}
                    </span>
                  )}
                </div>
                <span className="max-w-full truncate leading-none">{getTabLabel(tabId)}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Pro Mode Slide-Over Menu */}
      {mobileMenuOpen && proMode && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t.nav.proSection}
        >
          <div
            className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2.5">
                <img src={brandIconSrc} alt="StockSmart AI" className="h-7 w-7 rounded-lg object-cover" />
                <span className="font-display text-base font-bold text-[#0F172A]">
                  {t.nav.proSection}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t.nav.closeMenu}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              <ul className="space-y-1">
                {visibleProTabs.map((tabId) => {
                  const Icon = TAB_ICONS[tabId];
                  const isActive = activeTab === tabId;
                  return (
                    <li key={tabId}>
                      <button
                        type="button"
                        onClick={() => handleMobileNavSelect(tabId)}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="truncate">{getTabLabel(tabId)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="space-y-2 border-t border-slate-200 p-3">
              <PWAInstallButton t={t} variant="compact" />
              {!accountEmail && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth();
                  }}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl bg-blue-50 px-3.5 py-2.5 text-sm font-semibold text-[#2563EB]"
                >
                  <LogIn className="h-5 w-5 shrink-0" />
                  <span>{language === 'hi' ? 'क्लाउड साइन इन' : 'Cloud Sign In'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleMobileNavSelect('settings')}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl bg-slate-100 px-3.5 py-2.5 text-sm font-medium text-[#0F172A]"
              >
                <Settings className="h-5 w-5 shrink-0" />
                <span>{t.nav.settings}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
