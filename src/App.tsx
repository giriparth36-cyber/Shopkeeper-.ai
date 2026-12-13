import {useEffect, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {AppShell} from './components/AppShell';
import {AuthModal} from './components/auth/AuthModal';
import {OnboardingWizard} from './components/onboarding/OnboardingWizard';
import {SyncQueueDrawer} from './components/SyncQueueDrawer';
import {AuditLogsView} from './components/views/AuditLogsView';
import {BatchesView} from './components/views/BatchesView';
import {ExpensesView} from './components/views/ExpensesView';
import {KhataView} from './components/views/KhataView';
import {PosView} from './components/views/PosView';
import {ProfitView} from './components/views/ProfitView';
import {PurchasesView} from './components/views/PurchasesView';
import {ReportsView} from './components/views/ReportsView';
import {ScanView} from './components/views/ScanView';
import {SettingsView, type SettingsSectionTab} from './components/views/SettingsView';
import {StockView} from './components/views/StockView';
import {SuppliersView} from './components/views/SuppliersView';
import {TeamView} from './components/views/TeamView';
import {offlineDb, recordAuditLog, type BusinessRecord, type TeamRole} from './db/offlineDb';
import {useAuth} from './hooks/useAuth';
import {useSyncStatus} from './hooks/useSyncStatus';
import {translations, type Language} from './i18n';
import {getDefaultBatchExpiryForCategory} from './lib/categoryDefaults';
import {fetchCloudMemberRole} from './lib/rbac';
import type {PosCartItem} from './types/cart';
import {isProTab, type AppTabId} from './types/navigation';

const STORAGE_LANG_KEY = 'stocksmart_lang';
const STORAGE_PRO_KEY = 'stocksmart_pro_mode';
const STORAGE_BATCH_KEY = 'stocksmart_batch_expiry_override';
const STORAGE_ROLE_KEY = 'stocksmart_terminal_role';

function readInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    return saved === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

function readInitialProMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_PRO_KEY) === 'true';
  } catch {
    return false;
  }
}

function readInitialBatchExpiry(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_BATCH_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function readInitialRole(): TeamRole {
  try {
    const saved = localStorage.getItem(STORAGE_ROLE_KEY);
    if (saved === 'manager' || saved === 'staff') return saved;
    return 'owner';
  } catch {
    return 'owner';
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTabId>('pos');
  const [settingsSection, setSettingsSection] = useState<SettingsSectionTab>('general');
  const [language, setLanguage] = useState<Language>(readInitialLanguage);
  const [proMode, setProMode] = useState<boolean>(readInitialProMode);
  const [enableBatchExpiry, setEnableBatchExpiry] = useState<boolean>(readInitialBatchExpiry);
  const [localRole, setLocalRole] = useState<TeamRole>(readInitialRole);
  const [cloudRole, setCloudRole] = useState<TeamRole | null>(null);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [posCart, setPosCart] = useState<PosCartItem[]>([]);

  const auth = useAuth();
  const syncStatus = useSyncStatus();
  const t = translations[language];

  // Observe active store metadata & whether demo records are present in Dexie
  const storeMeta = useLiveQuery(async () => {
    const businesses = await offlineDb.businesses.toArray();
    const realBiz = businesses.find((b) => !b.is_demo) ?? null;
    const demoBiz = businesses.find((b) => b.is_demo === true) ?? null;
    const activeBiz = realBiz ?? demoBiz ?? null;
    const demoProductCount = (await offlineDb.products.toArray()).filter((p) => p.is_demo).length;

    return {
      realBiz,
      activeBiz,
      storeName: activeBiz?.name ?? null,
      storeLogoUrl: activeBiz?.logo_data_url,
      hasDemoData: Boolean(demoBiz) || demoProductCount > 0,
    };
  }, []);

  const activeBusinessId = storeMeta?.activeBiz?.business_id ?? 'local-default-business';
  const actorName = auth.localProfile.fullName || storeMeta?.activeBiz?.owner_name || 'Shop Owner';
  const activeRole: TeamRole = cloudRole ?? localRole;
  const cloudRoleLocked = cloudRole !== null;

  // Resolve authoritative role from Supabase business_members when cloud session is active
  useEffect(() => {
    let cancelled = false;
    if (!auth.user || !storeMeta?.realBiz?.business_id) {
      setCloudRole(null);
      return;
    }
    void fetchCloudMemberRole(storeMeta.realBiz.business_id, auth.user.id).then((resolved) => {
      if (!cancelled) setCloudRole(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [auth.user, storeMeta?.realBiz?.business_id]);

  const handleChangeLocalTerminalRole = (nextRole: TeamRole) => {
    setLocalRole(nextRole);
    try {
      localStorage.setItem(STORAGE_ROLE_KEY, nextRole);
    } catch {
      // Ignore storage restriction
    }
    void recordAuditLog({
      actor_name: actorName,
      actor_role: activeRole,
      action: 'SWITCH_TERMINAL_ROLE',
      entity_type: 'team_members',
      summary: `Switched counter terminal role to ${nextRole.toUpperCase()}`,
      is_demo: false,
    });
  };

  // Auto-open Onboarding Wizard on first cloud login when no real store has been set up yet
  useEffect(() => {
    if (!auth.loading && auth.user && storeMeta !== undefined && !storeMeta.realBiz) {
      setOnboardingOpen(true);
    }
  }, [auth.loading, auth.user, storeMeta]);

  useEffect(() => {
    document.documentElement.lang = language === 'hi' ? 'hi' : 'en';
    try {
      localStorage.setItem(STORAGE_LANG_KEY, language);
    } catch {
      // Ignore private browsing storage restrictions
    }
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRO_KEY, String(proMode));
    } catch {
      // Ignore private browsing storage restrictions
    }
  }, [proMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BATCH_KEY, String(enableBatchExpiry));
    } catch {
      // Ignore private browsing storage restrictions
    }
  }, [enableBatchExpiry]);

  const handleToggleLanguage = () => {
    setLanguage((prev) => (prev === 'en' ? 'hi' : 'en'));
  };

  const handleToggleProMode = (enabled: boolean) => {
    setProMode(enabled);
    if (!enabled && isProTab(activeTab)) {
      setActiveTab('settings');
    }
    void recordAuditLog({
      actor_name: storeMeta?.storeName ?? 'Shop Owner',
      actor_role: 'owner',
      action: enabled ? 'ENABLE_PRO_MODE' : 'DISABLE_PRO_MODE',
      entity_type: 'businesses',
      summary: enabled ? 'Unlocked Pro Mode modules' : 'Switched back to Simple Mode (5 core tabs)',
      is_demo: false,
    });
  };

  const handleToggleBatchExpiry = (enabled: boolean) => {
    setEnableBatchExpiry(enabled);
    if (!enabled && activeTab === 'batches') {
      setActiveTab('settings');
    }
    if (storeMeta?.realBiz?.id !== undefined) {
      void offlineDb.businesses.update(storeMeta.realBiz.id, {
        enable_batch_expiry: enabled,
        updated_at: new Date().toISOString(),
      });
    }
  };

  const handleOnboardingComplete = (saved: BusinessRecord) => {
    const nextBatch =
      typeof saved.enable_batch_expiry === 'boolean'
        ? saved.enable_batch_expiry
        : getDefaultBatchExpiryForCategory(saved.category ?? 'general');
    setEnableBatchExpiry(nextBatch);
  };

  const handleOpenSettingsSection = (section: SettingsSectionTab) => {
    setSettingsSection(section);
    setActiveTab('settings');
  };

  const handleDeviceWiped = () => {
    setPosCart([]);
    setProMode(false);
    setEnableBatchExpiry(true);
    setSettingsSection('general');
    setActiveTab('pos');
  };

  const handleAddToCart = (incoming: PosCartItem) => {
    setPosCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.cart_key === incoming.cart_key);
      if (existingIdx >= 0 && !incoming.is_loose_item) {
        return prev.map((item, idx) =>
          idx === existingIdx
            ? {...item, qty: Math.round((item.qty + incoming.qty) * 1000) / 1000}
            : item,
        );
      }
      return [...prev, incoming];
    });
  };

  const handleAddMultipleToCart = (incomingItems: PosCartItem[]) => {
    setPosCart((prev) => {
      const next = [...prev];
      for (const incoming of incomingItems) {
        const existingIdx = next.findIndex((item) => item.cart_key === incoming.cart_key);
        if (existingIdx >= 0 && !incoming.is_loose_item) {
          next[existingIdx] = {
            ...next[existingIdx],
            qty: Math.round((next[existingIdx].qty + incoming.qty) * 1000) / 1000,
          };
        } else {
          next.push(incoming);
        }
      }
      return next;
    });
  };

  const handleUpdateCartQty = (cartKey: string, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((item) =>
          item.cart_key === cartKey
            ? {...item, qty: Math.round((item.qty + delta) * 1000) / 1000}
            : item,
        )
        .filter((item) => item.qty > 0),
    );
  };

  const handleUpdateItemDiscount = (cartKey: string, discount: number) => {
    setPosCart((prev) =>
      prev.map((item) =>
        item.cart_key === cartKey ? {...item, item_discount: discount} : item,
      ),
    );
  };

  const handleRemoveFromCart = (cartKey: string) => {
    setPosCart((prev) => prev.filter((item) => item.cart_key !== cartKey));
  };

  const handleClearCart = () => {
    setPosCart([]);
  };

  const renderActiveView = () => {
    if (activeTab === 'settings') {
      return (
        <SettingsView
          initialSection={settingsSection}
          proMode={proMode}
          onToggleProMode={handleToggleProMode}
          enableBatchExpiry={enableBatchExpiry}
          onToggleBatchExpiry={handleToggleBatchExpiry}
          language={language}
          onChangeLanguage={setLanguage}
          auth={auth}
          syncStatus={syncStatus}
          onOpenSyncDrawer={() => setSyncDrawerOpen(true)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
          onDeviceWiped={handleDeviceWiped}
          activeRole={activeRole}
          actorName={actorName}
          cloudRoleLocked={cloudRoleLocked}
          onChangeLocalTerminalRole={handleChangeLocalTerminalRole}
          t={t}
        />
      );
    }

    if (activeTab === 'stock') {
      return (
        <StockView
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
          activeRole={activeRole}
          enableBatchExpiry={enableBatchExpiry}
          onAddToCart={handleAddToCart}
          onOpenBatchesTab={enableBatchExpiry ? () => setActiveTab('batches') : undefined}
        />
      );
    }

    if (activeTab === 'scan') {
      return (
        <ScanView
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
          activeRole={activeRole}
          onAddToCart={handleAddToCart}
        />
      );
    }

    if (activeTab === 'batches') {
      return <BatchesView language={language} actorName={actorName} />;
    }

    if (activeTab === 'pos') {
      return (
        <PosView
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
          activeBusiness={storeMeta?.activeBiz ?? null}
          cart={posCart}
          onAddToCart={handleAddToCart}
          onAddMultipleToCart={handleAddMultipleToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onUpdateItemDiscount={handleUpdateItemDiscount}
          onRemoveFromCart={handleRemoveFromCart}
          onClearCart={handleClearCart}
          onOpenScanTab={() => setActiveTab('scan')}
        />
      );
    }

    if (activeTab === 'khata') {
      return (
        <KhataView
          language={language}
          actorName={actorName}
          activeBusiness={storeMeta?.activeBiz ?? null}
        />
      );
    }

    if (activeTab === 'purchases') {
      return (
        <PurchasesView
          language={language}
          actorName={actorName}
          activeBusinessId={activeBusinessId}
          onOpenSuppliersTab={() => setActiveTab('suppliers')}
        />
      );
    }

    if (activeTab === 'suppliers') {
      return (
        <SuppliersView
          language={language}
          actorName={actorName}
          onOpenPurchasesTab={() => setActiveTab('purchases')}
        />
      );
    }

    if (activeTab === 'profit') {
      return (
        <ProfitView
          language={language}
          activeRole={activeRole}
          activeBusinessId={activeBusinessId}
          onOpenExpensesTab={proMode ? () => setActiveTab('expenses') : undefined}
          onOpenReportsTab={proMode ? () => setActiveTab('gst') : undefined}
          onGoToPos={() => setActiveTab('pos')}
        />
      );
    }

    if (activeTab === 'expenses') {
      return (
        <ExpensesView
          language={language}
          actorName={actorName}
          activeRole={activeRole}
          onGoToPos={() => setActiveTab('pos')}
        />
      );
    }

    if (activeTab === 'gst') {
      return (
        <ReportsView
          language={language}
          activeRole={activeRole}
          activeBusiness={storeMeta?.activeBiz ?? null}
          onGoToPos={() => setActiveTab('pos')}
        />
      );
    }

    if (activeTab === 'team') {
      return (
        <TeamView
          language={language}
          activeBusinessId={activeBusinessId}
          actorName={actorName}
          actorEmail={auth.user?.email ?? auth.localProfile.email ?? null}
          activeRole={activeRole}
          cloudRoleLocked={cloudRoleLocked}
          onChangeLocalTerminalRole={handleChangeLocalTerminalRole}
        />
      );
    }

    return (
      <AuditLogsView
        language={language}
        activeRole={activeRole}
        businessName={storeMeta?.storeName ?? 'StockSmart AI Store'}
        onGoToPos={() => setActiveTab('pos')}
      />
    );
  };

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        proMode={proMode}
        enableBatchExpiry={enableBatchExpiry}
        activeRole={activeRole}
        language={language}
        onToggleLanguage={handleToggleLanguage}
        syncStatus={syncStatus}
        onOpenSyncDrawer={() => setSyncDrawerOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        accountEmail={auth.user?.email ?? null}
        storeName={storeMeta?.storeName ?? null}
        storeLogoUrl={storeMeta?.storeLogoUrl}
        hasDemoData={storeMeta?.hasDemoData ?? false}
        cartItemCount={posCart.length}
        t={t}
      >
        {renderActiveView()}
      </AppShell>

      <SyncQueueDrawer
        open={syncDrawerOpen}
        onClose={() => setSyncDrawerOpen(false)}
        syncStatus={syncStatus}
        t={t}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        auth={auth}
        language={language}
        onOpenCloudGuide={() => handleOpenSettingsSection('cloud')}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />

      <OnboardingWizard
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        existingBusiness={storeMeta?.realBiz ?? null}
        defaultEmail={auth.user?.email ?? auth.localProfile.email}
        defaultOwnerName={auth.localProfile.fullName}
        defaultPhone={auth.localProfile.phone}
        language={language}
        proMode={proMode}
        onComplete={handleOnboardingComplete}
      />
    </>
  );
}
