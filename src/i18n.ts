export type Language = 'en' | 'hi';

export interface TranslationDictionary {
  appName: string;
  appShortTag: string;
  // Navigation
  nav: {
    pos: string;
    scan: string;
    stock: string;
    khata: string;
    profit: string;
    batches: string;
    purchases: string;
    suppliers: string;
    expenses: string;
    gst: string;
    team: string;
    audit: string;
    settings: string;
    coreSection: string;
    proSection: string;
    collapseSidebar: string;
    expandSidebar: string;
    openMenu: string;
    closeMenu: string;
    moreModules: string;
  };
  // Top bar & Sync
  sync: {
    onlineSynced: string;
    onlinePending: string;
    offlinePending: string;
    offlineNoPending: string;
    drawerTitle: string;
    drawerSubtitle: string;
    localFirstActive: string;
    cloudNotConfigured: string;
    cloudConnected: string;
    pendingCount: string;
    syncedCount: string;
    failedCount: string;
    emptyQueue: string;
    emptyQueueDesc: string;
    testQueueAction: string;
    clearSynced: string;
    retryFailed: string;
    statusPending: string;
    statusSynced: string;
    statusFailed: string;
    close: string;
  };
  // Language
  lang: {
    toggleLabel: string;
    english: string;
    hinglish: string;
  };
  // Common states & buttons
  common: {
    loadingTitle: string;
    loadingDesc: string;
    errorTitle: string;
    errorDesc: string;
    retry: string;
    emptyTitle: string;
    loadSampleBtn: string;
    openSettingsBtn: string;
    demoDataTag: string;
    realDataTag: string;
    stage1Note: string;
    recordsCount: string;
    itemsUnit: string;
    save: string;
    saving: string;
    saved: string;
    cancel: string;
    close: string;
    viewSyncQueue: string;
  };
  // PWA Install
  pwa: {
    installBtn: string;
    installIOSBtn: string;
    installedLabel: string;
    iosModalTitle: string;
    iosStep1: string;
    iosStep2: string;
    offlineBanner: string;
    readyOffline: string;
  };
  // Settings
  settings: {
    title: string;
    subtitle: string;
    modeCardTitle: string;
    modeCardDesc: string;
    simpleModeLabel: string;
    simpleModeDesc: string;
    proModeLabel: string;
    proModeDesc: string;
    proModulesList: string;
    languageCardTitle: string;
    languageCardDesc: string;
    demoCardTitle: string;
    demoCardDesc: string;
    demoSafetyNote: string;
    loadSampleBtn: string;
    loadingSampleBtn: string;
    clearDemoBtn: string;
    clearingDemoBtn: string;
    demoRecordsLabel: string;
    realRecordsLabel: string;
    demoLoadedAlert: string;
    demoClearedAlert: string;
    storeCardTitle: string;
    storeCardDesc: string;
    shopName: string;
    ownerName: string;
    mobileLabel: string;
    gstinLabel: string;
    pincodeLabel: string;
    cityLabel: string;
    addressLabel: string;
    saveStoreBtn: string;
    storeSavedAlert: string;
    invalidMobile: string;
    invalidPincode: string;
    requiredField: string;
    storageCardTitle: string;
    storageCardDesc: string;
    tableNameCol: string;
    totalRowsCol: string;
    demoRowsCol: string;
    pwaCardTitle: string;
    pwaCardDesc: string;
  };
  // Module headings & empty states
  modules: {
    pos: {title: string; subtitle: string; emptyDesc: string; metricSales: string; metricBills: string; metricAvg: string};
    scan: {title: string; subtitle: string; emptyDesc: string; metricPending: string; metricItems: string; metricValue: string};
    stock: {title: string; subtitle: string; emptyDesc: string; metricSkus: string; metricLow: string; metricValue: string};
    khata: {title: string; subtitle: string; emptyDesc: string; metricReceivable: string; metricCustomers: string; metricPayments: string};
    profit: {title: string; subtitle: string; emptyDesc: string; metricNetProfit: string; metricRevenue: string; metricExpenses: string};
    batches: {title: string; subtitle: string; emptyDesc: string; metricBatches: string; metricExpiring: string; metricUnits: string};
    purchases: {title: string; subtitle: string; emptyDesc: string; metricBills: string; metricTotal: string; metricGst: string};
    suppliers: {title: string; subtitle: string; emptyDesc: string; metricSuppliers: string; metricPayable: string; metricPayments: string};
    expenses: {title: string; subtitle: string; emptyDesc: string; metricCount: string; metricTotal: string; metricMode: string};
    gst: {title: string; subtitle: string; emptyDesc: string; metricOutputGst: string; metricInputGst: string; metricNetGst: string};
    team: {title: string; subtitle: string; emptyDesc: string; ownerRole: string; managerRole: string; cashierRole: string};
    audit: {title: string; subtitle: string; emptyDesc: string; metricLogs: string; metricActors: string; metricLatest: string};
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    appName: 'StockSmart AI',
    appShortTag: 'Local-First Store OS',
    nav: {
      pos: 'POS Bill',
      scan: 'Scan',
      stock: 'Stock',
      khata: 'Khata (Udhaar)',
      profit: 'Profit',
      batches: 'Batches & Expiry',
      purchases: 'Purchases',
      suppliers: 'Suppliers',
      expenses: 'Expenses',
      gst: 'GST Reports',
      team: 'Team (RBAC)',
      audit: 'Audit Logs',
      settings: 'Settings',
      coreSection: 'Daily Counter',
      proSection: 'Pro Modules',
      collapseSidebar: 'Collapse sidebar',
      expandSidebar: 'Expand sidebar',
      openMenu: 'Open navigation menu',
      closeMenu: 'Close menu',
      moreModules: 'More',
    },
    sync: {
      onlineSynced: 'Online • All Synced',
      onlinePending: 'Online • {count} Pending Sync',
      offlinePending: 'Offline Mode • {count} Pending Sync',
      offlineNoPending: 'Offline Mode • 0 Pending Sync',
      drawerTitle: 'Local-First Sync Queue',
      drawerSubtitle: 'Every change is saved to IndexedDB first with a UUID client_tx_id.',
      localFirstActive: 'Local-First IndexedDB Active',
      cloudNotConfigured: 'Running offline-first (Supabase env vars not set — all data stays safe locally).',
      cloudConnected: 'Cloud sync endpoint configured.',
      pendingCount: 'Pending',
      syncedCount: 'Synced',
      failedCount: 'Failed',
      emptyQueue: 'Sync queue is clear',
      emptyQueueDesc: 'New store edits, sales, and expenses appear here with a unique client_tx_id.',
      testQueueAction: 'Log Test Ping',
      clearSynced: 'Clear Synced',
      retryFailed: 'Retry Failed',
      statusPending: 'Pending',
      statusSynced: 'Synced',
      statusFailed: 'Failed',
      close: 'Close',
    },
    lang: {
      toggleLabel: 'Switch language to Hindi / Hinglish',
      english: 'English',
      hinglish: 'हिंदी / Hinglish',
    },
    common: {
      loadingTitle: 'Reading local store database…',
      loadingDesc: 'Loading records from on-device IndexedDB storage.',
      errorTitle: 'Could not read local storage',
      errorDesc: 'IndexedDB encountered an error while loading this screen.',
      retry: 'Try Again',
      emptyTitle: 'No records yet',
      loadSampleBtn: 'Load Sample Store Data',
      openSettingsBtn: 'Open Settings',
      demoDataTag: 'Demo Data',
      realDataTag: 'Your Store',
      stage1Note: 'Stage 1 Local-First Foundation — Live IndexedDB preview ready for full workflows.',
      recordsCount: 'records',
      itemsUnit: 'items',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      cancel: 'Cancel',
      close: 'Close',
      viewSyncQueue: 'Inspect Sync Queue',
    },
    pwa: {
      installBtn: 'Install App',
      installIOSBtn: 'Install on iPhone / iPad',
      installedLabel: 'Installed as App',
      iosModalTitle: 'Install StockSmart AI on iPhone / iPad',
      iosStep1: 'Tap the Share button in the Safari browser toolbar.',
      iosStep2: 'Scroll down and tap "Add to Home Screen" to use offline like a native app.',
      offlineBanner: 'You are offline — StockSmart AI is running smoothly from local storage.',
      readyOffline: 'Offline caching active via Workbox PWA',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Configure store profile, Simple/Pro Mode, language, offline PWA, and isolated demo data.',
      modeCardTitle: 'Workspace Mode',
      modeCardDesc: 'Keep the counter uncluttered with 5 essential tabs, or unlock Pro Mode for advanced operations.',
      simpleModeLabel: 'Simple Mode (Default)',
      simpleModeDesc: 'Strictly 5 counter tabs: POS Bill, Scan, Stock, Khata (Udhaar), and Profit.',
      proModeLabel: 'Pro Mode',
      proModeDesc: 'Unlocks 7 extra modules for growing stores and multi-staff teams.',
      proModulesList: 'Batches & Expiry · Purchases · Suppliers · Expenses · GST Reports · Team (RBAC) · Audit Logs',
      languageCardTitle: 'App Language',
      languageCardDesc: 'Switch immediately between English and Hindi / Hinglish across all screens.',
      demoCardTitle: 'Demo Mode Separation',
      demoCardDesc: 'Test StockSmart AI safely with realistic Indian Kirana sample data tagged with is_demo: true.',
      demoSafetyNote: 'Demo records are strictly tagged and cleared without touching your real store accounts.',
      loadSampleBtn: 'Load Sample Store Data',
      loadingSampleBtn: 'Loading Sample Data…',
      clearDemoBtn: 'Clear Demo Data',
      clearingDemoBtn: 'Clearing Demo Data…',
      demoRecordsLabel: 'Demo Records in DB',
      realRecordsLabel: 'Real Store Records',
      demoLoadedAlert: 'Loaded {count} sample Kirana store records (tagged is_demo: true).',
      demoClearedAlert: 'Removed {count} demo records. Your real store data remains untouched.',
      storeCardTitle: 'Your Store Profile (Local-First)',
      storeCardDesc: 'Saved directly to IndexedDB businesses table and queued for future cloud sync.',
      shopName: 'Shop / Business Name',
      ownerName: 'Owner Name',
      mobileLabel: 'Mobile Number (+91)',
      gstinLabel: 'GSTIN (Optional)',
      pincodeLabel: '6-Digit Pincode',
      cityLabel: 'City',
      addressLabel: 'Shop Address',
      saveStoreBtn: 'Save Store Profile',
      storeSavedAlert: 'Store profile saved locally and queued in sync_queue.',
      invalidMobile: 'Enter a valid 10-digit Indian mobile number.',
      invalidPincode: 'Enter a valid 6-digit Indian pincode.',
      requiredField: 'Shop name and owner name are required.',
      storageCardTitle: 'Local-First Dexie Database',
      storageCardDesc: 'Live row counts across all 14 IndexedDB tables running directly on this device.',
      tableNameCol: 'Table',
      totalRowsCol: 'Total Rows',
      demoRowsCol: 'Demo Tagged',
      pwaCardTitle: 'Installable Offline PWA',
      pwaCardDesc: 'Install StockSmart AI on your counter phone or billing desktop for instant offline launches.',
    },
    modules: {
      pos: {
        title: 'POS Bill',
        subtitle: 'Fast counter billing, UPI/Cash/Khata split payments, and GST receipts.',
        emptyDesc: 'No bills recorded yet. Load sample Kirana data to preview recent counter invoices from IndexedDB.',
        metricSales: 'Total Billed',
        metricBills: 'Bills Saved',
        metricAvg: 'Avg Bill Value',
      },
      scan: {
        title: 'Scan',
        subtitle: 'Barcode product lookup and AI supplier bill OCR queue.',
        emptyDesc: 'No scanned supplier bills queued yet. Load sample data to inspect pending_ocr_bills in Dexie.',
        metricPending: 'OCR Bills Queued',
        metricItems: 'Detected Items',
        metricValue: 'Estimated Bill Value',
      },
      stock: {
        title: 'Stock',
        subtitle: 'Live item quantities, MRP, purchase cost, and low-stock alerts.',
        emptyDesc: 'Your local product catalog is empty. Load sample Kirana items to inspect stock levels and margins.',
        metricSkus: 'Total Items',
        metricLow: 'Low Stock Alerts',
        metricValue: 'Inventory Cost Value',
      },
      khata: {
        title: 'Khata (Udhaar)',
        subtitle: 'Customer credit ledger, pending balances, and payment collections.',
        emptyDesc: 'No Khata customers yet. Load sample store data to view Udhaar balances and payment history.',
        metricReceivable: 'Total Udhaar Due',
        metricCustomers: 'Khata Customers',
        metricPayments: 'Collections Logged',
      },
      profit: {
        title: 'Profit',
        subtitle: 'Real margin visibility: sales revenue minus item cost and shop expenses.',
        emptyDesc: 'No sales or expense records yet. Load sample data to preview live local profit calculations.',
        metricNetProfit: 'Net Profit',
        metricRevenue: 'Gross Sales',
        metricExpenses: 'Shop Expenses',
      },
      batches: {
        title: 'Batches & Expiry',
        subtitle: 'Track batch numbers, manufacturing dates, and near-expiry alerts.',
        emptyDesc: 'No product batches recorded yet. Load sample store data to inspect near-expiry batch tracking.',
        metricBatches: 'Active Batches',
        metricExpiring: 'Expiring ≤ 30 Days',
        metricUnits: 'Batch Units',
      },
      purchases: {
        title: 'Purchases',
        subtitle: 'Wholesale inward invoices, input GST credits, and supplier payment status.',
        emptyDesc: 'No purchase invoices stored yet. Load sample store data to preview inward bills.',
        metricBills: 'Purchase Bills',
        metricTotal: 'Purchase Value',
        metricGst: 'Input GST',
      },
      suppliers: {
        title: 'Suppliers',
        subtitle: 'Wholesaler directory, GSTIN records, and payable balances.',
        emptyDesc: 'No suppliers added yet. Load sample store data to preview wholesaler balances.',
        metricSuppliers: 'Active Suppliers',
        metricPayable: 'Total Payable',
        metricPayments: 'Supplier Payouts',
      },
      expenses: {
        title: 'Expenses',
        subtitle: 'Daily shop overhead like electricity, rent, staff tea, and packaging.',
        emptyDesc: 'No shop expenses logged yet. Load sample store data to preview overhead entries.',
        metricCount: 'Expense Entries',
        metricTotal: 'Total Expenses',
        metricMode: 'Primary Mode',
      },
      gst: {
        title: 'GST Reports',
        subtitle: 'Output GST from POS sales vs. Input GST from supplier purchases.',
        emptyDesc: 'No GST transactions yet. Load sample store data to view live Output vs. Input GST summary.',
        metricOutputGst: 'Output GST (Sales)',
        metricInputGst: 'Input GST (Purchases)',
        metricNetGst: 'Net GST Position',
      },
      team: {
        title: 'Team (RBAC)',
        subtitle: 'Role-based permissions for Shop Owner, Store Manager, and Billing Cashier.',
        emptyDesc: 'Role permissions are ready for multi-staff setup in upcoming stages.',
        ownerRole: 'Owner — Full Access (Profit, Settings, Audit, Delete)',
        managerRole: 'Manager — Stock, Purchases, Suppliers, Batches, Reports',
        cashierRole: 'Cashier — POS Billing, Barcode Scan, Customer Khata Collection',
      },
      audit: {
        title: 'Audit Logs',
        subtitle: 'Tamper-evident local activity trail for bills, stock edits, and settings.',
        emptyDesc: 'No audit events logged yet. Save your store profile or load sample data to see live audit logs.',
        metricLogs: 'Events Logged',
        metricActors: 'Active Staff',
        metricLatest: 'Latest Action',
      },
    },
  },
  hi: {
    appName: 'StockSmart AI',
    appShortTag: 'लोकल-फर्स्ट दुकान सिस्टम',
    nav: {
      pos: 'POS बिल',
      scan: 'स्कैन',
      stock: 'स्टॉक',
      khata: 'खाता (उधार)',
      profit: 'मुनाफा',
      batches: 'बैच और एक्सपायरी',
      purchases: 'खरीद (Purchase)',
      suppliers: 'सप्लायर्स',
      expenses: 'खर्चे',
      gst: 'GST रिपोर्ट्स',
      team: 'टीम (RBAC)',
      audit: 'ऑडिट लॉग',
      settings: 'सेटिंग्स',
      coreSection: 'रोज़ का काउंटर',
      proSection: 'प्रो मॉड्यूल',
      collapseSidebar: 'साइडबार छोटा करें',
      expandSidebar: 'साइडबार बड़ा करें',
      openMenu: 'मेनू खोलें',
      closeMenu: 'मेनू बंद करें',
      moreModules: 'और',
    },
    sync: {
      onlineSynced: 'ऑनलाइन • सब सिंक है',
      onlinePending: 'ऑनलाइन • {count} सिंक बाकी',
      offlinePending: 'ऑफ़लाइन मोड • {count} सिंक बाकी',
      offlineNoPending: 'ऑफ़लाइन मोड • 0 सिंक बाकी',
      drawerTitle: 'लोकल-फर्स्ट सिंक क्यू',
      drawerSubtitle: 'हर एंट्री पहले IndexedDB में UUID client_tx_id के साथ सेव होती है।',
      localFirstActive: 'लोकल IndexedDB चालू है',
      cloudNotConfigured: 'ऑफ़लाइन-फर्स्ट मोड चालू है (Supabase सेट नहीं है — आपका सारा डेटा डिवाइस में सुरक्षित है)।',
      cloudConnected: 'क्लाउड सिंक जुड़ा हुआ है।',
      pendingCount: 'बाकी (Pending)',
      syncedCount: 'सिंक हुए',
      failedCount: 'फेल हुए',
      emptyQueue: 'सिंक क्यू खाली है',
      emptyQueueDesc: 'दुकान की नई एंट्री, बिल और खर्चे यहाँ यूनिक client_tx_id के साथ दिखेंगे।',
      testQueueAction: 'टेस्ट एंट्री जोड़ें',
      clearSynced: 'सिंक हुए हटाएं',
      retryFailed: 'दोबारा कोशिश करें',
      statusPending: 'बाकी',
      statusSynced: 'सिंक',
      statusFailed: 'फेल',
      close: 'बंद करें',
    },
    lang: {
      toggleLabel: 'भाषा English में बदलें',
      english: 'English',
      hinglish: 'हिंदी / Hinglish',
    },
    common: {
      loadingTitle: 'लोकल डेटाबेस लोड हो रहा है…',
      loadingDesc: 'डिवाइस के IndexedDB से रिकॉर्ड पढ़े जा रहे हैं।',
      errorTitle: 'लोकल स्टोरेज पढ़ने में दिक्कत आई',
      errorDesc: 'यह स्क्रीन लोड करते समय IndexedDB में एरर आया।',
      retry: 'फिर से कोशिश करें',
      emptyTitle: 'अभी कोई रिकॉर्ड नहीं है',
      loadSampleBtn: 'सैंपल दुकान डेटा लोड करें',
      openSettingsBtn: 'सेटिंग्स खोलें',
      demoDataTag: 'डेमो डेटा',
      realDataTag: 'आपकी दुकान',
      stage1Note: 'स्टेज 1 लोकल-फर्स्ट फाउंडेशन — लाइव IndexedDB प्रीव्यू तैयार है।',
      recordsCount: 'रिकॉर्ड्स',
      itemsUnit: 'आइटम्स',
      save: 'सेव करें',
      saving: 'सेव हो रहा है…',
      saved: 'सेव हो गया',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      viewSyncQueue: 'सिंक क्यू देखें',
    },
    pwa: {
      installBtn: 'ऐप इंस्टॉल करें',
      installIOSBtn: 'iPhone / iPad पर इंस्टॉल करें',
      installedLabel: 'ऐप इंस्टॉल है',
      iosModalTitle: 'iPhone / iPad पर StockSmart AI इंस्टॉल करें',
      iosStep1: 'Safari टूलबार में नीचे Share बटन दबाएं।',
      iosStep2: 'नीचे स्क्रॉल करें और "Add to Home Screen" चुनें ताकि ऐप ऑफ़लाइन भी चले।',
      offlineBanner: 'आप ऑफ़लाइन हैं — StockSmart AI लोकल स्टोरेज से बिना रुके चल रहा है।',
      readyOffline: 'Workbox PWA ऑफ़लाइन कैशिंग चालू है',
    },
    settings: {
      title: 'सेटिंग्स',
      subtitle: 'दुकान की जानकारी, Simple/Pro मोड, भाषा, ऑफ़लाइन PWA और डेमो डेटा मैनेज करें।',
      modeCardTitle: 'वर्कस्पेस मोड',
      modeCardDesc: 'तेज़ काउंटर बिलिंग के लिए Simple Mode रखें, या बड़े काम के लिए Pro Mode अनलॉक करें।',
      simpleModeLabel: 'Simple Mode (डिफ़ॉल्ट)',
      simpleModeDesc: 'सिर्फ 5 ज़रूरी टैब: POS बिल, स्कैन, स्टॉक, खाता (उधार) और मुनाफा।',
      proModeLabel: 'Pro Mode',
      proModeDesc: 'बढ़ती दुकान और स्टाफ के लिए 7 अतिरिक्त मॉड्यूल खोलता है।',
      proModulesList: 'बैच और एक्सपायरी · खरीद · सप्लायर्स · खर्चे · GST रिपोर्ट्स · टीम (RBAC) · ऑडिट लॉग',
      languageCardTitle: 'ऐप की भाषा',
      languageCardDesc: 'पूरी ऐप को तुरंत English या हिंदी / Hinglish में बदलें।',
      demoCardTitle: 'डेमो मोड (अलग और सुरक्षित)',
      demoCardDesc: 'is_demo: true टैग के साथ किराना दुकान का सैंपल डेटा लोड करके सुरक्षित टेस्ट करें।',
      demoSafetyNote: 'डेमो डेटा पूरी तरह अलग रहता है — हटाने पर आपकी असली दुकान का डेटा सुरक्षित रहेगा।',
      loadSampleBtn: 'सैंपल दुकान डेटा लोड करें',
      loadingSampleBtn: 'सैंपल डेटा लोड हो रहा है…',
      clearDemoBtn: 'डेमो डेटा हटाएं',
      clearingDemoBtn: 'डेमो डेटा हट रहा है…',
      demoRecordsLabel: 'DB में डेमो रिकॉर्ड्स',
      realRecordsLabel: 'असली दुकान रिकॉर्ड्स',
      demoLoadedAlert: '{count} सैंपल किराना रिकॉर्ड्स लोड हो गए (is_demo: true)।',
      demoClearedAlert: '{count} डेमो रिकॉर्ड्स हटा दिए गए। आपका असली डेटा सुरक्षित है।',
      storeCardTitle: 'आपकी दुकान की प्रोफ़ाइल (लोकल-फर्स्ट)',
      storeCardDesc: 'सीधे IndexedDB में सेव होता है और क्लाउड सिंक के लिए sync_queue में जुड़ता है।',
      shopName: 'दुकान / बिज़नेस का नाम',
      ownerName: 'मालिक का नाम',
      mobileLabel: 'मोबाइल नंबर (+91)',
      gstinLabel: 'GSTIN (वैकल्पिक)',
      pincodeLabel: '6-अंकों का पिनकोड',
      cityLabel: 'शहर',
      addressLabel: 'दुकान का पता',
      saveStoreBtn: 'दुकान प्रोफ़ाइल सेव करें',
      storeSavedAlert: 'दुकान की जानकारी लोकल सेव हो गई और sync_queue में जुड़ गई।',
      invalidMobile: 'कृपया सही 10-अंकों का भारतीय मोबाइल नंबर डालें।',
      invalidPincode: 'कृपया सही 6-अंकों का पिनकोड डालें।',
      requiredField: 'दुकान का नाम और मालिक का नाम ज़रूरी है।',
      storageCardTitle: 'लोकल-फर्स्ट Dexie डेटाबेस',
      storageCardDesc: 'इस डिवाइस के सभी 14 IndexedDB टेबल्स में लाइव रिकॉर्ड संख्या।',
      tableNameCol: 'टेबल',
      totalRowsCol: 'कुल रिकॉर्ड',
      demoRowsCol: 'डेमो टैग्ड',
      pwaCardTitle: 'इंस्टॉल करने योग्य ऑफ़लाइन PWA',
      pwaCardDesc: 'काउंटर फोन या कंप्यूटर पर StockSmart AI इंस्टॉल करें और बिना इंटरनेट भी चलाएं।',
    },
    modules: {
      pos: {
        title: 'POS बिल',
        subtitle: 'तेज़ काउंटर बिलिंग, UPI/कैश/खाता पेमेंट और GST रसीद।',
        emptyDesc: 'अभी कोई बिल नहीं है। IndexedDB से काउंटर बिल देखने के लिए सैंपल दुकान डेटा लोड करें।',
        metricSales: 'कुल बिक्री',
        metricBills: 'सेव बिल',
        metricAvg: 'औसत बिल',
      },
      scan: {
        title: 'स्कैन',
        subtitle: 'बारकोड आइटम स्कैन और AI सप्लायर बिल OCR क्यू।',
        emptyDesc: 'अभी कोई स्कैन बिल क्यू में नहीं है। pending_ocr_bills देखने के लिए सैंपल डेटा लोड करें।',
        metricPending: 'OCR बिल क्यू में',
        metricItems: 'पहचाने गए आइटम',
        metricValue: 'अनुमानित बिल राशि',
      },
      stock: {
        title: 'स्टॉक',
        subtitle: 'लाइव आइटम मात्रा, MRP, खरीद रेट और लो-स्टॉक अलर्ट।',
        emptyDesc: 'आपकी आइटम लिस्ट अभी खाली है। स्टॉक और मार्जिन देखने के लिए सैंपल डेटा लोड करें।',
        metricSkus: 'कुल आइटम',
        metricLow: 'कम स्टॉक अलर्ट',
        metricValue: 'स्टॉक की कुल कीमत',
      },
      khata: {
        title: 'खाता (उधार)',
        subtitle: 'ग्राहकों का उधार हिसाब, बाकी बैलेंस और वसूली रिकॉर्ड।',
        emptyDesc: 'अभी कोई खाता ग्राहक नहीं है। उधार बैलेंस देखने के लिए सैंपल दुकान डेटा लोड करें।',
        metricReceivable: 'कुल लेना बाकी',
        metricCustomers: 'खाता ग्राहक',
        metricPayments: 'जमा पेमेंट्स',
      },
      profit: {
        title: 'मुनाफा',
        subtitle: 'असली कमाई का हिसाब: कुल बिक्री में से खरीद लागत और खर्चे घटाकर।',
        emptyDesc: 'अभी बिक्री या खर्चे दर्ज नहीं हैं। लाइव मुनाफा देखने के लिए सैंपल डेटा लोड करें।',
        metricNetProfit: 'शुद्ध मुनाफा',
        metricRevenue: 'कुल बिक्री',
        metricExpenses: 'दुकान के खर्चे',
      },
      batches: {
        title: 'बैच और एक्सपायरी',
        subtitle: 'बैच नंबर, निर्माण तारीख और जल्द एक्सपायर होने वाले माल के अलर्ट।',
        emptyDesc: 'अभी कोई बैच दर्ज नहीं है। एक्सपायरी अलर्ट देखने के लिए सैंपल डेटा लोड करें।',
        metricBatches: 'सक्रिय बैच',
        metricExpiring: '30 दिन में एक्सपायर',
        metricUnits: 'कुल यूनिट्स',
      },
      purchases: {
        title: 'खरीद (Purchase)',
        subtitle: 'होलसेल खरीद बिल, इनपुट GST क्रेडिट और पेमेंट स्टेटस।',
        emptyDesc: 'अभी कोई खरीद बिल सेव नहीं है। होलसेल बिल देखने के लिए सैंपल डेटा लोड करें।',
        metricBills: 'खरीद बिल',
        metricTotal: 'कुल खरीद',
        metricGst: 'इनपुट GST',
      },
      suppliers: {
        title: 'सप्लायर्स',
        subtitle: 'होलसेल व्यापारी लिस्ट, GSTIN और देना बाकी बैलेंस।',
        emptyDesc: 'अभी कोई सप्लायर नहीं जुड़ा है। होलसेल बैलेंस देखने के लिए सैंपल डेटा लोड करें।',
        metricSuppliers: 'सक्रिय सप्लायर्स',
        metricPayable: 'कुल देना बाकी',
        metricPayments: 'किए गए पेमेंट',
      },
      expenses: {
        title: 'खर्चे',
        subtitle: 'बिजली बिल, किराया, पैकिंग और रोज़ के दुकान खर्चे।',
        emptyDesc: 'अभी कोई खर्चा दर्ज नहीं है। दुकान के खर्चे देखने के लिए सैंपल डेटा लोड करें।',
        metricCount: 'खर्चा एंट्री',
        metricTotal: 'कुल खर्चा',
        metricMode: 'मुख्य माध्यम',
      },
      gst: {
        title: 'GST रिपोर्ट्स',
        subtitle: 'बिक्री का Output GST बनाम खरीद का Input GST हिसाब।',
        emptyDesc: 'अभी कोई GST एंट्री नहीं है। GST समरी देखने के लिए सैंपल दुकान डेटा लोड करें।',
        metricOutputGst: 'Output GST (बिक्री)',
        metricInputGst: 'Input GST (खरीद)',
        metricNetGst: 'नेट GST स्थिति',
      },
      team: {
        title: 'टीम (RBAC)',
        subtitle: 'दुकान मालिक, मैनेजर और कैशियर के लिए रोल-बेस्ड अधिकार।',
        emptyDesc: 'आगामी स्टेज में मल्टी-स्टाफ लॉगिन के लिए रोल सेटअप तैयार है।',
        ownerRole: 'मालिक (Owner) — पूरा कंट्रोल (मुनाफा, सेटिंग्स, ऑडिट, डिलीट)',
        managerRole: 'मैनेजर (Manager) — स्टॉक, खरीद, सप्लायर्स, बैच, रिपोर्ट्स',
        cashierRole: 'कैशियर (Cashier) — POS बिलिंग, स्कैन और ग्राहक खाता वसूली',
      },
      audit: {
        title: 'ऑडिट लॉग',
        subtitle: 'बिल, स्टॉक बदलाव और सेटिंग्स का सुरक्षित लोकल इतिहास।',
        emptyDesc: 'अभी कोई ऑडिट लॉग नहीं है। प्रोफ़ाइल सेव करें या सैंपल डेटा लोड करके लॉग देखें।',
        metricLogs: 'कुल इवेंट्स',
        metricActors: 'सक्रिय स्टाफ',
        metricLatest: 'आखिरी गतिविधि',
      },
    },
  },
};

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function interpolate(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value)),
    template,
  );
}
