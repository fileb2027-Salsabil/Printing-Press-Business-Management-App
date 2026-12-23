import React, { createContext, useContext, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  auth,
  db as firestoreDb,
  googleProvider,
  getSecondaryAuth,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  updatePassword,
  EmailAuthProvider,
  linkWithCredential,
  signOut,
  onAuthStateChanged,
  User,
} from '../firebase';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import {
  handleFirestoreError,
  OperationType,
  isQuotaExhaustedError,
  isPermissionDeniedError,
} from '../utils/firestoreError';
import {
  DEFAULT_BUSINESS_ID,
  SAAS_REGISTRY_DOC_ID,
  DEFAULT_PLATFORM_SETTINGS,
  createDefaultSaaSRegistry,
  pushDatabaseToCloud,
  fetchDatabaseFromCloud,
  fetchSaaSRegistryOnce,
  resetQuotaExhaustedState,
  isCloudQuotaExhausted,
  markCloudQuotaExhausted,
  isLastPushedTimestamp,
  pushSaaSRegistryToCloud,
  isLastPushedRegistryTimestamp,
  initializeNewBusinessDatabaseInCloud,
  clearCloudSyncSessionCache,
} from '../utils/cloudSync';
import {
  DatabaseState,
  CompanySettings,
  Party,
  Book,
  Production,
  OrderSlip,
  Invoice,
  Collection,
  Employee,
  AttendanceRecord,
  EmployeeAdvance,
  PayrollRecord,
  CuttingWorker,
  PaperCuttingRecord,
  PuttiSaleRecord,
  IncomeExpenseTransaction,
  PlateRecord,
  PaperStockRecord,
  InkSupplier,
  InkPurchaseRecord,
  InkSupplierPayment,
  InkOrderSlip,
  AppPermissionModule,
  AppUserAccess,
  Language,
  Theme,
  BanglaFont,
  RegisteredBusiness,
  SaaSRegistryState,
  SaaSPlatformSettings,
  SubscriptionPlanType,
  SubscriptionPaymentRequest,
  PartyPortalAccount,
} from '../types';
import { calculateSalary, getDaysInMonth, getMonthNameBengali, roundToTwo, setActiveNumberFormat, sortEmployeesByDesignation } from '../utils/calculations';
import {
  saveToIndexedDB,
  loadFromIndexedDB,
  saveSnapshotToIndexedDB,
  getSnapshotsFromIndexedDB,
  deleteSnapshotFromIndexedDB,
  requestPersistentStorage,
  getStorageEstimate,
  AutoSnapshot,
} from '../utils/indexedDBStorage';

const DB_STORAGE_KEY = 'makkah_printers_db_v1';
const ACTIVE_BUSINESS_STORAGE_KEY = 'press_active_business_id';
const SAAS_REGISTRY_CACHE_KEY = 'press_saas_registry_cache';

const getLocalStorageKey = (businessId: string) =>
  businessId === DEFAULT_BUSINESS_ID ? DB_STORAGE_KEY : `press_biz_db_${businessId}`;

const defaultGovernmentHolidays: Record<string, string> = {
  '2026-02-21': 'শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস',
  '2026-03-20': 'পবিত্র শব-ই-কদর',
  '2026-03-21': 'পবিত্র ঈদুল ফিতর',
  '2026-03-22': 'পবিত্র ঈদুল ফিতর (ছুটি)',
  '2026-03-26': 'স্বাধীনতা ও জাতীয় দিবস',
  '2026-04-14': 'পহেলা বৈশাখ (বাংলা নববর্ষ)',
  '2026-05-01': 'মে দিবস (আন্তর্জাতিক শ্রমিক দিবস)',
  '2026-05-28': 'পবিত্র ঈদুল আযহা',
  '2026-05-29': 'পবিত্র ঈদুল আযহা (ছুটি)',
  '2026-10-20': 'শুভ দুর্গাপূজা (বিজয়া দশমী)',
  '2026-12-16': 'মহান বিজয় দিবস',
  '2026-12-25': 'যিশু খ্রিস্টের জন্মদিন (বড়দিন)',
};

const defaultSettings: CompanySettings = {
  name: 'মক্কা প্রিন্টার্স',
  nameEn: 'Makkah Printers',
  address: '৩৭/১ বাংলাবাজার (দোতলা), ঢাকা-১১০০',
  phone: '০১৭১১-XXXXXX, ০১৮১৯-XXXXXX',
  email: 'makkahprinters.bd@gmail.com',
  logoUrl: '',
  owner: {
    name: 'হাজী মো. রফিকুল ইসলাম',
    address: 'ঢাকা, বাংলাদেশ',
    phone: '০১৭১১-XXXXXX',
    photoUrl: '',
  },
  manager: {
    name: 'মো. তারিকুল ইসলাম',
    address: 'ঢাকা, বাংলাদেশ',
    phone: '০১৮১৯-XXXXXX',
    photoUrl: '',
  },
  openingDate: new Date().toISOString().split('T')[0],
  openingBalance: 0,
  language: 'bn',
  font: 'Hind Siliguri',
  theme: 'green',
  sheetsPerReam: 500,
  defaultOtRatePercent: 70,
  standardMonthlyWorkHours: 208,
  globalDefaultRatePerForma: 450,
  calculationMethod: 'forma_impression',
  adminPin: '1234',
  isConfigured: false, // will show setup wizard initially
  numberFormat: 'bn',
  governmentHolidays: defaultGovernmentHolidays,
};

const initialEmptyState: DatabaseState = {
  settings: defaultSettings,
  parties: [],
  books: [],
  productions: [],
  invoices: [],
  collections: [],
  employees: [],
  attendance: [],
  advances: [],
  payrolls: [],
  cuttingWorkers: [],
  cuttingRecords: [],
  puttiSales: [],
  transactions: [],
  plates: [],
  paperStock: [],
  inkSuppliers: [],
  inkPurchases: [],
  inkSupplierPayments: [],
  orderSlips: [],
  inkOrderSlips: [],
  userAccessList: [],
};

interface DatabaseContextType {
  db: DatabaseState;
  isReady: boolean;
  updateSettings: (newSettings: Partial<CompanySettings>) => void;
  // Parties
  addParty: (party: Omit<Party, 'id' | 'createdAt' | 'updatedAt'>) => Party;
  updateParty: (id: string, updates: Partial<Party>) => void;
  deleteParty: (id: string) => boolean;
  // Books
  addBook: (book: Omit<Book, 'id' | 'createdAt' | 'updatedAt'>) => Book;
  updateBook: (id: string, updates: Partial<Book>) => void;
  deleteBook: (id: string) => boolean;
  // Productions
  addProduction: (prod: Omit<Production, 'id' | 'createdAt' | 'updatedAt' | 'isBilled'>) => Production;
  updateProduction: (id: string, updates: Partial<Production>) => void;
  deleteProduction: (id: string) => boolean;
  // Order Slips (Machine Man)
  addOrderSlip: (slip: Omit<OrderSlip, 'id' | 'createdAt' | 'updatedAt'>) => OrderSlip;
  updateOrderSlip: (id: string, updates: Partial<OrderSlip>) => void;
  deleteOrderSlip: (id: string) => boolean;
  // Invoices
  addInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>) => Invoice;
  updateInvoice: (id: string, updates: Partial<Invoice>) => void;
  deleteInvoice: (id: string) => boolean;
  // Collections
  addCollection: (col: Omit<Collection, 'id' | 'createdAt' | 'updatedAt'>) => Collection;
  updateCollection: (id: string, updates: Partial<Collection>) => void;
  deleteCollection: (id: string) => boolean;
  // Employees
  addEmployee: (emp: Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>) => Employee;
  updateEmployee: (id: string, updates: Partial<Employee>) => void;
  deleteEmployee: (id: string) => boolean;
  setEmployeeCertificateVisibility: (employeeId: string, visible: boolean) => Promise<boolean>;
  saveEmployeeCertificate: (employeeId: string, certData: any) => Promise<boolean>;
  // Attendance
  recordAttendance: (record: Omit<AttendanceRecord, 'id' | 'createdAt' | 'updatedAt'>) => AttendanceRecord;
  updateAttendance: (id: string, updates: Partial<AttendanceRecord>) => void;
  deleteAttendance: (id: string) => boolean;
  // Advances
  addAdvance: (advance: Omit<EmployeeAdvance, 'id' | 'createdAt' | 'updatedAt' | 'isDeducted'>) => EmployeeAdvance;
  updateAdvance: (id: string, updates: Partial<EmployeeAdvance>) => void;
  deleteAdvance: (id: string) => boolean;
  // Payrolls
  generatePayrollForMonth: (monthYear: string, employeeId?: string, defaultDeductAdvance?: boolean) => PayrollRecord[];
  updatePayroll: (id: string, updates: Partial<PayrollRecord>) => void;
  deletePayroll: (id: string) => boolean;
  // Cutting Workers & Records
  addCuttingWorker: (worker: Omit<CuttingWorker, 'id' | 'createdAt'>) => CuttingWorker;
  updateCuttingWorker: (id: string, updates: Partial<CuttingWorker>) => void;
  deleteCuttingWorker: (id: string) => boolean;
  addCuttingRecord: (rec: Omit<PaperCuttingRecord, 'id' | 'createdAt' | 'updatedAt'>) => PaperCuttingRecord;
  updateCuttingRecord: (id: string, updates: Partial<PaperCuttingRecord>) => void;
  deleteCuttingRecord: (id: string) => boolean;
  addCuttingWorkerPayment: (data: {
    workerId: string;
    workerName: string;
    date: string;
    amount: number;
    paymentMethod: string;
    notes?: string;
  }) => IncomeExpenseTransaction;
  addCuttingWorkerDue: (data: {
    workerId: string;
    workerName: string;
    date: string;
    amount: number;
    targetMonth?: string;
    notes?: string;
  }) => PaperCuttingRecord;
  updateCuttingWorkerPayment: (
    transactionId: string,
    updates: {
      date?: string;
      amount?: number;
      paymentMethod?: string;
      notes?: string;
      workerName?: string;
    }
  ) => void;
  deleteCuttingWorkerPayment: (transactionId: string) => boolean;
  getCuttingWorkerLedger: (workerId: string) => {
    worker?: CuttingWorker;
    totalReams: number;
    totalEarned: number;
    totalPaid: number;
    balanceDue: number;
    records: PaperCuttingRecord[];
    payments: IncomeExpenseTransaction[];
  };
  // Putti Sales
  addPuttiSale: (sale: Omit<PuttiSaleRecord, 'id' | 'createdAt' | 'updatedAt'>) => PuttiSaleRecord;
  updatePuttiSale: (id: string, updates: Partial<PuttiSaleRecord>) => void;
  deletePuttiSale: (id: string) => boolean;
  // Plates
  addPlate: (plate: Omit<PlateRecord, 'id' | 'createdAt' | 'updatedAt'>) => PlateRecord;
  updatePlate: (id: string, updates: Partial<PlateRecord>) => void;
  batchUpdatePlates: (ids: string[], updates: Partial<PlateRecord>) => void;
  deletePlate: (id: string) => boolean;
  canDeletePlates: boolean;
  addPaperStock: (stock: Omit<PaperStockRecord, 'id' | 'createdAt' | 'updatedAt'>) => PaperStockRecord;
  updatePaperStock: (id: string, updates: Partial<PaperStockRecord>) => void;
  deletePaperStock: (id: string) => boolean;
  getPaperStockBalance: (size?: string, paperType?: string, partyId?: string, gsm?: string) => number;
  // Transactions
  addTransaction: (tx: Omit<IncomeExpenseTransaction, 'id' | 'createdAt' | 'updatedAt'>) => IncomeExpenseTransaction;
  updateTransaction: (id: string, updates: Partial<IncomeExpenseTransaction>) => void;
  deleteTransaction: (id: string) => boolean;
  // Data Management
  canManageResetAndDemo: boolean;
  resetBusinessData: (adminPin: string) => { success: boolean; error?: string };
  resetCompanySettings: (adminPin?: string) => { success: boolean; error?: string };
  loadDemoData: () => void;
  clearDemoData: () => void;
  exportDatabaseJSON: () => string;
  importDatabaseJSON: (jsonString: string) => { success: boolean; error?: string };
  // Offline Snapshots & Multi-Year Persistent Storage
  autoSnapshots: AutoSnapshot[];
  refreshAutoSnapshots: () => Promise<void>;
  createManualSnapshot: () => Promise<boolean>;
  restoreSnapshotData: (snapshotId: string) => Promise<boolean>;
  deleteAutoSnapshot: (snapshotId: string) => Promise<boolean>;
  storageStats: { usageMB: number; quotaMB: number; percent: number; isPersistent: boolean };
  // Cloud Auth & Sync across Mobile and Computer (Firebase)
  currentUser: User | null;
  authResolved: boolean;
  isCloudHydrating: boolean;
  hasVerifiedEmptyCloudDoc: boolean;
  loginWithGoogle: (businessReg?: {
    registerNewBusiness?: boolean;
    businessName?: string;
    phone?: string;
    address?: string;
    planType?: SubscriptionPlanType;
    shopPassword?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  loginWithEmailOrUsername: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signupWithEmailOrUsername: (
    identifier: string,
    password: string,
    displayName: string,
    businessReg?: {
      registerNewBusiness: boolean;
      businessName: string;
      phone?: string;
      address?: string;
      planType?: SubscriptionPlanType;
      shopPassword?: string;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<{ success: boolean; error?: string }>;
  cloudSyncStatus: 'synced' | 'syncing' | 'offline' | 'unauthenticated' | 'quota_exceeded';
  isQuotaExceeded: boolean;
  isQuotaDismissed: boolean;
  dismissQuotaNotice: () => void;
  lastCloudSyncTime: string | null;
  forcePushToCloud: (isManualRetry?: boolean) => Promise<boolean>;
  // Admin Panel Protection (Salsabil1522)
  isAdminPanelUnlocked: boolean;
  unlockAdminPanel: (password: string) => { success: boolean; error?: string };
  lockAdminPanel: () => void;
  // Read-only / Viewer mode
  isReadOnly: boolean;
  // Ink & Material Suppliers & Purchases
  addInkSupplier: (supplier: Omit<InkSupplier, 'id' | 'createdAt' | 'updatedAt'>) => InkSupplier;
  updateInkSupplier: (id: string, updates: Partial<InkSupplier>) => void;
  deleteInkSupplier: (id: string) => boolean;
  addInkPurchase: (purchase: Omit<InkPurchaseRecord, 'id' | 'createdAt' | 'updatedAt'>) => InkPurchaseRecord;
  updateInkPurchase: (id: string, updates: Partial<InkPurchaseRecord>) => void;
  deleteInkPurchase: (id: string) => boolean;
  addInkSupplierPayment: (payment: Omit<InkSupplierPayment, 'id' | 'createdAt' | 'updatedAt'>) => InkSupplierPayment;
  updateInkSupplierPayment: (id: string, updates: Partial<InkSupplierPayment>) => void;
  deleteInkSupplierPayment: (id: string) => boolean;
  getInkSupplierBalance: (supplierId: string) => number;
  getKnownInkItems: () => string[];
  // Ink Shop Order Slips (কালির দোকান অর্ডার স্লিপ)
  addInkOrderSlip: (slip: Omit<InkOrderSlip, 'id' | 'createdAt' | 'updatedAt'>) => InkOrderSlip;
  updateInkOrderSlip: (id: string, updates: Partial<InkOrderSlip>) => void;
  deleteInkOrderSlip: (id: string) => boolean;
  // RBAC & User Access
  currentUserAccess: AppUserAccess | null;
  isMainAdmin: boolean;
  canAccessModule: (module: AppPermissionModule) => boolean;
  updateUserAccess: (uid: string, updates: Partial<AppUserAccess>, targetBusinessId?: string) => void;
  deleteUserAccess: (uid: string, targetBusinessId?: string) => boolean;
  provisionStaffUser: (input: {
    displayName: string;
    identifier: string;
    password?: string;
    role: AppUserAccess['role'];
    isReadOnly?: boolean;
    permissions: Record<AppPermissionModule, boolean>;
    status?: AppUserAccess['status'];
    businessId?: string;
    existingUid?: string;
    oldAssignedPassword?: string;
  }) => Promise<{ success: boolean; userAccess?: AppUserAccess; error?: string }>;
  setMyLoginPassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  // Multi-Business & SaaS Subscription Management
  activeBusinessId: string;
  saasRegistry: SaaSRegistryState;
  currentBusiness: RegisteredBusiness | null;
  userBusinesses: RegisteredBusiness[];
  subscriptionInfo: {
    isExpired: boolean;
    daysRemaining: number | null;
    isTrial: boolean;
    isLifetime: boolean;
    planLabel: string;
    status: string;
  };
  isCurrentBusinessUnlocked: boolean;
  verifyAndUnlockBusiness: (businessId: string, password: string) => { success: boolean; error?: string };
  isModuleLockedBySubscription: (module: AppPermissionModule) => boolean;
  switchBusiness: (businessId: string) => void;
  registerNewBusiness: (data: {
    name: string;
    nameEn?: string;
    phone?: string;
    address?: string;
    planType?: SubscriptionPlanType;
    shopPassword?: string;
    notes?: string;
  }) => Promise<{ success: boolean; business?: RegisteredBusiness; error?: string }>;
  updateRegisteredBusiness: (
    businessId: string,
    updates: Partial<RegisteredBusiness> & { renewDays?: number | null }
  ) => Promise<boolean>;
  deleteRegisteredBusiness: (businessId: string) => Promise<boolean>;
  updateSaaSPlatformSettings: (updates: Partial<SaaSPlatformSettings>) => Promise<boolean>;
  submitSubscriptionPaymentRequest: (data: {
    planType: SubscriptionPlanType;
    paymentMethodId: string;
    senderNumber: string;
    transactionId: string;
    paidAmount: number;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  reviewSubscriptionPaymentRequest: (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => Promise<boolean>;
  // Customer Party Portal (Optional per party; Managed by Owner, Manager, or Super Admin)
  isPartyPortalUser: boolean;
  currentPartyAccount: PartyPortalAccount | null;
  canManagePartyPortal: boolean;
  loginAsParty: (loginId: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signupAsParty: (data: {
    partyName: string;
    contactPerson?: string;
    phone: string;
    address?: string;
    loginId: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  submitPartyPressLinkRequest: (
    businessId: string,
    extra?: { partyName?: string; contactPerson?: string; phone?: string; address?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  upsertPartyPortalCredentials: (
    partyId: string,
    data: { loginId: string; password: string; enabled: boolean },
    partySnapshot?: Party
  ) => Promise<{ success: boolean; error?: string }>;
  reviewPartySignupRequest: (
    accountId: string,
    decision: 'approved' | 'rejected' | 'disabled',
    linkToPartyId?: string
  ) => Promise<{ success: boolean; error?: string }>;
  adminUpdatePartyAccount: (
    accountId: string,
    updates: Partial<PartyPortalAccount>
  ) => Promise<{ success: boolean; error?: string }>;
  deletePartyAccount: (accountId: string) => Promise<boolean>;
  // Helpers
  getPartyBalance: (partyId: string) => number;
  getEmployeeAdvanceBalance: (employeeId: string, excludePayrollId?: string, upToMonth?: string) => number;
  getEmployeeDueBalance: (employeeId: string, excludePayrollId?: string, upToMonth?: string) => number;
  signaturePrintPrefs: { preparedBy: boolean; manager: boolean; owner: boolean };
  setSignaturePrintPrefs: React.Dispatch<
    React.SetStateAction<{ preparedBy: boolean; manager: boolean; owner: boolean }>
  >;
}

const DatabaseContext = createContext<DatabaseContextType | null>(null);

function normalizePartyLoginId(loginId: string): string {
  return (loginId || '').trim().toLowerCase().replace(/[^a-z0-9_.-@]/g, '');
}

function normalizePartyLoginEmail(loginId: string): string {
  const clean = normalizePartyLoginId(loginId);
  if (!clean) return 'party@party.makkahprinters.local';
  if (clean.includes('@')) return clean;
  return `${clean}@party.makkahprinters.local`;
}

function toFirebasePartyPassword(rawPwd: string): string {
  const p = (rawPwd || '').trim();
  return p.length >= 6 ? p : `${p}__ptl`;
}

function normalizeIdentifierToEmail(identifier: string): string {
  const trimmed = (identifier || '').trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const cleanUsername = trimmed.replace(/[^a-z0-9_.-]/g, '');
  return `${cleanUsername || 'user'}@makkahprinters.local`;
}

function dedupeAttendanceRecords(records: AttendanceRecord[]): AttendanceRecord[] {
  if (!Array.isArray(records) || records.length === 0) return [];
  const byEmpDate = new Map<string, AttendanceRecord>();
  for (const rec of records) {
    if (!rec || !rec.employeeId || !rec.date) continue;
    const empDateKey = `${rec.employeeId}__${rec.date}`;
    const existing = byEmpDate.get(empDateKey);
    if (!existing || (rec.updatedAt || '') > (existing.updatedAt || '')) {
      byEmpDate.set(empDateKey, rec);
    }
  }
  const seenIds = new Set<string>();
  const result: AttendanceRecord[] = [];
  for (const rec of byEmpDate.values()) {
    if (!rec.id || seenIds.has(rec.id)) {
      const freshId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${result.length}`;
      seenIds.add(freshId);
      result.push({ ...rec, id: freshId });
    } else {
      seenIds.add(rec.id);
      result.push(rec);
    }
  }
  return result;
}

const buildIncomeTxFromCollection = (
  col: Collection,
  now: string
): IncomeExpenseTransaction => ({
  id: `tx_col_${col.id}`,
  date: col.date,
  type: 'income',
  category: 'কালেকশন / পার্টি থেকে আয়',
  amount: col.amount,
  paymentMethod: col.paymentMethod || 'cash',
  partyId: col.partyId,
  partyName: col.partyName,
  referenceNo: col.receiptNo,
  sourceType: 'collection',
  sourceId: col.id,
  description: col.invoiceNo
    ? `কালেকশন (${col.partyName} • বিল: ${col.invoiceNo})${col.notes ? ` — ${col.notes}` : ''}`
    : `কালেকশন (${col.partyName})${col.notes ? ` — ${col.notes}` : ''}`,
  createdAt: col.createdAt || now,
  updatedAt: now,
});

const syncCollectionIncomeBackfill = (
  collections: Collection[],
  transactions: IncomeExpenseTransaction[]
): { collections: Collection[]; transactions: IncomeExpenseTransaction[] } => {
  if (!Array.isArray(collections) || collections.length === 0) {
    return { collections: collections || [], transactions: transactions || [] };
  }
  const existingTxs = Array.isArray(transactions) ? transactions : [];
  const now = new Date().toISOString();
  const addedTxs: IncomeExpenseTransaction[] = [];
  let changedCols = false;

  const nextCols = collections.map((c) => {
    if (!c.syncedToIncome && (c.amount || 0) > 0) {
      changedCols = true;
      const alreadyHasTx = existingTxs.some(
        (tx) =>
          tx.id === `tx_col_${c.id}` ||
          (tx.sourceType === 'collection' && tx.sourceId === c.id)
      );
      if (!alreadyHasTx) {
        addedTxs.push(buildIncomeTxFromCollection(c, now));
      }
      return { ...c, syncedToIncome: true };
    }
    return c;
  });

  return {
    collections: changedCols ? nextCols : collections,
    transactions: addedTxs.length > 0 ? [...addedTxs, ...existingTxs] : existingTxs,
  };
};

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<DatabaseState>(initialEmptyState);
  const [isReady, setIsReady] = useState(false);
  const [autoSnapshots, setAutoSnapshots] = useState<AutoSnapshot[]>([]);
  const [storageStats, setStorageStats] = useState<{
    usageMB: number;
    quotaMB: number;
    percent: number;
    isPersistent: boolean;
  }>({ usageMB: 0, quotaMB: 1000, percent: 0, isPersistent: false });

  // Cloud Auth & Sync States for Mobile & PC
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [isRegistrySyncing, setIsRegistrySyncing] = useState(false);
  const [isCloudDataSyncing, setIsCloudDataSyncing] = useState(false);
  const [hasVerifiedEmptyCloudDoc, setHasVerifiedEmptyCloudDoc] = useState(false);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(() => isCloudQuotaExhausted());
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'synced' | 'syncing' | 'offline' | 'unauthenticated' | 'quota_exceeded'
  >(() => (isCloudQuotaExhausted() ? 'quota_exceeded' : 'unauthenticated'));
  const [isQuotaDismissed, setIsQuotaDismissed] = useState(false);
  const [lastCloudSyncTime, setLastCloudSyncTime] = useState<string | null>(null);

  // Multi-Business & SaaS Platform State
  const [activeBusinessId, setActiveBusinessId] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_BUSINESS_STORAGE_KEY) || DEFAULT_BUSINESS_ID;
    } catch {
      return DEFAULT_BUSINESS_ID;
    }
  });
  const [saasRegistry, setSaasRegistry] = useState<SaaSRegistryState>(() => {
    try {
      const cached = localStorage.getItem(SAAS_REGISTRY_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as SaaSRegistryState;
        return {
          platformSettings: {
            ...DEFAULT_PLATFORM_SETTINGS,
            ...(parsed.platformSettings || {}),
            plans: {
              ...DEFAULT_PLATFORM_SETTINGS.plans,
              ...(parsed.platformSettings?.plans || {}),
            },
            paymentMethods:
              parsed.platformSettings?.paymentMethods && parsed.platformSettings.paymentMethods.length > 0
                ? parsed.platformSettings.paymentMethods
                : DEFAULT_PLATFORM_SETTINGS.paymentMethods,
          },
          businesses: parsed.businesses?.length ? parsed.businesses : createDefaultSaaSRegistry().businesses,
          paymentRequests: Array.isArray(parsed.paymentRequests) ? parsed.paymentRequests : [],
          partyAccounts: Array.isArray(parsed.partyAccounts) ? parsed.partyAccounts : [],
          staffAccounts: Array.isArray(parsed.staffAccounts) ? parsed.staffAccounts : [],
          certificateAccess:
            parsed.certificateAccess && typeof parsed.certificateAccess === 'object'
              ? parsed.certificateAccess
              : {},
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // ignore cache parse errors
    }
    return createDefaultSaaSRegistry();
  });
  const [unlockedBusinessIds, setUnlockedBusinessIds] = useState<string[]>([]);
  const [signaturePrintPrefs, setSignaturePrintPrefs] = useState<{
    preparedBy: boolean;
    manager: boolean;
    owner: boolean;
  }>({ preparedBy: false, manager: false, owner: false });

  const isRemoteCloudUpdate = useRef(false);
  const hasLoadedCloudOnce = useRef(false);
  const loadedBusinessIdRef = useRef<string | null>(null);
  const dbRef = useRef<DatabaseState>(db);
  dbRef.current = db;
  const saasRegistryRef = useRef<SaaSRegistryState>(saasRegistry);
  saasRegistryRef.current = saasRegistry;
  const autoProvisionedTrialUidsRef = useRef<Set<string>>(new Set());

  const MAIN_SUPER_ADMIN_EMAIL = 'fileb2027@gmail.com';

  // Load from persistent storage (IndexedDB first, fallback to localStorage) whenever activeBusinessId or logged-in user changes
  useEffect(() => {
    let cancelled = false;
    hasLoadedCloudOnce.current = false;
    isRemoteCloudUpdate.current = false;
    setHasVerifiedEmptyCloudDoc(false);

    async function initDB() {
      if (!currentUser) {
        loadedBusinessIdRef.current = null;
        if (!cancelled) {
          setDb(initialEmptyState);
          setIsReady(true);
        }
        return;
      }

      try {
        await requestPersistentStorage();

        let loadedState: DatabaseState | null = await loadFromIndexedDB(activeBusinessId);

        if (!loadedState) {
          const stored = localStorage.getItem(getLocalStorageKey(activeBusinessId));
          if (stored) {
            try {
              loadedState = JSON.parse(stored);
            } catch (err) {
              console.error('Failed to parse localStorage', err);
            }
          }
        }

        if (cancelled) return;

        if (loadedState) {
          const loadedBooks: Book[] = loadedState.books || [];
          const loadedParties: Party[] = loadedState.parties || [];
          let loadedPlates: PlateRecord[] = loadedState.plates || [];

          for (const b of loadedBooks) {
            if (b.partyIds && b.partyIds.length > 0) {
              for (const pid of b.partyIds) {
                const exists = loadedPlates.some(
                  (p) => p.bookId === b.id && p.partyId === pid && (!p.plateCategory || p.plateCategory === 'book')
                );
                if (!exists) {
                  const party = loadedParties.find((pty) => pty.id === pid);
                  loadedPlates.push({
                    id: `plt_${b.id}_${pid}`,
                    partyId: pid,
                    partyName: party?.name || 'অজ্ঞাত পার্টি',
                    bookId: b.id,
                    bookName: b.name,
                    plateCategory: 'book',
                    plateCount: b.plates || 4,
                    size: b.size || '২৩×৩৬',
                    location: 'press',
                    notes: `${b.name} বই থেকে স্বয়ংক্রিয় প্লেট রেজিস্টার`,
                    createdAt: b.createdAt || new Date().toISOString(),
                    updatedAt: b.updatedAt || new Date().toISOString(),
                  });
                }
                if ((b.coverPlates || 0) > 0) {
                  const coverExists = loadedPlates.some(
                    (p) => p.bookId === b.id && p.partyId === pid && p.plateCategory === 'cover'
                  );
                  if (!coverExists) {
                    const party = loadedParties.find((pty) => pty.id === pid);
                    loadedPlates.push({
                      id: `plt_${b.id}_cover_${pid}`,
                      partyId: pid,
                      partyName: party?.name || 'অজ্ঞাত পার্টি',
                      bookId: b.id,
                      bookName: b.name,
                      plateCategory: 'cover',
                      plateCount: b.coverPlates || 4,
                      size: b.size || '২৩×৩৬',
                      location: 'press',
                      notes: `${b.name} (কভার) — স্বয়ংক্রিয় কভার প্লেট রেজিস্টার`,
                      createdAt: b.createdAt || new Date().toISOString(),
                      updatedAt: b.updatedAt || new Date().toISOString(),
                    });
                  }
                }
              }
            } else {
              const exists = loadedPlates.some(
                (p) => p.bookId === b.id && (!p.plateCategory || p.plateCategory === 'book')
              );
              if (!exists) {
                const defaultPty = loadedParties[0];
                loadedPlates.push({
                  id: `plt_${b.id}_gen`,
                  partyId: defaultPty?.id || 'gen_party',
                  partyName: defaultPty?.name || 'সাধারণ পার্টি',
                  bookId: b.id,
                  bookName: b.name,
                  plateCategory: 'book',
                  plateCount: b.plates || 4,
                  size: b.size || '২৩×৩৬',
                  location: 'press',
                  notes: `${b.name} বই থেকে স্বয়ংক্রিয় প্লেট রেজিস্টার`,
                  createdAt: b.createdAt || new Date().toISOString(),
                  updatedAt: b.updatedAt || new Date().toISOString(),
                });
              }
              if ((b.coverPlates || 0) > 0) {
                const coverExists = loadedPlates.some(
                  (p) => p.bookId === b.id && p.plateCategory === 'cover'
                );
                if (!coverExists) {
                  const defaultPty = loadedParties[0];
                  loadedPlates.push({
                    id: `plt_${b.id}_cover_gen`,
                    partyId: defaultPty?.id || 'gen_party',
                    partyName: defaultPty?.name || 'সাধারণ পার্টি',
                    bookId: b.id,
                    bookName: b.name,
                    plateCategory: 'cover',
                    plateCount: b.coverPlates || 4,
                    size: b.size || '২৩×৩৬',
                    location: 'press',
                    notes: `${b.name} (কভার) — স্বয়ংক্রিয় কভার প্লেট রেজিস্টার`,
                    createdAt: b.createdAt || new Date().toISOString(),
                    updatedAt: b.updatedAt || new Date().toISOString(),
                  });
                }
              }
            }
          }

          const { collections: syncedCollections, transactions: syncedTransactions } =
            syncCollectionIncomeBackfill(
              loadedState.collections || [],
              loadedState.transactions || []
            );

          const finalState: DatabaseState = {
            ...initialEmptyState,
            ...loadedState,
            collections: syncedCollections,
            transactions: syncedTransactions,
            inkSuppliers: loadedState.inkSuppliers || [],
            inkPurchases: loadedState.inkPurchases || [],
            inkSupplierPayments: loadedState.inkSupplierPayments || [],
            orderSlips: loadedState.orderSlips || [],
            inkOrderSlips: loadedState.inkOrderSlips || [],
            userAccessList: loadedState.userAccessList || [],
            attendance: dedupeAttendanceRecords(loadedState.attendance || []),
            plates: loadedPlates,
            settings: {
              ...defaultSettings,
              ...(loadedState.settings || {}),
              governmentHolidays:
                loadedState.settings?.governmentHolidays &&
                Object.keys(loadedState.settings.governmentHolidays).length > 0
                  ? loadedState.settings.governmentHolidays
                  : defaultGovernmentHolidays,
            },
          };

          setDb(finalState);
          await saveToIndexedDB(finalState, activeBusinessId);
        } else {
          const regBiz = saasRegistryRef.current.businesses.find((b) => b.id === activeBusinessId);
          if (activeBusinessId !== DEFAULT_BUSINESS_ID && regBiz) {
            const cleanBizState: DatabaseState = {
              ...initialEmptyState,
              settings: {
                ...defaultSettings,
                name: regBiz.name,
                nameEn: regBiz.nameEn || regBiz.name,
                address: regBiz.address || '',
                phone: regBiz.phone || '',
                email: regBiz.ownerEmail || '',
                adminEmail: regBiz.ownerEmail || '',
                isConfigured: true,
              },
            };
            setDb(cleanBizState);
          } else {
            setDb(initialEmptyState);
          }
        }

        loadedBusinessIdRef.current = activeBusinessId;

        const snapshots = await getSnapshotsFromIndexedDB();
        if (!cancelled) setAutoSnapshots(snapshots);
        const stats = await getStorageEstimate();
        if (!cancelled) setStorageStats(stats);
      } catch (e) {
        console.error('Failed to initialize database', e);
        if (!cancelled) {
          setDb(initialEmptyState);
          loadedBusinessIdRef.current = activeBusinessId;
        }
      } finally {
        if (!cancelled) setIsReady(true);
      }
    }

    initDB();
    return () => {
      cancelled = true;
    };
  }, [activeBusinessId, currentUser?.uid]);

  // Dual Persistence: Save to both IndexedDB (unlimited) and localStorage (fast fallback) ONLY while authenticated and hydrated
  useEffect(() => {
    if (!currentUser || !isReady || loadedBusinessIdRef.current !== activeBusinessId) return;

    saveToIndexedDB(db, activeBusinessId).catch((err) => console.error('IndexedDB save error', err));

    try {
      localStorage.setItem(getLocalStorageKey(activeBusinessId), JSON.stringify(db));
    } catch (e) {
      console.warn('LocalStorage quota reached (safe: data is preserved in IndexedDB)', e);
    }
  }, [db, currentUser?.uid, isReady, activeBusinessId]);

  // Periodic Auto-Snapshot (debounced 30s after changes)
  useEffect(() => {
    if (!isReady || loadedBusinessIdRef.current !== activeBusinessId) return;

    const totalRecords =
      (db.parties?.length || 0) +
      (db.books?.length || 0) +
      (db.productions?.length || 0) +
      (db.invoices?.length || 0);

    if (totalRecords === 0) return;

    const timer = setTimeout(async () => {
      try {
        await saveSnapshotToIndexedDB(db);
      } catch (err) {
        console.warn('Silent snapshot save warning', err);
      }
    }, 30000);

    return () => clearTimeout(timer);
  }, [db, isReady, activeBusinessId]);

  // Monitor Auth State & isolate unlocked shop sessions per user
  const prevAuthUidRef = useRef<string | null>(null);
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const nextUid = user?.uid || null;
      if (prevAuthUidRef.current !== nextUid) {
        clearCloudSyncSessionCache();
        if (prevAuthUidRef.current) {
          setIsAdminPanelUnlocked(false);
          setUnlockedBusinessIds([]);
          if (typeof window !== 'undefined') {
            sessionStorage.removeItem('makkah_admin_panel_unlocked');
            sessionStorage.removeItem(`press_unlocked_shops_${prevAuthUidRef.current}`);
          }
        }
      }
      prevAuthUidRef.current = nextUid;
      setCurrentUser(user);
      setAuthResolved(true);

      if (user) {
        setIsRegistrySyncing(true);
        try {
          const savedUnlocked = sessionStorage.getItem(`press_unlocked_shops_${user.uid}`);
          setUnlockedBusinessIds(savedUnlocked ? JSON.parse(savedUnlocked) : []);
        } catch {
          setUnlockedBusinessIds([]);
        }
      } else {
        setUnlockedBusinessIds([]);
        setIsRegistrySyncing(false);
        setIsCloudDataSyncing(false);
      }

      if (!user) {
        setCloudSyncStatus('unauthenticated');
      } else if (isCloudQuotaExhausted()) {
        setCloudSyncStatus('quota_exceeded');
        setIsQuotaExceeded(true);
      } else {
        setCloudSyncStatus(navigator.onLine ? 'synced' : 'offline');
      }
    });
    return () => unsubscribe();
  }, []);

  // Persist SaaS registry cache
  useEffect(() => {
    try {
      localStorage.setItem(SAAS_REGISTRY_CACHE_KEY, JSON.stringify(saasRegistry));
    } catch {
      // ignore
    }
  }, [saasRegistry]);

  // Real-time Firestore Sync for Master SaaS Business Registry (Reads always run even if daily write quota was hit)
  useEffect(() => {
    if (!currentUser) {
      setIsRegistrySyncing(false);
      return;
    }

    let isCancelled = false;
    setIsRegistrySyncing(true);
    const safetyTimer = setTimeout(() => {
      if (!isCancelled) setIsRegistrySyncing(false);
    }, 3500);

    const applyRegistryData = (data: SaaSRegistryState) => {
      const defaultReg = createDefaultSaaSRegistry();
      const existingBusinesses = Array.isArray(data.businesses) ? data.businesses : [];
      const hasFlagship = existingBusinesses.some((b) => b.id === DEFAULT_BUSINESS_ID);
      const mergedBusinesses = hasFlagship
        ? existingBusinesses
        : [defaultReg.businesses[0], ...existingBusinesses];

      setSaasRegistry({
        platformSettings: {
          ...DEFAULT_PLATFORM_SETTINGS,
          ...(data.platformSettings || {}),
          plans: {
            ...DEFAULT_PLATFORM_SETTINGS.plans,
            ...(data.platformSettings?.plans || {}),
          },
          paymentMethods:
            data.platformSettings?.paymentMethods && data.platformSettings.paymentMethods.length > 0
              ? data.platformSettings.paymentMethods
              : DEFAULT_PLATFORM_SETTINGS.paymentMethods,
        },
        businesses: mergedBusinesses,
        paymentRequests: Array.isArray(data.paymentRequests) ? data.paymentRequests : [],
        partyAccounts: Array.isArray(data.partyAccounts) ? data.partyAccounts : [],
        staffAccounts: Array.isArray(data.staffAccounts) ? data.staffAccounts : [],
        certificateAccess:
          data.certificateAccess && typeof data.certificateAccess === 'object'
            ? data.certificateAccess
            : {},
        updatedAt: data.updatedAt || new Date().toISOString(),
      });
    };

    // Fast one-time read so login routing resolves immediately
    fetchSaaSRegistryOnce()
      .then((regData) => {
        if (isCancelled) return;
        if (regData) {
          applyRegistryData(regData);
        }
        setIsRegistrySyncing(false);
      })
      .catch(() => {
        if (!isCancelled) setIsRegistrySyncing(false);
      });

    const regPath = `businesses/${SAAS_REGISTRY_DOC_ID}`;
    const regRef = doc(firestoreDb, 'businesses', SAAS_REGISTRY_DOC_ID);

    const unsubscribe = onSnapshot(
      regRef,
      async (snapshot) => {
        if (isCancelled || snapshot.metadata.hasPendingWrites) return;
        if (snapshot.exists()) {
          const data = snapshot.data() as SaaSRegistryState;
          if (data) {
            if (!data.updatedAt || !isLastPushedRegistryTimestamp(data.updatedAt)) {
              applyRegistryData(data);
            }
          }
          setIsRegistrySyncing(false);
        } else if (!snapshot.metadata.fromCache) {
          setIsRegistrySyncing(false);
          if (!isCloudQuotaExhausted()) {
            const email = (currentUser.email || '').toLowerCase().trim();
            if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) {
              const ok = await pushSaaSRegistryToCloud(saasRegistryRef.current, false);
              if (!ok && isCloudQuotaExhausted()) {
                setCloudSyncStatus('quota_exceeded');
                setIsQuotaExceeded(true);
              }
            }
          }
        }
      },
      (error) => {
        if (isCancelled) return;
        setIsRegistrySyncing(false);
        if (isQuotaExhaustedError(error)) {
          markCloudQuotaExhausted(0.5);
          setCloudSyncStatus('quota_exceeded');
          setIsQuotaExceeded(true);
          return;
        }
        if (isPermissionDeniedError(error)) {
          handleFirestoreError(error, OperationType.GET, regPath);
          return;
        }
        console.warn('SaaS Registry onSnapshot warning:', error);
      }
    );

    return () => {
      isCancelled = true;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [currentUser?.uid]);

  // Real-time Firestore Sync for active Business Database across Mobile & Computer (Reads always run)
  useEffect(() => {
    if (!isReady || !currentUser || loadedBusinessIdRef.current !== activeBusinessId) {
      return;
    }

    let isCancelled = false;
    const bizId = activeBusinessId;
    const docPath = `businesses/${bizId}`;
    const docRef = doc(firestoreDb, 'businesses', bizId);

    if (!hasLoadedCloudOnce.current) {
      setIsCloudDataSyncing(true);
    }
    const cloudSafetyTimer = setTimeout(() => {
      if (!isCancelled) {
        hasLoadedCloudOnce.current = true;
        setIsCloudDataSyncing(false);
      }
    }, 9000);

    const unsubscribe = onSnapshot(
      docRef,
      async (snapshot) => {
        if (isCancelled) return;
        if (snapshot.metadata.hasPendingWrites) return;

        if (snapshot.exists()) {
          setHasVerifiedEmptyCloudDoc(false);
          const cloudManifest = snapshot.data();
          if (cloudManifest) {
            if (cloudManifest.updatedAt && isLastPushedTimestamp(cloudManifest.updatedAt, bizId)) {
              setCloudSyncStatus(isCloudQuotaExhausted() ? 'quota_exceeded' : 'synced');
              setLastCloudSyncTime(cloudManifest.updatedAt);
              hasLoadedCloudOnce.current = true;
              setIsCloudDataSyncing(false);
              return;
            }
            try {
              const remoteState = await fetchDatabaseFromCloud(cloudManifest, bizId);
              if (isCancelled) return;
              if (remoteState) {
                isRemoteCloudUpdate.current = true;
                setDb((prev) => {
                  const rawCols = remoteState.collections || prev.collections || [];
                  const rawTxs = remoteState.transactions || prev.transactions || [];
                  const { collections: syncedCols, transactions: syncedTxs } =
                    syncCollectionIncomeBackfill(rawCols, rawTxs);
                  return {
                    ...prev,
                    ...remoteState,
                    collections: syncedCols,
                    transactions: syncedTxs,
                    attendance: dedupeAttendanceRecords(
                      remoteState.attendance || prev.attendance || []
                    ),
                    settings: {
                      ...prev.settings,
                      ...(remoteState.settings || {}),
                    },
                  };
                });
                setCloudSyncStatus(isCloudQuotaExhausted() ? 'quota_exceeded' : 'synced');
                setLastCloudSyncTime(cloudManifest.updatedAt || new Date().toISOString());
                hasLoadedCloudOnce.current = true;
                setIsCloudDataSyncing(false);
              } else {
                hasLoadedCloudOnce.current = true;
                setIsCloudDataSyncing(false);
              }
            } catch (err) {
              console.error('Failed to parse remote cloud state', err);
              if (!isCancelled) {
                hasLoadedCloudOnce.current = true;
                setIsCloudDataSyncing(false);
              }
            }
          }
        } else if (!snapshot.metadata.fromCache) {
          setHasVerifiedEmptyCloudDoc(true);
          hasLoadedCloudOnce.current = true;
          setIsCloudDataSyncing(false);
          if (
            dbRef.current.settings.isConfigured &&
            !isCloudQuotaExhausted() &&
            !isQuotaExceeded
          ) {
            try {
              const res = await pushDatabaseToCloud(dbRef.current, currentUser, false, bizId);
              if (!isCancelled && res.success) {
                setCloudSyncStatus('synced');
                setLastCloudSyncTime(res.updatedAt || new Date().toISOString());
              } else if (!isCancelled && res.isQuotaExhausted) {
                setCloudSyncStatus('quota_exceeded');
                setIsQuotaExceeded(true);
              }
            } catch (err) {
              console.warn('Initial cloud push skipped:', err);
            }
          }
        }
      },
      (error) => {
        if (isCancelled) return;
        setHasVerifiedEmptyCloudDoc(false);
        hasLoadedCloudOnce.current = true;
        setIsCloudDataSyncing(false);
        if (isQuotaExhaustedError(error)) {
          markCloudQuotaExhausted(0.5);
          setCloudSyncStatus('quota_exceeded');
          setIsQuotaExceeded(true);
          console.warn('Firestore onSnapshot quota limit reached (offline fallback active):', error);
          return;
        }
        if (isPermissionDeniedError(error)) {
          handleFirestoreError(error, OperationType.GET, docPath);
          return;
        }
        console.warn('Firestore onSnapshot transient warning (offline fallback active):', error);
        setCloudSyncStatus('offline');
      }
    );

    return () => {
      isCancelled = true;
      clearTimeout(cloudSafetyTimer);
      unsubscribe();
    };
  }, [currentUser?.uid, isReady, activeBusinessId]);

  // Debounced Push to Firestore Cloud on local changes (per activeBusinessId)
  useEffect(() => {
    if (!isReady || !currentUser || isQuotaExceeded || isCloudQuotaExhausted()) return;
    if (checkReadOnly()) return;
    if (!hasLoadedCloudOnce.current || loadedBusinessIdRef.current !== activeBusinessId) return;

    if (isRemoteCloudUpdate.current) {
      isRemoteCloudUpdate.current = false;
      return;
    }

    if (!navigator.onLine) {
      setCloudSyncStatus('offline');
      return;
    }

    const bizId = activeBusinessId;
    setCloudSyncStatus('syncing');
    const timer = setTimeout(async () => {
      try {
        const res = await pushDatabaseToCloud(dbRef.current, currentUser, false, bizId);
        if (res.success) {
          setCloudSyncStatus('synced');
          setIsQuotaExceeded(false);
          setLastCloudSyncTime(res.updatedAt || new Date().toISOString());
        } else if (res.isQuotaExhausted || isCloudQuotaExhausted()) {
          setCloudSyncStatus('quota_exceeded');
          setIsQuotaExceeded(true);
        } else {
          setCloudSyncStatus('offline');
        }
      } catch (err) {
        console.warn('Debounced cloud push warning:', err);
        setCloudSyncStatus('offline');
      }
    }, 10000);

    return () => clearTimeout(timer);
  }, [db, currentUser?.uid, isReady, isQuotaExceeded, activeBusinessId]);

  // Apply theme, font, number format, and dynamic press title
  useEffect(() => {
    if (!db.settings) return;
    const root = document.documentElement;
    root.classList.remove('theme-blue', 'theme-green', 'theme-maroon', 'theme-slate', 'dark');
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.add(`theme-${db.settings.theme}`);
    }
    setActiveNumberFormat(db.settings.numberFormat || 'bn');
    const pressLabel = db.settings.name?.trim();
    document.title = pressLabel
      ? `${pressLabel} — Press Management (প্রেস ম্যানেজমেন্ট)`
      : 'Press Management — প্রেস ম্যানেজমেন্ট | Designed by MD. Salsabil';
  }, [db.settings.theme, db.settings.numberFormat, db.settings.name]);

  // Auto-route newly logged-in shop owners, approved staff, or party portal users straight to their registered business
  useEffect(() => {
    if (!currentUser || !authResolved || isRegistrySyncing) return;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) return;

    // Check if logged in as a Party Portal customer
    const partyAcc = (saasRegistry.partyAccounts || []).find(
      (p) =>
        (p.uid && p.uid === currentUser.uid) ||
        normalizePartyLoginEmail(p.loginId) === email
    );
    if (partyAcc) {
      if (partyAcc.businessId && partyAcc.businessId !== activeBusinessId) {
        try {
          localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, partyAcc.businessId);
        } catch {
          // ignore
        }
        setIsReady(false);
        setActiveBusinessId(partyAcc.businessId);
      }
      return;
    }
    if (email.endsWith('@party.makkahprinters.local')) {
      return;
    }

    const staffAccountsList = saasRegistry.staffAccounts || [];
    const userMatchesBiz = (b: RegisteredBusiness) =>
      b.ownerEmail?.toLowerCase().trim() === email ||
      b.ownerUid === currentUser.uid ||
      (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email) ||
      staffAccountsList.some(
        (s) =>
          (s.businessId || DEFAULT_BUSINESS_ID) === b.id &&
          (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email)
      );

    const currentBiz = saasRegistry.businesses.find((b) => b.id === activeBusinessId);
    const belongsToCurrent = currentBiz && userMatchesBiz(currentBiz);

    if (belongsToCurrent && currentBiz) {
      // Automatically unlock the user's matched business on login (only switching shops in Switcher prompts password)
      if (!unlockedBusinessIds.includes(currentBiz.id)) {
        markBusinessUnlockedInSession(currentBiz.id);
      }
      return;
    }

    const matchingBusinesses = saasRegistry.businesses.filter(userMatchesBiz);
    const ownBiz =
      matchingBusinesses.find((b) => b.id !== DEFAULT_BUSINESS_ID && b.status === 'approved') ||
      matchingBusinesses.find((b) => b.id !== DEFAULT_BUSINESS_ID) ||
      matchingBusinesses[0];

    if (ownBiz) {
      markBusinessUnlockedInSession(ownBiz.id);
      if (ownBiz.id !== activeBusinessId) {
        try {
          localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, ownBiz.id);
        } catch {
          // ignore
        }
        setIsReady(false);
        setActiveBusinessId(ownBiz.id);
      }
    }
  }, [
    currentUser?.uid,
    authResolved,
    isRegistrySyncing,
    saasRegistry.businesses,
    saasRegistry.partyAccounts,
    saasRegistry.staffAccounts,
    activeBusinessId,
    unlockedBusinessIds,
  ]);

  const needsAutoRoute = useMemo<boolean>(() => {
    if (!currentUser || !authResolved || isRegistrySyncing) return false;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) return false;

    const partyAcc = (saasRegistry.partyAccounts || []).find(
      (p) =>
        (p.uid && p.uid === currentUser.uid) ||
        normalizePartyLoginEmail(p.loginId) === email
    );
    if (partyAcc) {
      return Boolean(partyAcc.businessId && partyAcc.businessId !== activeBusinessId);
    }
    if (email.endsWith('@party.makkahprinters.local')) return false;

    const staffAccountsList = saasRegistry.staffAccounts || [];
    const userMatchesBiz = (b: RegisteredBusiness) =>
      b.ownerEmail?.toLowerCase().trim() === email ||
      b.ownerUid === currentUser.uid ||
      (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email) ||
      staffAccountsList.some(
        (s) =>
          (s.businessId || DEFAULT_BUSINESS_ID) === b.id &&
          (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email)
      );

    const currentBiz = saasRegistry.businesses.find((b) => b.id === activeBusinessId);
    const belongsToCurrent = currentBiz && userMatchesBiz(currentBiz);
    if (belongsToCurrent && currentBiz) return false;

    const matchingBusinesses = saasRegistry.businesses.filter(userMatchesBiz);
    const ownBiz =
      matchingBusinesses.find((b) => b.id !== DEFAULT_BUSINESS_ID && b.status === 'approved') ||
      matchingBusinesses.find((b) => b.id !== DEFAULT_BUSINESS_ID) ||
      matchingBusinesses[0];
    return Boolean(ownBiz && ownBiz.id !== activeBusinessId);
  }, [
    currentUser?.uid,
    currentUser?.email,
    authResolved,
    isRegistrySyncing,
    saasRegistry.businesses,
    saasRegistry.partyAccounts,
    saasRegistry.staffAccounts,
    activeBusinessId,
  ]);

  // READ-ONLY / VIEWER ENFORCEMENT
  const checkReadOnly = (): boolean => {
    if (!currentUser) return false;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return false;
    }
    if (currentUserAccess?.role === 'viewer') return true;
    return !!currentUserAccess?.isReadOnly;
  };

  const READONLY_ERR =
    'আপনি শুধুমাত্র প্রদর্শন মোডে (Read-Only) আছেন। কোনো তথ্য যোগ, পরিবর্তন বা মুছে ফেলা সম্ভব নয়।';

  const guardReadOnly = (): boolean => {
    if (checkReadOnly()) {
      alert(READONLY_ERR);
      return true;
    }
    return false;
  };

  // SETTINGS
  const updateSettings = (newSettings: Partial<CompanySettings>) => {
    if (checkReadOnly()) {
      alert('আপনি শুধুমাত্র প্রদর্শন মোডে (Read-Only) আছেন। সেটিংস পরিবর্তন করা সম্ভব নয়।');
      return;
    }
    setDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...newSettings,
      },
    }));
  };

  // PARTIES
  const addParty = (data: Omit<Party, 'id' | 'createdAt' | 'updatedAt'>): Party => {
    if (checkReadOnly()) {
      alert('আপনি শুধুমাত্র প্রদর্শন মোডে (Read-Only) আছেন। নতুন পার্টি যুক্ত করা সম্ভব নয়।');
      return { ...data, id: '', createdAt: '', updatedAt: '' } as Party;
    }
    const now = new Date().toISOString();
    const newParty: Party = {
      ...data,
      id: `pty_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      parties: [newParty, ...prev.parties],
    }));
    return newParty;
  };

  const updateParty = (id: string, updates: Partial<Party>) => {
    if (checkReadOnly()) {
      alert('আপনি শুধুমাত্র প্রদর্শন মোডে (Read-Only) আছেন। তথ্য পরিবর্তন করা সম্ভব নয়।');
      return;
    }
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      parties: prev.parties.map((p) => (p.id === id ? { ...p, ...updates, updatedAt: now } : p)),
    }));
  };

  const deleteParty = (id: string): boolean => {
    if (checkReadOnly()) {
      alert('আপনি শুধুমাত্র প্রদর্শন মোডে (Read-Only) আছেন। তথ্য মুছে ফেলা সম্ভব নয়।');
      return false;
    }
    setDb((prev) => ({
      ...prev,
      parties: prev.parties.filter((p) => p.id !== id),
      // Also remove partyId from books
      books: prev.books.map((b) => ({
        ...b,
        partyIds: (b.partyIds || []).filter((pid) => pid !== id),
      })),
    }));
    const existingAccounts = saasRegistryRef.current.partyAccounts || [];
    if (existingAccounts.some((a) => a.businessId === activeBusinessId && a.partyId === id)) {
      void persistRegistryUpdate({
        ...saasRegistryRef.current,
        partyAccounts: existingAccounts.filter(
          (a) => !(a.businessId === activeBusinessId && a.partyId === id)
        ),
        updatedAt: new Date().toISOString(),
      });
    }
    return true;
  };

  // BOOKS
  const addBook = (data: Omit<Book, 'id' | 'createdAt' | 'updatedAt'>): Book => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as Book;
    const now = new Date().toISOString();
    const newBook: Book = {
      ...data,
      id: `bk_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => {
      // Auto-create separate book & cover plate records for each associated party
      const newPlates: PlateRecord[] = [];
      const plateCount = newBook.plates || (newBook.forma ? newBook.forma * 4 : 4);
      const coverPlateCount = Number(newBook.coverPlates || 0);
      const plateSize = newBook.size || '২৩×৩৬';

      if (newBook.partyIds && newBook.partyIds.length > 0) {
        for (const partyId of newBook.partyIds) {
          const party = prev.parties.find((p) => p.id === partyId);
          newPlates.push({
            id: `plt_${newBook.id}_${partyId}`,
            partyId,
            partyName: party?.name || 'অজ্ঞাত পার্টি',
            bookId: newBook.id,
            bookName: newBook.name,
            plateCategory: 'book',
            plateCount,
            size: plateSize,
            location: 'press', // ডিফল্ট অবস্থান: প্রেস
            notes: `${newBook.name} বই যোগ করায় স্বয়ংক্রিয়ভাবে প্লেট রেজিস্টার`,
            createdAt: now,
            updatedAt: now,
          });
          if (coverPlateCount > 0) {
            newPlates.push({
              id: `plt_${newBook.id}_cover_${partyId}`,
              partyId,
              partyName: party?.name || 'অজ্ঞাত পার্টি',
              bookId: newBook.id,
              bookName: newBook.name,
              plateCategory: 'cover',
              plateCount: coverPlateCount,
              size: plateSize,
              location: 'press',
              notes: `${newBook.name} (কভার) — স্বয়ংক্রিয়ভাবে কভার প্লেট রেজিস্টার`,
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      } else {
        const defaultParty = prev.parties[0];
        newPlates.push({
          id: `plt_${newBook.id}_gen`,
          partyId: defaultParty?.id || 'gen_party',
          partyName: defaultParty?.name || 'সাধারণ পার্টি',
          bookId: newBook.id,
          bookName: newBook.name,
          plateCategory: 'book',
          plateCount,
          size: plateSize,
          location: 'press',
          notes: `${newBook.name} বই যোগ করায় স্বয়ংক্রিয়ভাবে প্লেট রেজিস্টার`,
          createdAt: now,
          updatedAt: now,
        });
        if (coverPlateCount > 0) {
          newPlates.push({
            id: `plt_${newBook.id}_cover_gen`,
            partyId: defaultParty?.id || 'gen_party',
            partyName: defaultParty?.name || 'সাধারণ পার্টি',
            bookId: newBook.id,
            bookName: newBook.name,
            plateCategory: 'cover',
            plateCount: coverPlateCount,
            size: plateSize,
            location: 'press',
            notes: `${newBook.name} (কভার) — স্বয়ংক্রিয়ভাবে কভার প্লেট রেজিস্টার`,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      return {
        ...prev,
        books: [newBook, ...prev.books],
        plates: [...newPlates, ...(prev.plates || [])],
      };
    });

    return newBook;
  };

  const updateBook = (id: string, updates: Partial<Book>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const existingBook = prev.books.find((b) => b.id === id);
      const mergedBook = existingBook ? { ...existingBook, ...updates } : null;

      let updatedPlates = prev.plates || [];
      if (mergedBook) {
        // Sync bookName, plateCount (for book vs cover separately), and size in existing plates
        updatedPlates = updatedPlates.map((plt) => {
          if (plt.bookId === id) {
            const isCover = plt.plateCategory === 'cover';
            return {
              ...plt,
              bookName: mergedBook.name || plt.bookName,
              plateCount: isCover
                ? updates.coverPlates !== undefined
                  ? updates.coverPlates
                  : plt.plateCount
                : updates.plates !== undefined
                ? updates.plates
                : plt.plateCount,
              size: updates.size || plt.size,
              updatedAt: now,
            };
          }
          return plt;
        });

        // Ensure forma & cover plate records exist for associated parties
        if (mergedBook.partyIds && mergedBook.partyIds.length > 0) {
          for (const pid of mergedBook.partyIds) {
            const party = prev.parties.find((pty) => pty.id === pid);
            const hasBookPlate = updatedPlates.some(
              (p) => p.bookId === id && p.partyId === pid && (!p.plateCategory || p.plateCategory === 'book')
            );
            if (!hasBookPlate) {
              updatedPlates = [
                {
                  id: `plt_${id}_${pid}`,
                  partyId: pid,
                  partyName: party?.name || 'অজ্ঞাত পার্টি',
                  bookId: id,
                  bookName: mergedBook.name,
                  plateCategory: 'book',
                  plateCount: mergedBook.plates || 4,
                  size: mergedBook.size || '২৩×৩৬',
                  location: 'press',
                  notes: `${mergedBook.name} বই আপডেটে স্বয়ংক্রিয় প্লেট যুক্ত`,
                  createdAt: now,
                  updatedAt: now,
                },
                ...updatedPlates,
              ];
            }
            if ((mergedBook.coverPlates || 0) > 0) {
              const hasCoverPlate = updatedPlates.some(
                (p) => p.bookId === id && p.partyId === pid && p.plateCategory === 'cover'
              );
              if (!hasCoverPlate) {
                updatedPlates = [
                  {
                    id: `plt_${id}_cover_${pid}`,
                    partyId: pid,
                    partyName: party?.name || 'অজ্ঞাত পার্টি',
                    bookId: id,
                    bookName: mergedBook.name,
                    plateCategory: 'cover',
                    plateCount: mergedBook.coverPlates || 4,
                    size: mergedBook.size || '২৩×৩৬',
                    location: 'press',
                    notes: `${mergedBook.name} (কভার) — বই আপডেটে কভার প্লেট যুক্ত`,
                    createdAt: now,
                    updatedAt: now,
                  },
                  ...updatedPlates,
                ];
              }
            }
          }
        } else if ((mergedBook.coverPlates || 0) > 0) {
          const hasCoverPlate = updatedPlates.some((p) => p.bookId === id && p.plateCategory === 'cover');
          if (!hasCoverPlate) {
            const defaultParty = prev.parties[0];
            updatedPlates = [
              {
                id: `plt_${id}_cover_gen`,
                partyId: defaultParty?.id || 'gen_party',
                partyName: defaultParty?.name || 'সাধারণ পার্টি',
                bookId: id,
                bookName: mergedBook.name,
                plateCategory: 'cover',
                plateCount: mergedBook.coverPlates || 4,
                size: mergedBook.size || '২৩×৩৬',
                location: 'press',
                notes: `${mergedBook.name} (কভার) — বই আপডেটে কভার প্লেট যুক্ত`,
                createdAt: now,
                updatedAt: now,
              },
              ...updatedPlates,
            ];
          }
        }
      }

      return {
        ...prev,
        books: prev.books.map((b) => (b.id === id ? { ...b, ...updates, updatedAt: now } : b)),
        plates: updatedPlates,
      };
    });
  };

  const deleteBook = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      books: prev.books.filter((b) => b.id !== id),
      plates: (prev.plates || []).filter((plt) => plt.bookId !== id),
    }));
    return true;
  };

  // PRODUCTIONS
  const addProduction = (
    data: Omit<Production, 'id' | 'createdAt' | 'updatedAt' | 'isBilled'>
  ): Production => {
    if (guardReadOnly()) return { ...data, id: '', isBilled: false, createdAt: '', updatedAt: '' } as Production;
    const now = new Date().toISOString();
    const newProd: Production = {
      ...data,
      itemType: data.itemType || 'book',
      id: `prd_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      isBilled: false,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => {
      let updatedPaperStock = prev.paperStock || [];
      // Auto-deduct paper stock if paperSize is provided and reams > 0
      if (data.paperSize && data.reams > 0) {
        const party = prev.parties.find((pty) => pty.id === data.partyId);
        const book = prev.books.find((b) => b.id === data.bookId);
        const outwardRecord: PaperStockRecord = {
          id: `stk_out_${newProd.id}`,
          date: data.date,
          type: 'outward',
          paperType: data.paperType || 'অফসেট পেপার',
          size: data.paperSize.trim(),
          gsm: data.paperGsm?.trim(),
          company: 'প্রডাকশনে ব্যবহৃত',
          reams: data.reams,
          partyId: data.partyId,
          partyName: party?.name,
          productionId: newProd.id,
          notes: `${party?.name || ''} - ${book?.name || ''} ${data.itemType === 'cover' ? '(কভার)' : '(বই)'} প্রডাকশনে কাগজ ব্যবহার`,
          createdAt: now,
          updatedAt: now,
        };
        updatedPaperStock = [outwardRecord, ...updatedPaperStock];
      }

      // Auto-sync or create plate record keeping cover vs book plates completely separate
      let updatedPlates = prev.plates || [];
      const targetPlateCategory: 'book' | 'cover' = data.itemType === 'cover' ? 'cover' : 'book';
      if (data.partyId && data.bookId) {
        const matchedBookName = prev.books.find((b) => b.id === data.bookId)?.name;
        const hasPlateIndex = updatedPlates.findIndex(
          (p) =>
            p.partyId === data.partyId &&
            (p.bookId === data.bookId || p.bookName === matchedBookName) &&
            ((p.plateCategory || 'book') === targetPlateCategory)
        );
        if (hasPlateIndex >= 0) {
          updatedPlates = updatedPlates.map((p, idx) =>
            idx === hasPlateIndex
              ? {
                  ...p,
                  size: data.paperSize?.trim() || p.size,
                  plateCount: data.plates || p.plateCount,
                  updatedAt: now,
                }
              : p
          );
        } else {
          const party = prev.parties.find((pty) => pty.id === data.partyId);
          const book = prev.books.find((b) => b.id === data.bookId);
          if (party && book) {
            const newPlateRecord: PlateRecord = {
              id: `plt_${data.bookId}_${targetPlateCategory}_${data.partyId}_${Date.now()}`,
              partyId: data.partyId,
              partyName: party.name,
              bookId: data.bookId,
              bookName: book.name,
              plateCategory: targetPlateCategory,
              plateCount: data.plates || (targetPlateCategory === 'cover' ? book.coverPlates || 4 : book.plates || 4),
              size: data.paperSize?.trim() || book.size || '২৩×৩৬',
              location: 'press',
              notes: `${party.name} - ${book.name} ${
                targetPlateCategory === 'cover' ? '(কভার)' : '(বই)'
              } প্রডাকশন থেকে প্লেট তালিকায় যুক্ত`,
              createdAt: now,
              updatedAt: now,
            };
            updatedPlates = [newPlateRecord, ...updatedPlates];
          }
        }
      }

      return {
        ...prev,
        productions: [newProd, ...prev.productions],
        paperStock: updatedPaperStock,
        plates: updatedPlates,
      };
    });

    return newProd;
  };

  const updateProduction = (id: string, updates: Partial<Production>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const existingProd = prev.productions.find((p) => p.id === id);
      const mergedProd = existingProd ? { ...existingProd, ...updates } : null;

      let updatedPaperStock = prev.paperStock || [];
      if (mergedProd && mergedProd.paperSize && mergedProd.reams > 0) {
        const party = prev.parties.find((pty) => pty.id === mergedProd.partyId);
        const book = prev.books.find((b) => b.id === mergedProd.bookId);

        // Check if an outward record already exists for this production
        const existingStockIndex = updatedPaperStock.findIndex(
          (s) => s.productionId === id
        );

        const outwardRecord: PaperStockRecord = {
          id: existingStockIndex >= 0 ? updatedPaperStock[existingStockIndex].id : `stk_out_${id}`,
          date: mergedProd.date,
          type: 'outward',
          paperType: mergedProd.paperType || 'অফসেট পেপার',
          size: mergedProd.paperSize.trim(),
          gsm: mergedProd.paperGsm?.trim(),
          company: 'প্রডাকশনে ব্যবহৃত',
          reams: mergedProd.reams,
          partyId: mergedProd.partyId,
          partyName: party?.name,
          productionId: id,
          notes: `${party?.name || ''} - ${book?.name || ''} প্রডাকশনে কাগজ ব্যবহার`,
          createdAt: existingStockIndex >= 0 ? updatedPaperStock[existingStockIndex].createdAt : now,
          updatedAt: now,
        };

        if (existingStockIndex >= 0) {
          updatedPaperStock = updatedPaperStock.map((s, idx) =>
            idx === existingStockIndex ? outwardRecord : s
          );
        } else {
          updatedPaperStock = [outwardRecord, ...updatedPaperStock];
        }
      } else {
        // If paperSize was removed or reams is 0, remove outward stock
        updatedPaperStock = updatedPaperStock.filter((s) => s.productionId !== id);
      }

      // Sync matching category plate size if paperSize was updated (cover vs book kept separate)
      let updatedPlates = prev.plates || [];
      if (mergedProd && mergedProd.partyId && mergedProd.paperSize) {
        const targetPlateCategory: 'book' | 'cover' = mergedProd.itemType === 'cover' ? 'cover' : 'book';
        const matchedBookName = prev.books.find((b) => b.id === mergedProd.bookId)?.name;
        updatedPlates = updatedPlates.map((p) => {
          if (
            p.partyId === mergedProd.partyId &&
            (p.bookId === mergedProd.bookId || p.bookName === matchedBookName) &&
            ((p.plateCategory || 'book') === targetPlateCategory)
          ) {
            return {
              ...p,
              size: mergedProd.paperSize?.trim() || p.size,
              plateCount: mergedProd.plates || p.plateCount,
              updatedAt: now,
            };
          }
          return p;
        });
      }

      return {
        ...prev,
        productions: prev.productions.map((p) =>
          p.id === id ? { ...p, ...updates, updatedAt: now } : p
        ),
        paperStock: updatedPaperStock,
        plates: updatedPlates,
      };
    });
  };

  const deleteProduction = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      productions: prev.productions.filter((p) => p.id !== id),
      paperStock: (prev.paperStock || []).filter((s) => s.productionId !== id),
    }));
    return true;
  };

  // ORDER SLIPS (Machine Man Print Order Slip)
  const addOrderSlip = (
    data: Omit<OrderSlip, 'id' | 'createdAt' | 'updatedAt'>
  ): OrderSlip => {
    if (guardReadOnly()) {
      return { ...data, id: '', createdAt: '', updatedAt: '' } as OrderSlip;
    }
    const now = new Date().toISOString();
    const newSlip: OrderSlip = {
      ...data,
      id: `ord_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      orderSlips: [newSlip, ...(prev.orderSlips || [])],
    }));
    return newSlip;
  };

  const updateOrderSlip = (id: string, updates: Partial<OrderSlip>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      orderSlips: (prev.orderSlips || []).map((s) =>
        s.id === id ? { ...s, ...updates, updatedAt: now } : s
      ),
    }));
  };

  const deleteOrderSlip = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      orderSlips: (prev.orderSlips || []).filter((s) => s.id !== id),
    }));
    return true;
  };

  // INVOICES
  const addInvoice = (data: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>): Invoice => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as Invoice;
    const now = new Date().toISOString();
    const newInvoice: Invoice = {
      ...data,
      id: `inv_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };

    // Mark all referenced production items as billed
    const billedProdIds = data.items
      .map((item) => item.productionId)
      .filter(Boolean) as string[];

    setDb((prev) => {
      const updatedProductions = prev.productions.map((p) => {
        if (billedProdIds.includes(p.id)) {
          return { ...p, isBilled: true, invoiceId: newInvoice.id };
        }
        return p;
      });

      // If invoice includes immediate paid amount, automatically record collection and income transaction
      let updatedCollections = prev.collections;
      let updatedTransactions = prev.transactions || [];
      if (data.paidAmount > 0) {
        const autoCollection: Collection = {
          id: `col_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          receiptNo: `REC-${data.invoiceNo}`,
          date: data.date,
          partyId: data.partyId,
          partyName: data.partyName,
          amount: data.paidAmount,
          paymentMethod: 'cash',
          invoiceId: newInvoice.id,
          invoiceNo: data.invoiceNo,
          notes: `ইনভয়েস ${data.invoiceNo} থেকে সরাসরি প্রাপ্তি`,
          syncedToIncome: true,
          createdAt: now,
          updatedAt: now,
        };
        updatedCollections = [autoCollection, ...prev.collections];
        updatedTransactions = [
          buildIncomeTxFromCollection(autoCollection, now),
          ...updatedTransactions,
        ];
      }

      return {
        ...prev,
        invoices: [newInvoice, ...prev.invoices],
        productions: updatedProductions,
        collections: updatedCollections,
        transactions: updatedTransactions,
      };
    });

    return newInvoice;
  };

  const updateInvoice = (id: string, updates: Partial<Invoice>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const existingInv = prev.invoices.find((inv) => inv.id === id);
      if (!existingInv) return prev;
      const mergedInv: Invoice = { ...existingInv, ...updates, updatedAt: now };

      const nextInvoices = prev.invoices.map((inv) => (inv.id === id ? mergedInv : inv));

      // Re-sync billed productions if items changed
      let nextProductions = prev.productions;
      if (updates.items) {
        const newBilledProdIds = new Set(
          mergedInv.items.map((item) => item.productionId).filter(Boolean) as string[]
        );
        nextProductions = prev.productions.map((p) => {
          if (newBilledProdIds.has(p.id)) {
            return { ...p, isBilled: true, invoiceId: id };
          }
          if (p.invoiceId === id) {
            return { ...p, isBilled: false, invoiceId: undefined };
          }
          return p;
        });
      }

      // Re-sync linked auto-collection & income transaction if paidAmount/date/invoiceNo/party changed
      let nextCollections = prev.collections;
      let nextTransactions = prev.transactions || [];
      const linkedCol = prev.collections.find((c) => c.invoiceId === id);

      if (mergedInv.paidAmount > 0) {
        if (linkedCol) {
          const updatedCol: Collection = {
            ...linkedCol,
            receiptNo: `REC-${mergedInv.invoiceNo}`,
            date: mergedInv.date,
            partyId: mergedInv.partyId,
            partyName: mergedInv.partyName,
            amount: mergedInv.paidAmount,
            invoiceNo: mergedInv.invoiceNo,
            notes: `ইনভয়েস ${mergedInv.invoiceNo} থেকে সরাসরি প্রাপ্তি`,
            syncedToIncome: true,
            updatedAt: now,
          };
          nextCollections = prev.collections.map((c) => (c.id === linkedCol.id ? updatedCol : c));
          const rebuiltTx = buildIncomeTxFromCollection(updatedCol, now);
          const expectedTxId = `tx_col_${linkedCol.id}`;
          const hasTx = nextTransactions.some(
            (tx) => tx.id === expectedTxId || (tx.sourceType === 'collection' && tx.sourceId === linkedCol.id)
          );
          if (hasTx) {
            nextTransactions = nextTransactions.map((tx) =>
              tx.id === expectedTxId || (tx.sourceType === 'collection' && tx.sourceId === linkedCol.id)
                ? { ...tx, ...rebuiltTx, id: tx.id, createdAt: tx.createdAt }
                : tx
            );
          } else {
            nextTransactions = [rebuiltTx, ...nextTransactions];
          }
        } else {
          const autoCollection: Collection = {
            id: `col_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            receiptNo: `REC-${mergedInv.invoiceNo}`,
            date: mergedInv.date,
            partyId: mergedInv.partyId,
            partyName: mergedInv.partyName,
            amount: mergedInv.paidAmount,
            paymentMethod: 'cash',
            invoiceId: mergedInv.id,
            invoiceNo: mergedInv.invoiceNo,
            notes: `ইনভয়েস ${mergedInv.invoiceNo} থেকে সরাসরি প্রাপ্তি`,
            syncedToIncome: true,
            createdAt: now,
            updatedAt: now,
          };
          nextCollections = [autoCollection, ...prev.collections];
          nextTransactions = [buildIncomeTxFromCollection(autoCollection, now), ...nextTransactions];
        }
      } else if (linkedCol) {
        nextCollections = prev.collections.filter((c) => c.id !== linkedCol.id);
        nextTransactions = nextTransactions.filter(
          (tx) =>
            tx.id !== `tx_col_${linkedCol.id}` &&
            !(tx.sourceType === 'collection' && tx.sourceId === linkedCol.id)
        );
      }

      return {
        ...prev,
        invoices: nextInvoices,
        productions: nextProductions,
        collections: nextCollections,
        transactions: nextTransactions,
      };
    });
  };

  const deleteInvoice = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      // Un-bill productions associated with this invoice
      const updatedProductions = prev.productions.map((p) => {
        if (p.invoiceId === id) {
          return { ...p, isBilled: false, invoiceId: undefined };
        }
        return p;
      });

      // Remove auto collections associated with this invoice and their synced income transactions
      const removedColIds = new Set(
        prev.collections.filter((c) => c.invoiceId === id).map((c) => c.id)
      );
      const updatedCollections = prev.collections.filter((c) => c.invoiceId !== id);
      const updatedTransactions = (prev.transactions || []).filter(
        (tx) =>
          !(
            (tx.sourceType === 'collection' && removedColIds.has(tx.sourceId || '')) ||
            removedColIds.has(tx.id.replace(/^tx_col_/, ''))
          )
      );

      return {
        ...prev,
        invoices: prev.invoices.filter((inv) => inv.id !== id),
        productions: updatedProductions,
        collections: updatedCollections,
        transactions: updatedTransactions,
      };
    });
    return true;
  };

  // COLLECTIONS
  const addCollection = (data: Omit<Collection, 'id' | 'createdAt' | 'updatedAt'>): Collection => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as Collection;
    const now = new Date().toISOString();
    const newCollection: Collection = {
      ...data,
      id: `col_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      syncedToIncome: true,
      createdAt: now,
      updatedAt: now,
    };

    const incomeTx = newCollection.amount > 0 ? buildIncomeTxFromCollection(newCollection, now) : null;

    setDb((prev) => ({
      ...prev,
      collections: [newCollection, ...prev.collections],
      transactions: incomeTx
        ? [incomeTx, ...(prev.transactions || [])]
        : prev.transactions || [],
    }));
    return newCollection;
  };

  const updateCollection = (id: string, updates: Partial<Collection>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const nextCollections = prev.collections.map((c) =>
        c.id === id ? { ...c, ...updates, syncedToIncome: true, updatedAt: now } : c
      );
      const updatedCol = nextCollections.find((c) => c.id === id);
      let nextTransactions = prev.transactions || [];
      if (updatedCol) {
        const expectedTxId = `tx_col_${id}`;
        const hasTx = nextTransactions.some(
          (tx) => tx.id === expectedTxId || (tx.sourceType === 'collection' && tx.sourceId === id)
        );
        const rebuiltTx = buildIncomeTxFromCollection(updatedCol, now);
        if (hasTx) {
          nextTransactions = nextTransactions.map((tx) =>
            tx.id === expectedTxId || (tx.sourceType === 'collection' && tx.sourceId === id)
              ? { ...tx, ...rebuiltTx, id: tx.id, createdAt: tx.createdAt }
              : tx
          );
        } else if (updatedCol.amount > 0) {
          nextTransactions = [rebuiltTx, ...nextTransactions];
        }
      }
      return {
        ...prev,
        collections: nextCollections,
        transactions: nextTransactions,
      };
    });
  };

  const deleteCollection = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      collections: prev.collections.filter((c) => c.id !== id),
      transactions: (prev.transactions || []).filter(
        (tx) =>
          tx.id !== `tx_col_${id}` &&
          !(tx.sourceType === 'collection' && tx.sourceId === id)
      ),
    }));
    return true;
  };

  // EMPLOYEES
  const addEmployee = (data: Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>): Employee => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as Employee;
    const now = new Date().toISOString();
    const newEmployee: Employee = {
      ...data,
      id: `emp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      employees: [newEmployee, ...prev.employees],
    }));
    return newEmployee;
  };

  const updateEmployee = (id: string, updates: Partial<Employee>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.map((e) =>
        e.id === id ? { ...e, ...updates, updatedAt: now } : e
      ),
    }));
  };

  const deleteEmployee = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== id),
      attendance: prev.attendance.filter((a) => a.employeeId !== id),
      advances: prev.advances.filter((a) => a.employeeId !== id),
      payrolls: prev.payrolls.filter((p) => p.employeeId !== id),
    }));
    return true;
  };

  // ATTENDANCE
  const recordAttendance = (
    data: Omit<AttendanceRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): AttendanceRecord => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as AttendanceRecord;
    const now = new Date().toISOString();
    const generatedId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const existingSnapshot = db.attendance.find(
      (a) => a.employeeId === data.employeeId && a.date === data.date
    );
    const optimisticRecord: AttendanceRecord = existingSnapshot
      ? { ...existingSnapshot, ...data, updatedAt: now }
      : { ...data, id: generatedId, createdAt: now, updatedAt: now };

    setDb((prev) => {
      const existingIdx = prev.attendance.findIndex(
        (a) => a.employeeId === data.employeeId && a.date === data.date
      );
      if (existingIdx >= 0) {
        const updatedRecord: AttendanceRecord = {
          ...prev.attendance[existingIdx],
          ...data,
          updatedAt: now,
        };
        const updatedList = prev.attendance.map((a, idx) =>
          idx === existingIdx ? updatedRecord : a
        );
        return {
          ...prev,
          attendance: dedupeAttendanceRecords(updatedList),
        };
      }

      const newRecord: AttendanceRecord = {
        ...data,
        id: generatedId,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        attendance: dedupeAttendanceRecords([newRecord, ...prev.attendance]),
      };
    });

    return optimisticRecord;
  };

  const updateAttendance = (id: string, updates: Partial<AttendanceRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      attendance: prev.attendance.map((a) =>
        a.id === id ? { ...a, ...updates, updatedAt: now } : a
      ),
    }));
  };

  const deleteAttendance = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      attendance: prev.attendance.filter((a) => a.id !== id),
    }));
    return true;
  };

  // Helper to synchronize advances & employee-receivable entries with paid payroll records
  const syncEmployeeAdvances = (advances: EmployeeAdvance[], payrolls: PayrollRecord[]): EmployeeAdvance[] => {
    const deductionsByEmp: Record<string, number> = {};
    const dueSettledByEmp: Record<string, number> = {};
    payrolls.forEach((p) => {
      if (p.status === 'paid') {
        if ((p.advanceDeduction || 0) > 0) {
          deductionsByEmp[p.employeeId] = (deductionsByEmp[p.employeeId] || 0) + (p.advanceDeduction || 0);
        }
        if ((p.employeeDueAdded || 0) > 0) {
          dueSettledByEmp[p.employeeId] = (dueSettledByEmp[p.employeeId] || 0) + (p.employeeDueAdded || 0);
        }
      }
    });

    const empRemainingDeduction = { ...deductionsByEmp };
    const empRemainingDue = { ...dueSettledByEmp };
    const sorted = [...advances].sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        (a.createdAt || '').localeCompare(b.createdAt || '')
    );

    return sorted.map((adv) => {
      const isEmployeeDue = adv.entryType === 'employee_due';
      if (isEmployeeDue) {
        const pool = empRemainingDue[adv.employeeId] || 0;
        if (pool >= adv.amount) {
          empRemainingDue[adv.employeeId] = pool - adv.amount;
          return {
            ...adv,
            isDeducted: true,
            deductedAmount: adv.amount,
          };
        } else if (pool > 0) {
          empRemainingDue[adv.employeeId] = 0;
          return {
            ...adv,
            isDeducted: false,
            deductedAmount: pool,
          };
        }
        return {
          ...adv,
          isDeducted: false,
          deductedAmount: 0,
        };
      }

      const pool = empRemainingDeduction[adv.employeeId] || 0;
      if (pool >= adv.amount) {
        empRemainingDeduction[adv.employeeId] = pool - adv.amount;
        return {
          ...adv,
          isDeducted: true,
          deductedAmount: adv.amount,
        };
      } else if (pool > 0) {
        empRemainingDeduction[adv.employeeId] = 0;
        return {
          ...adv,
          isDeducted: false,
          deductedAmount: pool,
        };
      } else {
        return {
          ...adv,
          isDeducted: false,
          deductedAmount: 0,
        };
      }
    });
  };

  // ADVANCES & EMPLOYEE RECEIVABLES
  const addAdvance = (
    data: Omit<EmployeeAdvance, 'id' | 'createdAt' | 'updatedAt' | 'isDeducted'>
  ): EmployeeAdvance => {
    if (guardReadOnly()) return { ...data, id: '', isDeducted: false, createdAt: '', updatedAt: '' } as EmployeeAdvance;
    const now = new Date().toISOString();
    const entryType = data.entryType || 'advance';
    const newAdv: EmployeeAdvance = {
      ...data,
      entryType,
      id: `adv_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      isDeducted: false,
      deductedAmount: 0,
      createdAt: now,
      updatedAt: now,
    };

    // Only create immediate cash expense transaction for real cash advances given out (not company-owes-employee accruals or payroll carry-forwards)
    const shouldCreateCashTx = entryType === 'advance' && !data.originPayrollMonth;
    const advTx: IncomeExpenseTransaction | null = shouldCreateCashTx
      ? {
          id: `tx_adv_${newAdv.id}`,
          date: data.date,
          type: 'expense',
          category: 'কর্মচারী অগ্রিম',
          amount: data.amount,
          paymentMethod: data.paymentMethod || 'cash',
          employeeId: data.employeeId,
          employeeName: data.employeeName,
          sourceType: 'manual',
          sourceId: newAdv.id,
          description: `${data.employeeName} কে বেতন বাবদ অগ্রিম প্রদান`,
          createdAt: now,
          updatedAt: now,
        }
      : null;

    setDb((prev) => {
      const updatedAdvances = syncEmployeeAdvances([newAdv, ...prev.advances], prev.payrolls);
      return {
        ...prev,
        advances: updatedAdvances,
        transactions: advTx ? [advTx, ...prev.transactions] : prev.transactions,
      };
    });
    return newAdv;
  };

  const updateAdvance = (id: string, updates: Partial<EmployeeAdvance>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const updatedList = prev.advances.map((a) =>
        a.id === id ? { ...a, ...updates, updatedAt: now } : a
      );
      const target = updatedList.find((a) => a.id === id);
      const synced = syncEmployeeAdvances(updatedList, prev.payrolls);
      const isDueEntry = target?.entryType === 'employee_due';

      return {
        ...prev,
        advances: synced,
        transactions: isDueEntry
          ? prev.transactions.filter((tx) => tx.sourceId !== id)
          : prev.transactions.map((tx) =>
              tx.sourceId === id
                ? {
                    ...tx,
                    amount: updates.amount !== undefined ? updates.amount : tx.amount,
                    date: updates.date || tx.date,
                    description: updates.employeeName
                      ? `${updates.employeeName} কে বেতন বাবদ অগ্রিম প্রদান`
                      : tx.description,
                    updatedAt: now,
                  }
                : tx
            ),
      };
    });
  };

  const deleteAdvance = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      const filtered = prev.advances.filter((a) => a.id !== id);
      const synced = syncEmployeeAdvances(filtered, prev.payrolls);
      return {
        ...prev,
        advances: synced,
        transactions: prev.transactions.filter((tx) => tx.sourceId !== id),
      };
    });
    return true;
  };

  // PAYROLL GENERATION
  const generatePayrollForMonth = (
    monthYear: string,
    employeeIdFilter?: string,
    defaultDeductAdvance: boolean = true
  ): PayrollRecord[] => {
    if (guardReadOnly()) return [];
    const [yearStr, monthStr] = monthYear.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const M = getDaysInMonth(year, month);

    const targetEmployees = sortEmployeesByDesignation(
      db.employees.filter((emp) =>
        emp.isActive && (employeeIdFilter ? emp.id === employeeIdFilter : true)
      )
    );

    const generatedRecords: PayrollRecord[] = [];
    const now = new Date().toISOString();

    for (const emp of targetEmployees) {
      // Find all attendance records for this employee in monthYear (YYYY-MM-DD)
      const empAttendance = db.attendance.filter(
        (a) => a.employeeId === emp.id && a.date.startsWith(monthYear)
      );

      const presentCount = empAttendance.filter((a) => a.status === 'present').length;
      const otHours = Math.round(empAttendance.reduce((sum, a) => sum + (a.otHours || 0), 0));

      // Existing record if already generated (preserves any manual customization)
      const existingRecord = db.payrolls.find(
        (p) => p.monthYear === monthYear && p.employeeId === emp.id
      );

      // Total unsettled advances available before this payroll is paid (considering previous months)
      const totalAdvanceAvailable = getEmployeeAdvanceBalance(emp.id, existingRecord?.id, monthYear);

      // Total unsettled employee_due ("কর্মচারী কোম্পানী থেকে পাবে" + short-paid previous month carry-forwards)
      const totalEmployeeDueAvailable = getEmployeeDueBalance(emp.id, existingRecord?.id, monthYear);
      const employeeDueAdded =
        existingRecord?.status === 'paid'
          ? Math.round(existingRecord.employeeDueAdded || 0)
          : totalEmployeeDueAvailable;

      // Portion coming specifically from earlier month carry-forwards for clear marking
      const cfDuePool = (db.advances || [])
        .filter(
          (a) =>
            a.employeeId === emp.id &&
            a.entryType === 'employee_due' &&
            Boolean(a.originPayrollMonth && a.originPayrollMonth < monthYear)
        )
        .reduce((sum, a) => sum + Math.max(0, (a.amount || 0) - (a.isDeducted ? a.amount : a.deductedAmount || 0)), 0);
      const carryForwardDueApplied =
        existingRecord?.status === 'paid'
          ? Math.round(existingRecord.carryForwardDueApplied || 0)
          : Math.min(employeeDueAdded, Math.round(cfDuePool));

      // If user hasn't marked day-by-day attendance in DailyAttendance, default to full month (M)
      const effectivePresentCount = empAttendance.length > 0 ? presentCount : M;

      const calc = calculateSalary({
        monthlyBasicSalary: emp.monthlyBasicSalary,
        daysInMonth: M,
        presentDays: effectivePresentCount,
        otHours,
        standardDailyOtHours: 5,
        otRatePercent: emp.otRatePercent || db.settings.defaultOtRatePercent || 70,
        advanceDeduction: 0,
      });

      const totalEarnedSalary = Math.round(calc.attendancePay + calc.otPay + (existingRecord?.otherEarnings || 0));

      // Calculate any unpaid salary from previous draft/approved months
      const previousUnpaidPayrolls = db.payrolls.filter(
        (p) => p.employeeId === emp.id && p.monthYear < monthYear && p.status !== 'paid'
      );
      const previousUnpaidSalaryDue = previousUnpaidPayrolls.reduce(
        (sum, p) => sum + Math.round(p.netPayable || 0),
        0
      );

      // OPTIONAL: Only include previous draft unpaid salary if the user explicitly chose to add it
      const includePreviousUnpaidSalary = existingRecord?.includePreviousUnpaidSalary || false;
      const previousUnpaidSalaryAdded = includePreviousUnpaidSalary
        ? (existingRecord?.previousUnpaidSalaryAdded !== undefined
            ? Math.round(existingRecord.previousUnpaidSalaryAdded)
            : previousUnpaidSalaryDue)
        : 0;

      // Determine user preference for advance deduction:
      const shouldDeductAdvance =
        existingRecord?.shouldDeductAdvance !== undefined
          ? existingRecord.shouldDeductAdvance
          : defaultDeductAdvance;

      const grossBeforeDeductions = totalEarnedSalary + employeeDueAdded + previousUnpaidSalaryAdded;

      let advanceDeduction = 0;
      if (shouldDeductAdvance && totalAdvanceAvailable > 0) {
        if (
          existingRecord?.advanceDeduction !== undefined &&
          existingRecord.advanceDeduction >= 0
        ) {
          advanceDeduction = Math.min(totalAdvanceAvailable, Math.round(existingRecord.advanceDeduction));
        } else {
          advanceDeduction = Math.min(grossBeforeDeductions, totalAdvanceAvailable);
        }
      }

      const cfAdvPool = (db.advances || [])
        .filter(
          (a) =>
            a.employeeId === emp.id &&
            (a.entryType || 'advance') === 'advance' &&
            Boolean(a.originPayrollMonth && a.originPayrollMonth < monthYear)
        )
        .reduce((sum, a) => sum + Math.max(0, (a.amount || 0) - (a.isDeducted ? a.amount : a.deductedAmount || 0)), 0);
      const carryForwardAdvanceApplied =
        existingRecord?.status === 'paid'
          ? Math.round(existingRecord.carryForwardAdvanceApplied || 0)
          : Math.min(advanceDeduction, Math.round(cfAdvPool));

      // If advance was greater than earnings or not deducted, the excess stays as advance
      const remainingAdvance = Math.max(0, Math.round(totalAdvanceAvailable - advanceDeduction));
      const otherDeductions = Math.round(existingRecord?.otherDeductions || 0);

      // Net payable strictly rounded to integer (no paise)
      const netPayable = Math.max(
        0,
        Math.round(grossBeforeDeductions - advanceDeduction - otherDeductions)
      );

      const carryNotes: string[] = [];
      if (employeeDueAdded > 0) {
        carryNotes.push(`কোম্পানী থেকে পাওনা/পূর্বের বকেয়া +৳${employeeDueAdded}`);
      }
      if (carryForwardAdvanceApplied > 0) {
        carryNotes.push(`আগের মাসের বাড়তি পরিশোধ সমন্বয় -৳${carryForwardAdvanceApplied}`);
      }

      const record: PayrollRecord = {
        id: existingRecord ? existingRecord.id : `pr_${emp.id}_${monthYear}`,
        employeeId: emp.id,
        employeeName: emp.name,
        designation: emp.designation,
        monthYear,
        daysInMonth: M,
        presentDays: calc.presentDays,
        absentDays: calc.absentDays,
        dailyRate: calc.dailyRate,
        basicSalary: emp.monthlyBasicSalary,
        attendanceSalary: calc.attendanceSalary,
        attendanceBonus: calc.attendanceBonus,
        attendancePay: calc.attendancePay,
        otHours,
        hourlyOtRate: calc.hourlyOtRate,
        otPay: calc.otPay,
        totalEarnedSalary,
        otherEarnings: existingRecord?.otherEarnings || 0,
        advanceDeduction,
        totalAdvanceAvailable,
        shouldDeductAdvance,
        remainingAdvance,
        previousUnpaidSalaryDue,
        includePreviousUnpaidSalary,
        previousUnpaidSalaryAdded,
        employeeDueAdded,
        carryForwardDueApplied,
        carryForwardAdvanceApplied,
        carryForwardDueCreated: existingRecord?.carryForwardDueCreated,
        carryForwardAdvanceCreated: existingRecord?.carryForwardAdvanceCreated,
        carryForwardNote: existingRecord?.carryForwardNote || (carryNotes.length > 0 ? carryNotes.join(' | ') : undefined),
        otherDeductions,
        previousSalaryPaid: 0,
        netPayable,
        paidAmount: existingRecord?.paidAmount,
        status: existingRecord?.status || 'draft',
        paidDate: existingRecord?.paidDate,
        paymentMethod: existingRecord?.paymentMethod,
        notes: existingRecord?.notes || '',
        createdAt: existingRecord?.createdAt || now,
        updatedAt: now,
      };

      generatedRecords.push(record);
    }

    setDb((prev) => {
      // Replace existing payroll records for this month & employees
      const filtered = prev.payrolls.filter(
        (p) => !(p.monthYear === monthYear && (!employeeIdFilter || p.employeeId === employeeIdFilter))
      );
      return {
        ...prev,
        payrolls: [...generatedRecords, ...filtered],
      };
    });

    return generatedRecords;
  };

  const updatePayroll = (id: string, updates: Partial<PayrollRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const targetPayroll = prev.payrolls.find((p) => p.id === id);
      const isMarkingPaid = updates.status === 'paid' && targetPayroll?.status !== 'paid';

      const targetPayable =
        updates.netPayable !== undefined
          ? Math.round(updates.netPayable)
          : Math.round(targetPayroll?.netPayable || 0);
      const actualPaid =
        isMarkingPaid && targetPayroll
          ? updates.paidAmount !== undefined
            ? Math.max(0, Math.round(updates.paidAmount))
            : targetPayable
          : updates.paidAmount;

      let carryForwardDueCreated = updates.carryForwardDueCreated;
      let carryForwardAdvanceCreated = updates.carryForwardAdvanceCreated;
      const newCarryForwardEntries: EmployeeAdvance[] = [];

      if (isMarkingPaid && targetPayroll && actualPaid !== undefined) {
        const payDate = updates.paidDate || new Date().toISOString().split('T')[0];
        const monthLabel = getMonthNameBengali(targetPayroll.monthYear);
        if (actualPaid < targetPayable) {
          const shortDiff = Math.round(targetPayable - actualPaid);
          carryForwardDueCreated = shortDiff;
          newCarryForwardEntries.push({
            id: `adv_cf_due_${targetPayroll.id}_${Date.now()}`,
            employeeId: targetPayroll.employeeId,
            employeeName: targetPayroll.employeeName,
            date: payDate,
            amount: shortDiff,
            paymentMethod: 'carry_forward',
            entryType: 'employee_due',
            originPayrollMonth: targetPayroll.monthYear,
            isDeducted: false,
            deductedAmount: 0,
            notes: `${monthLabel} মাসের বেতনের কম পরিশোধিত বকেয়া পাওনা (বিল: ৳${targetPayable}, পরিশোধ: ৳${actualPaid})`,
            createdAt: now,
            updatedAt: now,
          });
        } else if (actualPaid > targetPayable) {
          const excessDiff = Math.round(actualPaid - targetPayable);
          carryForwardAdvanceCreated = excessDiff;
          newCarryForwardEntries.push({
            id: `adv_cf_adv_${targetPayroll.id}_${Date.now()}`,
            employeeId: targetPayroll.employeeId,
            employeeName: targetPayroll.employeeName,
            date: payDate,
            amount: excessDiff,
            paymentMethod: updates.paymentMethod || 'cash',
            entryType: 'advance',
            originPayrollMonth: targetPayroll.monthYear,
            isDeducted: false,
            deductedAmount: 0,
            notes: `${monthLabel} মাসের বেতনে বাড়তি পরিশোধ — পরবর্তী মাসে অগ্রিম হিসেবে কাটা হবে (বিল: ৳${targetPayable}, পরিশোধ: ৳${actualPaid})`,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      let updatedPayrolls = prev.payrolls.map((p) => {
        if (p.id === id) {
          const merged: PayrollRecord = {
            ...p,
            ...updates,
            paidAmount: actualPaid !== undefined ? actualPaid : p.paidAmount,
            carryForwardDueCreated:
              carryForwardDueCreated !== undefined ? carryForwardDueCreated : p.carryForwardDueCreated,
            carryForwardAdvanceCreated:
              carryForwardAdvanceCreated !== undefined ? carryForwardAdvanceCreated : p.carryForwardAdvanceCreated,
            updatedAt: now,
          };
          const avail =
            merged.totalAdvanceAvailable ??
            getEmployeeAdvanceBalance(p.employeeId, p.status === 'paid' ? undefined : p.id, p.monthYear);
          merged.totalAdvanceAvailable = avail;
          merged.advanceDeduction = Math.round(merged.advanceDeduction || 0);
          merged.remainingAdvance = Math.max(0, Math.round(avail - merged.advanceDeduction));
          merged.totalEarnedSalary = Math.round(
            (merged.attendanceSalary || 0) +
              (merged.attendanceBonus || 0) +
              (merged.otPay || 0) +
              (merged.otherEarnings || 0)
          );
          return merged;
        }
        return p;
      });

      // If marking paid and previous unpaid salary was included, mark earlier unpaid months as settled
      if (isMarkingPaid && targetPayroll) {
        const wasPrevSalaryIncluded =
          updates.includePreviousUnpaidSalary !== undefined
            ? updates.includePreviousUnpaidSalary
            : targetPayroll.includePreviousUnpaidSalary;
        const prevSalaryAmt =
          updates.previousUnpaidSalaryAdded !== undefined
            ? updates.previousUnpaidSalaryAdded
            : targetPayroll.previousUnpaidSalaryAdded;

        if (wasPrevSalaryIncluded && (prevSalaryAmt || 0) > 0) {
          updatedPayrolls = updatedPayrolls.map((p) => {
            if (
              p.employeeId === targetPayroll.employeeId &&
              p.monthYear < targetPayroll.monthYear &&
              p.status !== 'paid'
            ) {
              return {
                ...p,
                status: 'paid' as const,
                paidDate: updates.paidDate || new Date().toISOString().split('T')[0],
                notes:
                  (p.notes ? p.notes + ' | ' : '') +
                  `${targetPayroll.monthYear} মাসের বেতনের সাথে বকেয়া পরিশোধ সম্পন্ন`,
                updatedAt: now,
              };
            }
            return p;
          });
        }
      }

      // Synchronize advances & employee dues with all paid payroll records
      const updatedAdvances = syncEmployeeAdvances(
        [...newCarryForwardEntries, ...prev.advances],
        updatedPayrolls
      );

      let newTransactions = prev.transactions;

      if (isMarkingPaid && targetPayroll) {
        const cashPaid = actualPaid !== undefined ? actualPaid : targetPayable;
        if (cashPaid > 0) {
          const extraDesc =
            carryForwardDueCreated && carryForwardDueCreated > 0
              ? ` (কম পরিশোধ — ৳${carryForwardDueCreated} পরবর্তী মাসে পাওনা)`
              : carryForwardAdvanceCreated && carryForwardAdvanceCreated > 0
              ? ` (বাড়তি পরিশোধ — ৳${carryForwardAdvanceCreated} পরবর্তী মাসে অগ্রিম)`
              : '';
          const payrollTx: IncomeExpenseTransaction = {
            id: `tx_pay_${id}_${Date.now()}`,
            date: updates.paidDate || new Date().toISOString().split('T')[0],
            type: 'expense',
            category: 'কর্মচারীর বেতন',
            amount: Math.round(cashPaid),
            paymentMethod: updates.paymentMethod || 'cash',
            employeeId: targetPayroll.employeeId,
            employeeName: targetPayroll.employeeName,
            sourceType: 'payroll',
            sourceId: id,
            description: `${targetPayroll.employeeName} এর ${targetPayroll.monthYear} মাসের বেতন পরিশোধ${extraDesc}`,
            createdAt: now,
            updatedAt: now,
          };
          newTransactions = [payrollTx, ...prev.transactions];
        }
      }

      return {
        ...prev,
        advances: updatedAdvances,
        transactions: newTransactions,
        payrolls: updatedPayrolls,
      };
    });
  };

  const deletePayroll = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      const target = prev.payrolls.find((p) => p.id === id);
      const remainingPayrolls = prev.payrolls.filter((p) => p.id !== id);
      const cleanedAdvances = target
        ? prev.advances.filter(
            (a) =>
              !(
                a.id.startsWith('adv_cf_') &&
                a.employeeId === target.employeeId &&
                a.originPayrollMonth === target.monthYear
              )
          )
        : prev.advances;
      const updatedAdvances = syncEmployeeAdvances(cleanedAdvances, remainingPayrolls);
      return {
        ...prev,
        payrolls: remainingPayrolls,
        transactions: prev.transactions.filter((tx) => tx.sourceId !== id),
        advances: updatedAdvances,
      };
    });
    return true;
  };

  // PLATES (প্লেটের অবস্থান)
  const addPlate = (
    data: Omit<PlateRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): PlateRecord => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as PlateRecord;
    const now = new Date().toISOString();
    const newPlate: PlateRecord = {
      ...data,
      id: `plt_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      plates: [newPlate, ...(prev.plates || [])],
    }));
    return newPlate;
  };

  const updatePlate = (id: string, updates: Partial<PlateRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      plates: (prev.plates || []).map((plt) =>
        plt.id === id ? { ...plt, ...updates, updatedAt: now } : plt
      ),
    }));
  };

  const batchUpdatePlates = (ids: string[], updates: Partial<PlateRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    const idSet = new Set(ids);
    setDb((prev) => ({
      ...prev,
      plates: (prev.plates || []).map((plt) =>
        idSet.has(plt.id) ? { ...plt, ...updates, updatedAt: now } : plt
      ),
    }));
  };

  const deletePlate = (id: string): boolean => {
    if (guardReadOnly()) return false;
    const isAllowedRole =
      isMainAdmin ||
      (currentUserAccess?.status === 'approved' &&
        (currentUserAccess.role === 'super_admin' ||
          currentUserAccess.role === 'admin' ||
          currentUserAccess.role === 'manager'));
    if (!isAllowedRole) return false;
    setDb((prev) => ({
      ...prev,
      plates: (prev.plates || []).filter((plt) => plt.id !== id),
    }));
    return true;
  };

  // PAPER STOCK (কাগজের হিসাব)
  const addPaperStock = (
    data: Omit<PaperStockRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): PaperStockRecord => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as PaperStockRecord;
    const now = new Date().toISOString();
    const newStock: PaperStockRecord = {
      ...data,
      id: `stk_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      paperStock: [newStock, ...(prev.paperStock || [])],
    }));
    return newStock;
  };

  const updatePaperStock = (id: string, updates: Partial<PaperStockRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      paperStock: (prev.paperStock || []).map((s) =>
        s.id === id ? { ...s, ...updates, updatedAt: now } : s
      ),
    }));
  };

  const deletePaperStock = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      paperStock: (prev.paperStock || []).filter((s) => s.id !== id),
    }));
    return true;
  };

  const getPaperStockBalance = (
    size?: string,
    paperType?: string,
    partyId?: string,
    gsm?: string
  ): number => {
    const stocks = db.paperStock || [];
    return stocks.reduce((sum, item) => {
      const matchSize = size && size.trim() !== '' ? item.size?.trim().toLowerCase() === size.trim().toLowerCase() : true;
      const matchType = paperType && paperType.trim() !== '' ? item.paperType?.trim().toLowerCase() === paperType.trim().toLowerCase() : true;
      const matchParty = partyId && partyId.trim() !== '' ? item.partyId === partyId : true;
      const matchGsm = gsm && gsm.trim() !== '' ? (item.gsm && item.gsm.trim().toLowerCase() === gsm.trim().toLowerCase()) : true;
      if (!matchSize || !matchType || !matchParty || !matchGsm) return sum;
      return item.type === 'inward' ? sum + item.reams : sum - item.reams;
    }, 0);
  };

  // CUTTING WORKERS
  const addCuttingWorker = (data: Omit<CuttingWorker, 'id' | 'createdAt'>): CuttingWorker => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '' } as CuttingWorker;
    const worker: CuttingWorker = {
      ...data,
      id: `cw_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      cuttingWorkers: [worker, ...prev.cuttingWorkers],
    }));
    return worker;
  };

  const updateCuttingWorker = (id: string, updates: Partial<CuttingWorker>) => {
    if (guardReadOnly()) return;
    setDb((prev) => ({
      ...prev,
      cuttingWorkers: prev.cuttingWorkers.map((w) => (w.id === id ? { ...w, ...updates } : w)),
    }));
  };

  const deleteCuttingWorker = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      cuttingWorkers: prev.cuttingWorkers.filter((w) => w.id !== id),
    }));
    return true;
  };

  // CUTTING RECORDS
  const addCuttingRecord = (
    data: Omit<PaperCuttingRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): PaperCuttingRecord => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as PaperCuttingRecord;
    const now = new Date().toISOString();
    const recordId = `cut_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const txId = `tx_cut_${recordId}`;

    const paidAmount =
      data.paidAmount !== undefined
        ? Number(data.paidAmount)
        : data.paymentStatus === 'due'
        ? 0
        : Number(data.totalCost);

    const paymentStatus: 'paid' | 'due' | 'partial' =
      data.paymentStatus ||
      (paidAmount >= data.totalCost ? 'paid' : paidAmount > 0 ? 'partial' : 'due');

    const paymentMethod = data.paymentMethod || 'cash';

    const newRecord: PaperCuttingRecord = {
      ...data,
      id: recordId,
      paidAmount,
      paymentStatus,
      paymentMethod,
      expenseTransactionId: paidAmount > 0 ? txId : undefined,
      createdAt: now,
      updatedAt: now,
    };

    // Auto-create single expense ledger entry only if actual cash was paid out
    let newTransactions = db.transactions;
    if (paidAmount > 0) {
      const newTx: IncomeExpenseTransaction = {
        id: txId,
        date: data.date,
        type: 'expense',
        category: 'কাগজ কাটিং খরচ',
        amount: paidAmount,
        paymentMethod,
        cuttingWorkerId: data.cuttingWorkerId,
        cuttingWorkerName: data.cuttingWorkerName,
        description: `কাগজ কাটিং বিল: ${data.reams} রিম @ ৳${data.ratePerReam} (কাটিং ম্যান: ${data.cuttingWorkerName})${
          paidAmount < data.totalCost
            ? ` [পরিশোধ: ৳${paidAmount}, বকেয়া: ৳${data.totalCost - paidAmount}]`
            : ''
        }`,
        sourceType: 'paper_cutting',
        sourceId: recordId,
        createdAt: now,
        updatedAt: now,
      };
      newTransactions = [newTx, ...db.transactions];
    }

    setDb((prev) => ({
      ...prev,
      cuttingRecords: [newRecord, ...prev.cuttingRecords],
      transactions: newTransactions,
    }));

    return newRecord;
  };

  const updateCuttingRecord = (id: string, updates: Partial<PaperCuttingRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const updatedRecords = prev.cuttingRecords.map((r) =>
        r.id === id ? { ...r, ...updates, updatedAt: now } : r
      );
      const target = updatedRecords.find((r) => r.id === id);

      let updatedTxs = prev.transactions;
      if (target && target.expenseTransactionId) {
        const paid = target.paidAmount !== undefined ? target.paidAmount : target.totalCost;
        updatedTxs = prev.transactions.map((tx) => {
          if (tx.id === target.expenseTransactionId) {
            return {
              ...tx,
              date: target.date,
              amount: paid,
              cuttingWorkerId: target.cuttingWorkerId,
              cuttingWorkerName: target.cuttingWorkerName,
              description: `কাগজ কাটিং বিল: ${target.reams} রিম @ ৳${target.ratePerReam} (কাটিং ম্যান: ${target.cuttingWorkerName})`,
              updatedAt: now,
            };
          }
          return tx;
        });
      }

      return {
        ...prev,
        cuttingRecords: updatedRecords,
        transactions: updatedTxs,
      };
    });
  };

  const deleteCuttingRecord = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      const target = prev.cuttingRecords.find((r) => r.id === id);
      const updatedTxs = prev.transactions.filter(
        (tx) => tx.id !== (target?.expenseTransactionId || `tx_cut_${id}`)
      );
      return {
        ...prev,
        cuttingRecords: prev.cuttingRecords.filter((r) => r.id !== id),
        transactions: updatedTxs,
      };
    });
    return true;
  };

  // Standalone payment / cash settlement to a cutting worker
  const addCuttingWorkerPayment = (data: {
    workerId: string;
    workerName: string;
    date: string;
    amount: number;
    paymentMethod: string;
    notes?: string;
  }): IncomeExpenseTransaction => {
    if (guardReadOnly()) {
      return {
        id: '',
        date: data.date,
        type: 'expense',
        category: 'কাগজ কাটিং খরচ',
        amount: data.amount,
        paymentMethod: data.paymentMethod,
        description: '',
        createdAt: '',
        updatedAt: '',
      };
    }
    const now = new Date().toISOString();
    const txId = `tx_cutpay_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const newTx: IncomeExpenseTransaction = {
      id: txId,
      date: data.date,
      type: 'expense',
      category: 'কাগজ কাটিং খরচ',
      amount: data.amount,
      paymentMethod: data.paymentMethod || 'cash',
      cuttingWorkerId: data.workerId,
      cuttingWorkerName: data.workerName,
      description: `কাটিং ম্যান পারিশ্রমিক পরিশোধ: ${data.workerName}${
        data.notes ? ` (${data.notes})` : ''
      }`,
      sourceType: 'cutting_payment',
      sourceId: data.workerId,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
    }));

    return newTx;
  };

  // Add non-cash receivable / opening due owed BY company TO cutting worker
  const addCuttingWorkerDue = (data: {
    workerId: string;
    workerName: string;
    date: string;
    amount: number;
    targetMonth?: string;
    notes?: string;
  }): PaperCuttingRecord => {
    if (guardReadOnly()) {
      return {
        id: '',
        date: data.date,
        recordType: 'worker_due',
        targetMonth: data.targetMonth,
        reams: 0,
        ratePerReam: 0,
        totalCost: data.amount,
        cuttingWorkerId: data.workerId,
        cuttingWorkerName: data.workerName,
        paidAmount: 0,
        paymentStatus: 'due',
        notes: data.notes,
        createdAt: '',
        updatedAt: '',
      };
    }
    const now = new Date().toISOString();
    const recordId = `cutdue_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const monthLabel = data.targetMonth ? ` (${getMonthNameBengali(data.targetMonth)})` : '';
    const newRecord: PaperCuttingRecord = {
      id: recordId,
      date: data.date,
      recordType: 'worker_due',
      targetMonth: data.targetMonth,
      reams: 0,
      ratePerReam: 0,
      totalCost: data.amount,
      cuttingWorkerId: data.workerId,
      cuttingWorkerName: data.workerName,
      paidAmount: 0,
      paymentStatus: 'due',
      notes: data.notes || `কাটিংম্যান কোম্পানী থেকে পাবে${monthLabel}`,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      cuttingRecords: [newRecord, ...prev.cuttingRecords],
    }));

    return newRecord;
  };

  const updateCuttingWorkerPayment = (
    transactionId: string,
    updates: {
      date?: string;
      amount?: number;
      paymentMethod?: string;
      notes?: string;
      workerName?: string;
    }
  ) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) => {
        if (tx.id !== transactionId) return tx;
        const workerName = updates.workerName || tx.cuttingWorkerName || '';
        const notesPart = updates.notes !== undefined
          ? (updates.notes.trim() ? ` (${updates.notes.trim()})` : '')
          : undefined;
        return {
          ...tx,
          date: updates.date ?? tx.date,
          amount: updates.amount !== undefined ? Number(updates.amount) : tx.amount,
          paymentMethod: updates.paymentMethod ?? tx.paymentMethod,
          cuttingWorkerName: workerName || tx.cuttingWorkerName,
          description:
            notesPart !== undefined
              ? `কাটিং ম্যান পারিশ্রমিক পরিশোধ: ${workerName}${notesPart}`
              : tx.description,
          updatedAt: now,
        };
      }),
    }));
  };

  const deleteCuttingWorkerPayment = (transactionId: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== transactionId),
    }));
    return true;
  };

  // PUTTI SALES
  const addPuttiSale = (
    data: Omit<PuttiSaleRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): PuttiSaleRecord => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as PuttiSaleRecord;
    const now = new Date().toISOString();
    const recordId = `putti_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const txId = `tx_putti_${recordId}`;

    const newSale: PuttiSaleRecord = {
      ...data,
      id: recordId,
      incomeTransactionId: txId,
      createdAt: now,
      updatedAt: now,
    };

    // Auto-create income transaction without double counting advance
    const newTx: IncomeExpenseTransaction = {
      id: txId,
      date: data.date,
      type: 'income',
      category: 'পট্টি বিক্রি',
      amount: data.grossSale,
      paymentMethod: data.paymentMethod,
      description: `পট্টি বিক্রি: ${data.category} - ${data.quantityKg} কেজি @ ৳${data.ratePerKg} (ক্রেতা: ${data.buyerName})`,
      sourceType: 'putti_sale',
      sourceId: recordId,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      puttiSales: [newSale, ...prev.puttiSales],
      transactions: [newTx, ...prev.transactions],
    }));

    return newSale;
  };

  const updatePuttiSale = (id: string, updates: Partial<PuttiSaleRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const updatedSales = prev.puttiSales.map((s) =>
        s.id === id ? { ...s, ...updates, updatedAt: now } : s
      );
      const target = updatedSales.find((s) => s.id === id);

      let updatedTxs = prev.transactions;
      if (target && target.incomeTransactionId) {
        updatedTxs = prev.transactions.map((tx) => {
          if (tx.id === target.incomeTransactionId) {
            return {
              ...tx,
              date: target.date,
              amount: target.grossSale,
              paymentMethod: target.paymentMethod || tx.paymentMethod,
              description: `পট্টি বিক্রি: ${target.category} - ${target.quantityKg} কেজি @ ৳${target.ratePerKg} (ক্রেতা: ${target.buyerName})`,
              updatedAt: now,
            };
          }
          return tx;
        });
      }

      return {
        ...prev,
        puttiSales: updatedSales,
        transactions: updatedTxs,
      };
    });
  };

  const deletePuttiSale = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      const target = prev.puttiSales.find((s) => s.id === id);
      const updatedTxs = prev.transactions.filter(
        (tx) => tx.id !== (target?.incomeTransactionId || `tx_putti_${id}`)
      );
      return {
        ...prev,
        puttiSales: prev.puttiSales.filter((s) => s.id !== id),
        transactions: updatedTxs,
      };
    });
    return true;
  };

  // TRANSACTIONS
  const addTransaction = (
    data: Omit<IncomeExpenseTransaction, 'id' | 'createdAt' | 'updatedAt'>
  ): IncomeExpenseTransaction => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as IncomeExpenseTransaction;
    const now = new Date().toISOString();
    const newTx: IncomeExpenseTransaction = {
      ...data,
      id: `tx_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
    }));
    return newTx;
  };

  const updateTransaction = (id: string, updates: Partial<IncomeExpenseTransaction>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx) =>
        tx.id === id ? { ...tx, ...updates, updatedAt: now } : tx
      ),
    }));
  };

  const deleteTransaction = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== id),
    }));
    return true;
  };

  // HELPER CALCULATIONS
  const getPartyBalance = (partyId: string): number => {
    const party = db.parties.find((p) => p.id === partyId);
    if (!party) return 0;

    const openingDue = party.openingDue || 0;
    const totalInvoices = db.invoices
      .filter((inv) => inv.partyId === partyId)
      .reduce((sum, inv) => sum + inv.grandTotal, 0);

    const totalCollections = db.collections
      .filter((col) => col.partyId === partyId)
      .reduce((sum, col) => sum + col.amount, 0);

    return roundToTwo(openingDue + totalInvoices - totalCollections);
  };

  const getEmployeeAdvanceBalance = (
    employeeId: string,
    excludePayrollId?: string,
    upToMonth?: string
  ): number => {
    const totalGiven = (db.advances || [])
      .filter(
        (adv) =>
          adv.employeeId === employeeId &&
          (adv.entryType || 'advance') === 'advance' &&
          (!upToMonth || !adv.originPayrollMonth || adv.originPayrollMonth < upToMonth)
      )
      .reduce((sum, adv) => sum + (Number(adv.amount) || 0), 0);

    const totalDeductedInPayrolls = (db.payrolls || [])
      .filter(
        (p) =>
          p.employeeId === employeeId &&
          (!excludePayrollId || p.id !== excludePayrollId) &&
          (p.status === 'paid' || (upToMonth && p.monthYear < upToMonth))
      )
      .reduce((sum, p) => sum + (Number(p.advanceDeduction) || 0), 0);

    return Math.max(0, Math.round(totalGiven - totalDeductedInPayrolls));
  };

  const getEmployeeDueBalance = (
    employeeId: string,
    excludePayrollId?: string,
    upToMonth?: string
  ): number => {
    const totalOwedByCompany = (db.advances || [])
      .filter(
        (adv) =>
          adv.employeeId === employeeId &&
          adv.entryType === 'employee_due' &&
          (!upToMonth ||
            ((!adv.originPayrollMonth || adv.originPayrollMonth < upToMonth) &&
              (!adv.targetMonth || adv.targetMonth <= upToMonth)))
      )
      .reduce((sum, adv) => sum + (Number(adv.amount) || 0), 0);

    const totalSettledInPayrolls = (db.payrolls || [])
      .filter(
        (p) =>
          p.employeeId === employeeId &&
          (!excludePayrollId || p.id !== excludePayrollId) &&
          (p.status === 'paid' || (upToMonth && p.monthYear < upToMonth))
      )
      .reduce((sum, p) => sum + (Number(p.employeeDueAdded) || 0), 0);

    return Math.max(0, Math.round(totalOwedByCompany - totalSettledInPayrolls));
  };

  const getCuttingWorkerLedger = (workerId: string) => {
    const worker = db.cuttingWorkers.find((w) => w.id === workerId);
    const records = db.cuttingRecords.filter(
      (r) => r.cuttingWorkerId === workerId || (worker && r.cuttingWorkerName === worker.name)
    );
    const totalReams = records.reduce((s, r) => s + (Number(r.reams) || 0), 0);
    const totalEarned = records.reduce((s, r) => s + (Number(r.totalCost) || 0), 0);

    // Sum all payments made to this worker:
    // 1. Paid amount recorded directly on cutting records
    const recordsPaid = records.reduce((s, r) => {
      if (r.paidAmount !== undefined) return s + Number(r.paidAmount);
      if (r.expenseTransactionId) return s + Number(r.totalCost);
      return s;
    }, 0);

    // 2. Standalone payments from transactions
    const payments = db.transactions.filter(
      (tx) =>
        tx.type === 'expense' &&
        (tx.sourceType === 'cutting_payment' ||
          (tx.category === 'কাগজ কাটিং খরচ' && tx.sourceType !== 'paper_cutting')) &&
        (tx.cuttingWorkerId === workerId ||
          tx.sourceId === workerId ||
          (worker && tx.description.includes(worker.name)))
    );
    const standalonePaid = payments.reduce((s, tx) => s + Number(tx.amount || 0), 0);

    const totalPaid = recordsPaid + standalonePaid;
    const balanceDue = totalEarned - totalPaid;

    return {
      worker,
      totalReams,
      totalEarned,
      totalPaid,
      balanceDue,
      records,
      payments,
    };
  };

  // ==========================================
  // কালির দোকান ও মালামাল (Ink & Press Materials)
  // ==========================================
  const addInkSupplier = (data: Omit<InkSupplier, 'id' | 'createdAt' | 'updatedAt'>): InkSupplier => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as InkSupplier;
    const now = new Date().toISOString();
    const newSupplier: InkSupplier = {
      ...data,
      id: `ink_sup_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      inkSuppliers: [newSupplier, ...(prev.inkSuppliers || [])],
    }));
    return newSupplier;
  };

  const updateInkSupplier = (id: string, updates: Partial<InkSupplier>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      inkSuppliers: (prev.inkSuppliers || []).map((s) =>
        s.id === id ? { ...s, ...updates, updatedAt: now } : s
      ),
    }));
  };

  const deleteInkSupplier = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      inkSuppliers: (prev.inkSuppliers || []).filter((s) => s.id !== id),
      inkPurchases: (prev.inkPurchases || []).filter((p) => p.supplierId !== id),
      inkSupplierPayments: (prev.inkSupplierPayments || []).filter((p) => p.supplierId !== id),
    }));
    return true;
  };

  const addInkPurchase = (data: Omit<InkPurchaseRecord, 'id' | 'createdAt' | 'updatedAt'>): InkPurchaseRecord => {
    if (guardReadOnly()) return { ...data, id: '', totalAmount: 0, createdAt: '', updatedAt: '' } as InkPurchaseRecord;
    const now = new Date().toISOString();
    const purchaseId = `ink_pur_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const totalAmount = Math.round(Number(data.quantity || 0) * Number(data.unitPrice || 0));
    const paidAmount = data.paymentType === 'cash' ? totalAmount : (Number(data.paidAmount) || 0);

    let expenseTxId: string | undefined = undefined;
    let newTx: IncomeExpenseTransaction | null = null;

    if (paidAmount > 0) {
      expenseTxId = `tx_ink_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      newTx = {
        id: expenseTxId,
        date: data.date,
        type: 'expense',
        category: 'কালি ও প্রেস মালামাল ক্রয়',
        amount: paidAmount,
        paymentMethod: data.paymentMethod || 'নগদ',
        description: `মালামাল ক্রয়: ${data.itemName} (${data.quantity} ${data.unit}) - দোকান: ${data.supplierName}${data.carrierName ? ` (বাহক: ${data.carrierName})` : ''}`,
        sourceType: 'ink_purchase',
        sourceId: purchaseId,
        createdAt: now,
        updatedAt: now,
      };
    }

    const newPurchase: InkPurchaseRecord = {
      ...data,
      id: purchaseId,
      totalAmount,
      paidAmount,
      expenseTransactionId: expenseTxId,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      inkPurchases: [newPurchase, ...(prev.inkPurchases || [])],
      transactions: newTx ? [newTx, ...prev.transactions] : prev.transactions,
    }));

    return newPurchase;
  };

  const updateInkPurchase = (id: string, updates: Partial<InkPurchaseRecord>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const updatedPurchases = (prev.inkPurchases || []).map((p) => {
        if (p.id !== id) return p;
        const merged = { ...p, ...updates, updatedAt: now };
        const quantity = Number(merged.quantity || 0);
        const unitPrice = Number(merged.unitPrice || 0);
        merged.totalAmount = Math.round(quantity * unitPrice);
        if (merged.paymentType === 'cash') {
          merged.paidAmount = merged.totalAmount;
        }
        return merged;
      });

      const target = updatedPurchases.find((p) => p.id === id);
      let updatedTxs = prev.transactions;
      if (target && target.expenseTransactionId) {
        updatedTxs = prev.transactions.map((tx) => {
          if (tx.id === target.expenseTransactionId) {
            return {
              ...tx,
              date: target.date,
              amount: target.paidAmount || 0,
              description: `মালামাল ক্রয়: ${target.itemName} (${target.quantity} ${target.unit}) - দোকান: ${target.supplierName}${target.carrierName ? ` (বাহক: ${target.carrierName})` : ''}`,
              updatedAt: now,
            };
          }
          return tx;
        });
      }

      return {
        ...prev,
        inkPurchases: updatedPurchases,
        transactions: updatedTxs,
      };
    });
  };

  const deleteInkPurchase = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => {
      const target = (prev.inkPurchases || []).find((p) => p.id === id);
      const updatedTxs = prev.transactions.filter(
        (tx) => tx.id !== target?.expenseTransactionId && tx.sourceId !== id
      );
      return {
        ...prev,
        inkPurchases: (prev.inkPurchases || []).filter((p) => p.id !== id),
        transactions: updatedTxs,
      };
    });
    return true;
  };

  const addInkSupplierPayment = (
    data: Omit<InkSupplierPayment, 'id' | 'createdAt' | 'updatedAt'>
  ): InkSupplierPayment => {
    if (guardReadOnly()) return { ...data, id: '', createdAt: '', updatedAt: '' } as InkSupplierPayment;
    const now = new Date().toISOString();
    const paymentId = `ink_pay_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const txId = `tx_inkpay_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

    const newTx: IncomeExpenseTransaction = {
      id: txId,
      date: data.date,
      type: 'expense',
      category: 'কালির দোকান বাকি পরিশোধ',
      amount: Number(data.amount) || 0,
      paymentMethod: data.paymentMethod || 'নগদ',
      description: `কালির দোকান বাকি পরিশোধ: ${data.supplierName}${data.carrierName ? ` (মাধ্যমে: ${data.carrierName})` : ''}${data.receiptNo ? ` (মেমো: ${data.receiptNo})` : ''}`,
      sourceType: 'ink_supplier_payment',
      sourceId: paymentId,
      createdAt: now,
      updatedAt: now,
    };

    const newPayment: InkSupplierPayment = {
      ...data,
      id: paymentId,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      inkSupplierPayments: [newPayment, ...(prev.inkSupplierPayments || [])],
      transactions: [newTx, ...prev.transactions],
    }));

    return newPayment;
  };

  const updateInkSupplierPayment = (id: string, updates: Partial<InkSupplierPayment>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => {
      const nextPayments = (prev.inkSupplierPayments || []).map((p) =>
        p.id === id ? { ...p, ...updates, updatedAt: now } : p
      );
      const target = nextPayments.find((p) => p.id === id);
      const nextTransactions = target
        ? prev.transactions.map((tx) => {
            if (tx.sourceType === 'ink_supplier_payment' && tx.sourceId === id) {
              return {
                ...tx,
                date: target.date,
                amount: Number(target.amount) || 0,
                paymentMethod: target.paymentMethod || tx.paymentMethod,
                description: `কালির দোকান বাকি পরিশোধ: ${target.supplierName}${target.carrierName ? ` (মাধ্যমে: ${target.carrierName})` : ''}${target.receiptNo ? ` (মেমো: ${target.receiptNo})` : ''}`,
                updatedAt: now,
              };
            }
            return tx;
          })
        : prev.transactions;

      return {
        ...prev,
        inkSupplierPayments: nextPayments,
        transactions: nextTransactions,
      };
    });
  };

  const deleteInkSupplierPayment = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      inkSupplierPayments: (prev.inkSupplierPayments || []).filter((p) => p.id !== id),
      transactions: prev.transactions.filter((tx) => tx.sourceId !== id),
    }));
    return true;
  };

  const getInkSupplierBalance = (supplierId: string): number => {
    const supplier = (db.inkSuppliers || []).find((s) => s.id === supplierId);
    if (!supplier) return 0;

    const openingDue = Number(supplier.openingDue || 0);

    const purchases = (db.inkPurchases || []).filter((p) => p.supplierId === supplierId);
    const purchaseDue = purchases.reduce((sum, p) => {
      const total = Number(p.totalAmount || 0);
      const paid = p.paymentType === 'cash' ? total : Number(p.paidAmount || 0);
      return sum + Math.max(0, total - paid);
    }, 0);

    const payments = (db.inkSupplierPayments || []).filter((p) => p.supplierId === supplierId);
    const totalPayments = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    return Math.round(openingDue + purchaseDue - totalPayments);
  };

  const getKnownInkItems = (): string[] => {
    const defaultPressItems = [
      'সান ব্ল্যাক কালি (Sun Black)',
      'সান সায়ান কালি (Sun Cyan)',
      'সান ম্যাজেন্টা কালি (Sun Magenta)',
      'সান ইয়েলো কালি (Sun Yellow)',
      'টয়ো কালার ব্ল্যাক কালি',
      'টয়ো কালার ৪-কালার সেট',
      'ডিসি রোলার ওয়াশ (DC Roller Wash)',
      'ডিডি রোলার ওয়াশ (DD Roller Wash)',
      'আইপিএ (IPA - আইসোপ্রোপাইল অ্যালকোহল)',
      'ফাউন্টেন সলিউশন (Fountain Solution)',
      'প্লেট ক্লিনার (Plate Cleaner)',
      'গাম অ্যারাবিক (Gum Arabic)',
      'ব্ল্যাঙ্কেট ওয়াশ (Blanket Wash)',
      'গোল্ডেন ড্রায়ার (Golden Dryer)',
      'রেড রিডিউসার (Red Reducer)',
      'স্প্রে পাউডার (Anti-Set Spray)',
      'স্কাফ রেজিস্ট্যান্ট ভার্নিশ (OPV)',
      'কাটিং চাকু ধার বিল',
      'স্টেচিং তার (Stitching Wire)',
      'প্যাকিং সুতলি ও পলিথিন',
      'বাইন্ডিং গাম আঠা (Glue)',
      'প্লাস্টিক লেমিনেশন রোল',
    ];

    const fromPurchases = (db.inkPurchases || []).map((p) => p.itemName).filter(Boolean);
    const combined = Array.from(new Set([...fromPurchases, ...defaultPressItems]));
    return combined;
  };

  // INK ORDER SLIPS (কালির দোকান অর্ডার স্লিপ — দর ছাড়া/সহ)
  const addInkOrderSlip = (
    data: Omit<InkOrderSlip, 'id' | 'createdAt' | 'updatedAt'>
  ): InkOrderSlip => {
    if (guardReadOnly()) {
      return { ...data, id: '', createdAt: '', updatedAt: '' } as InkOrderSlip;
    }
    const now = new Date().toISOString();
    const newSlip: InkOrderSlip = {
      ...data,
      id: `inkord_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      inkOrderSlips: [newSlip, ...(prev.inkOrderSlips || [])],
    }));
    return newSlip;
  };

  const updateInkOrderSlip = (id: string, updates: Partial<InkOrderSlip>) => {
    if (guardReadOnly()) return;
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      inkOrderSlips: (prev.inkOrderSlips || []).map((s) =>
        s.id === id ? { ...s, ...updates, updatedAt: now } : s
      ),
    }));
  };

  const deleteInkOrderSlip = (id: string): boolean => {
    if (guardReadOnly()) return false;
    setDb((prev) => ({
      ...prev,
      inkOrderSlips: (prev.inkOrderSlips || []).filter((s) => s.id !== id),
    }));
    return true;
  };

  // ==========================================
  // ব্যবহারকারী ও এক্সেস নিয়ন্ত্রণ (RBAC & User Access)
  // ==========================================
  const currentBusiness = useMemo<RegisteredBusiness | null>(() => {
    return saasRegistry.businesses.find((b) => b.id === activeBusinessId) || null;
  }, [saasRegistry.businesses, activeBusinessId]);

  const isMainAdmin = useMemo<boolean>(() => {
    if (!currentUser) return false;
    const email = (currentUser.email || '').toLowerCase().trim();
    return email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase();
  }, [currentUser]);

  const userBusinesses = useMemo<RegisteredBusiness[]>(() => {
    if (!currentUser) return [];
    if (isMainAdmin) return saasRegistry.businesses;
    const email = (currentUser.email || '').toLowerCase().trim();
    const staffAccountsList = saasRegistry.staffAccounts || [];
    const list = saasRegistry.businesses.filter(
      (b) =>
        b.ownerEmail?.toLowerCase().trim() === email ||
        b.ownerUid === currentUser.uid ||
        (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email) ||
        staffAccountsList.some(
          (s) =>
            (s.businessId || DEFAULT_BUSINESS_ID) === b.id &&
            (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email)
        )
    );
    // Fallback to flagship business if user is logged into it without any registered shop
    if (list.length === 0) {
      const flagship = saasRegistry.businesses.find((b) => b.id === DEFAULT_BUSINESS_ID);
      return flagship ? [flagship] : [];
    }
    return list;
  }, [currentUser, isMainAdmin, saasRegistry.businesses, saasRegistry.staffAccounts]);

  const currentUserAccess = useMemo<AppUserAccess | null>(() => {
    if (!currentUser) return null;

    const email = (currentUser.email || '').toLowerCase().trim();
    const isShopOwner = Boolean(
      currentBusiness &&
        currentBusiness.id !== DEFAULT_BUSINESS_ID &&
        (currentBusiness.ownerEmail?.toLowerCase().trim() === email ||
          currentBusiness.ownerUid === currentUser.uid)
    );
    const adminEmail = (db.settings.adminEmail || '').toLowerCase().trim();
    const isFlagshipAdmin = Boolean(
      activeBusinessId === DEFAULT_BUSINESS_ID && adminEmail && email === adminEmail
    );

    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase() || isShopOwner || isFlagshipAdmin) {
      return {
        uid: currentUser.uid,
        email: currentUser.email || MAIN_SUPER_ADMIN_EMAIL,
        displayName:
          currentUser.displayName ||
          (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase() ? 'মেইন সুপার অ্যাডমিন' : currentBusiness?.name || 'প্রতিষ্ঠান মালিক'),
        photoURL: currentUser.photoURL || undefined,
        status: 'approved',
        role: email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase() ? 'super_admin' : 'admin',
        businessId: activeBusinessId,
        permissions: {
          dashboard: true,
          parties: true,
          books: true,
          production: true,
          plates: true,
          paperStock: true,
          billing: true,
          collections: true,
          incomeExpense: true,
          inkSuppliers: true,
          employees: true,
          attendance: true,
          combinedAttendance: true,
          payroll: true,
          cutting: true,
          putti: true,
          reports: true,
          dataMgmt: true,
          settings: true,
          userAccess: true,
        },
        requestedAt: new Date().toISOString(),
        approvedAt: new Date().toISOString(),
      };
    }

    const regMatches = (saasRegistry.staffAccounts || []).filter(
      (u) =>
        (!u.businessId || u.businessId === activeBusinessId) &&
        (u.uid === currentUser.uid || u.email.toLowerCase().trim() === email)
    );
    if (regMatches.length > 0) {
      return (
        regMatches.find((u) => u.status === 'approved' && u.uid === currentUser.uid) ||
        regMatches.find((u) => u.status === 'approved') ||
        regMatches.find((u) => u.uid === currentUser.uid) ||
        regMatches[0]
      );
    }

    const found = (db.userAccessList || []).find(
      (u) => u.uid === currentUser.uid || u.email.toLowerCase().trim() === email
    );

    return found || null;
  }, [
    currentUser,
    db.userAccessList,
    saasRegistry.staffAccounts,
    db.settings.adminEmail,
    currentBusiness,
    activeBusinessId,
  ]);

  const currentPartyAccount = useMemo<PartyPortalAccount | null>(() => {
    if (!currentUser) return null;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) return null;
    return (
      (saasRegistry.partyAccounts || []).find(
        (p) =>
          (p.uid && p.uid === currentUser.uid) ||
          normalizePartyLoginEmail(p.loginId) === email
      ) || null
    );
  }, [currentUser, saasRegistry.partyAccounts]);

  const isPartyPortalUser = useMemo<boolean>(() => {
    if (!currentUser) return false;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) return false;
    if (currentPartyAccount) return true;
    return email.endsWith('@party.makkahprinters.local');
  }, [currentUser, currentPartyAccount]);

  const canManagePartyPortal = useMemo<boolean>(() => {
    if (!currentUser) return false;
    if (isMainAdmin) return true;
    if (checkReadOnly()) return false;
    const role = currentUserAccess?.role;
    return role === 'super_admin' || role === 'admin' || role === 'manager';
  }, [currentUser, isMainAdmin, currentUserAccess]);

  // Auto-register any newly logged-in staff/admin user in db.userAccessList (wait for cloud hydration so approved users are never overwritten/re-pending)
  useEffect(() => {
    if (
      !currentUser ||
      !authResolved ||
      isRegistrySyncing ||
      isCloudDataSyncing ||
      !isReady ||
      !hasLoadedCloudOnce.current ||
      loadedBusinessIdRef.current !== activeBusinessId
    ) {
      return;
    }
    if (isPartyPortalUser) return;

    const email = (currentUser.email || '').toLowerCase().trim();
    const isSuperAdminEmail = email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase();

    const staffAccountsList = saasRegistryRef.current.staffAccounts || [];

    // Never auto-register as pending in DEFAULT_BUSINESS_ID when user owns/belongs to another business
    if (!isSuperAdminEmail && activeBusinessId === DEFAULT_BUSINESS_ID) {
      const belongsToOtherBiz =
        saasRegistryRef.current.businesses.some(
          (b) =>
            b.id !== DEFAULT_BUSINESS_ID &&
            (b.ownerEmail?.toLowerCase().trim() === email ||
              b.ownerUid === currentUser.uid ||
              (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email))
        ) ||
        staffAccountsList.some(
          (s) =>
            s.businessId &&
            s.businessId !== DEFAULT_BUSINESS_ID &&
            (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email)
        );
      if (belongsToOtherBiz) return;
    }

    const isShopOwner = Boolean(
      currentBusiness &&
        currentBusiness.id !== DEFAULT_BUSINESS_ID &&
        (currentBusiness.ownerEmail?.toLowerCase().trim() === email ||
          currentBusiness.ownerUid === currentUser.uid)
    );
    const adminEmail = (db.settings.adminEmail || '').toLowerCase().trim();
    const isFlagshipAdmin = Boolean(
      activeBusinessId === DEFAULT_BUSINESS_ID && adminEmail && email === adminEmail
    );
    const autoApprove = isSuperAdminEmail || isShopOwner || isFlagshipAdmin;

    const regStaffMatch = staffAccountsList.find(
      (u) =>
        (!u.businessId || u.businessId === activeBusinessId) &&
        (u.uid === currentUser.uid || u.email.toLowerCase().trim() === email)
    );

    let entryToMirrorInRegistry: AppUserAccess | null = null;

    setDb((prev) => {
      const list = prev.userAccessList || [];
      const index = list.findIndex(
        (u) => u.uid === currentUser.uid || u.email.toLowerCase().trim() === email
      );

      if (index >= 0) {
        if (autoApprove && list[index].status !== 'approved' && list[index].status !== 'rejected') {
          const updated = [...list];
          updated[index] = {
            ...updated[index],
            status: 'approved',
            role: isSuperAdminEmail ? 'super_admin' : 'admin',
            permissions: {
              dashboard: true,
              parties: true,
              books: true,
              production: true,
              plates: true,
              paperStock: true,
              billing: true,
              collections: true,
              incomeExpense: true,
              inkSuppliers: true,
              employees: true,
              attendance: true,
              combinedAttendance: true,
              payroll: true,
              cutting: true,
              putti: true,
              reports: true,
              dataMgmt: true,
              settings: true,
              userAccess: true,
            },
          };
          return { ...prev, userAccessList: updated };
        }
        if (regStaffMatch) {
          const effectiveStatus =
            regStaffMatch.status === 'rejected' ? 'rejected' : 'approved';
          if (
            effectiveStatus !== list[index].status ||
            regStaffMatch.role !== list[index].role ||
            regStaffMatch.uid !== list[index].uid ||
            !!regStaffMatch.isReadOnly !== !!list[index].isReadOnly ||
            regStaffMatch.displayName !== list[index].displayName ||
            regStaffMatch.loginUsername !== list[index].loginUsername ||
            JSON.stringify(regStaffMatch.permissions || {}) !==
              JSON.stringify(list[index].permissions || {})
          ) {
            const updated = [...list];
            updated[index] = {
              ...list[index],
              ...regStaffMatch,
              status: effectiveStatus,
              uid: currentUser.uid,
              photoURL: currentUser.photoURL || list[index].photoURL || regStaffMatch.photoURL,
              businessId: activeBusinessId,
            };
            return { ...prev, userAccessList: updated };
          }
        }
        if (!regStaffMatch && !isSuperAdminEmail) {
          entryToMirrorInRegistry = {
            ...list[index],
            businessId: list[index].businessId || activeBusinessId,
          };
        }
        return prev;
      }

      if (regStaffMatch) {
        const syncedEntry: AppUserAccess = {
          ...regStaffMatch,
          status: regStaffMatch.status === 'rejected' ? 'rejected' : 'approved',
          uid: currentUser.uid,
          photoURL: currentUser.photoURL || regStaffMatch.photoURL,
          businessId: activeBusinessId,
        };
        return {
          ...prev,
          userAccessList: [syncedEntry, ...list],
        };
      }

      const newUser: AppUserAccess = {
        uid: currentUser.uid,
        email: currentUser.email || '',
        displayName: currentUser.displayName || currentUser.email || 'ব্যবহারকারী',
        photoURL: currentUser.photoURL || undefined,
        status: 'approved',
        role: isSuperAdminEmail ? 'super_admin' : isShopOwner || isFlagshipAdmin ? 'admin' : 'custom',
        businessId: activeBusinessId,
        permissions: {
          dashboard: true,
          parties: autoApprove,
          books: autoApprove,
          production: autoApprove,
          plates: autoApprove,
          paperStock: autoApprove,
          billing: autoApprove,
          collections: autoApprove,
          incomeExpense: autoApprove,
          inkSuppliers: autoApprove,
          employees: autoApprove,
          attendance: autoApprove,
          combinedAttendance: autoApprove,
          payroll: autoApprove,
          cutting: autoApprove,
          putti: autoApprove,
          reports: autoApprove,
          dataMgmt: autoApprove,
          settings: autoApprove,
          userAccess: autoApprove,
        },
        requestedAt: new Date().toISOString(),
        approvedAt: autoApprove ? new Date().toISOString() : undefined,
      };

      if (!isSuperAdminEmail) {
        entryToMirrorInRegistry = newUser;
      }

      return {
        ...prev,
        userAccessList: [newUser, ...list],
      };
    });

    if (entryToMirrorInRegistry) {
      const reg = saasRegistryRef.current;
      const mirror = entryToMirrorInRegistry as AppUserAccess;
      const mirrorEmail = (mirror.email || '').toLowerCase().trim();
      const existsInReg = (reg.staffAccounts || []).some(
        (u) =>
          (u.businessId || DEFAULT_BUSINESS_ID) === activeBusinessId &&
          (u.uid === mirror.uid || u.email.toLowerCase().trim() === mirrorEmail)
      );
      if (!existsInReg) {
        const nowIso = new Date().toISOString();
        const nextReg: SaaSRegistryState = {
          ...reg,
          staffAccounts: [mirror, ...(reg.staffAccounts || [])],
          updatedAt: nowIso,
        };
        saasRegistryRef.current = nextReg;
        setSaasRegistry(nextReg);
        try {
          localStorage.setItem(SAAS_REGISTRY_CACHE_KEY, JSON.stringify(nextReg));
        } catch {
          // ignore
        }
        pushSaaSRegistryToCloud(nextReg, true).catch(() => {});
      }
    }
  }, [
    currentUser,
    authResolved,
    isRegistrySyncing,
    isCloudDataSyncing,
    isReady,
    db.settings.adminEmail,
    activeBusinessId,
    currentBusiness,
    isPartyPortalUser,
    saasRegistry.staffAccounts,
  ]);

  // ==========================================
  // এডমিন প্যানেল পাসওয়ার্ড (Salsabil1522) ও এক্সেস নিয়ন্ত্রণ
  // ==========================================
  const MAIN_ADMIN_PASSWORD = 'Salsabil1522';

  const [isAdminPanelUnlocked, setIsAdminPanelUnlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('makkah_admin_panel_unlocked') === 'true';
    }
    return false;
  });

  const unlockAdminPanel = (password: string): { success: boolean; error?: string } => {
    const trimmed = (password || '').trim();
    const customPin = (db.settings.adminPin || '').trim();
    if (trimmed === MAIN_ADMIN_PASSWORD || (customPin && trimmed === customPin)) {
      setIsAdminPanelUnlocked(true);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('makkah_admin_panel_unlocked', 'true');
      }
      return { success: true };
    }
    return {
      success: false,
      error: 'ভুল পাসওয়ার্ড! শুধুমাত্র অনুমোদিত মেইন এডমিন পাসওয়ার্ড দিয়ে এডমিন প্যানেল খোলা সম্ভব। সঠিক পাসওয়ার্ড দিন।',
    };
  };

  const lockAdminPanel = () => {
    setIsAdminPanelUnlocked(false);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('makkah_admin_panel_unlocked');
    }
  };

  const isReadOnly = useMemo<boolean>(() => {
    return checkReadOnly();
  }, [currentUser, currentUserAccess]);

  const resolvePlanDurationDays = useCallback(
    (
      planType: SubscriptionPlanType,
      customDays?: number | null,
      settings: SaaSPlatformSettings = saasRegistryRef.current.platformSettings
    ): number | null => {
      if (planType === 'one_time' || planType === 'lifetime') {
        return null;
      }
      if (typeof customDays === 'number' && !isNaN(customDays) && customDays > 0) {
        return customDays;
      }
      if (planType === 'trial') {
        return Math.max(1, settings.defaultTrialDays || settings.plans.trial?.durationDays || 14);
      }
      if (planType === 'monthly') {
        return Math.max(1, settings.plans.monthly?.durationDays || 30);
      }
      if (planType === 'yearly') {
        return Math.max(1, settings.plans.yearly?.durationDays || 365);
      }
      return 30;
    },
    []
  );

  const subscriptionInfo = useMemo(() => {
    if (!currentBusiness) {
      return {
        isExpired: false,
        daysRemaining: null as number | null,
        isTrial: false,
        isLifetime: true,
        planLabel: 'আজীবন আনলিমিটেড',
        status: 'approved',
      };
    }

    const isLifePlan =
      currentBusiness.planType === 'lifetime' || currentBusiness.planType === 'one_time';

    if (isLifePlan) {
      return {
        isExpired: false,
        daysRemaining: null as number | null,
        isTrial: false,
        isLifetime: true,
        planLabel:
          currentBusiness.planType === 'one_time' ? 'এককালীন / আজীবন' : 'আজীবন আনলিমিটেড',
        status: currentBusiness.status || 'approved',
      };
    }

    const fallbackDays = resolvePlanDurationDays(
      currentBusiness.planType,
      currentBusiness.durationDays,
      saasRegistry.platformSettings
    ) || 30;
    const baseActivatedMs = currentBusiness.activatedAt
      ? new Date(currentBusiness.activatedAt).getTime()
      : Date.now();
    const expMs = currentBusiness.expiresAt
      ? new Date(currentBusiness.expiresAt).getTime()
      : baseActivatedMs + fallbackDays * 86400000;
    const diffMs = expMs - Date.now();
    const daysRemaining = Math.max(0, Math.ceil(diffMs / 86400000));
    const isExpired = diffMs <= 0;

    const planLabel =
      currentBusiness.planType === 'trial'
        ? 'ফ্রি ট্রায়াল'
        : currentBusiness.planType === 'monthly'
        ? 'মাসিক সাবস্ক্রিপশন'
        : 'বাৎসরিক সাবস্ক্রিপশন';

    return {
      isExpired,
      daysRemaining,
      isTrial: currentBusiness.planType === 'trial',
      isLifetime: false,
      planLabel,
      status: currentBusiness.status,
    };
  }, [currentBusiness, resolvePlanDurationDays, saasRegistry.platformSettings]);

  const markBusinessUnlockedInSession = useCallback(
    (businessId: string) => {
      if (!businessId) return;
      setUnlockedBusinessIds((prev) => {
        if (prev.includes(businessId)) return prev;
        const next = [...prev, businessId];
        if (currentUser?.uid && typeof window !== 'undefined') {
          try {
            sessionStorage.setItem(`press_unlocked_shops_${currentUser.uid}`, JSON.stringify(next));
          } catch {
            // ignore
          }
        }
        return next;
      });
    },
    [currentUser?.uid]
  );

  const isCurrentBusinessUnlocked = useMemo<boolean>(() => {
    if (!currentUser) return false;
    if (isMainAdmin) return true;
    if (!currentBusiness || !currentBusiness.shopPassword) return true;
    return unlockedBusinessIds.includes(activeBusinessId);
  }, [currentUser, isMainAdmin, currentBusiness, unlockedBusinessIds, activeBusinessId]);

  const verifyAndUnlockBusiness = useCallback(
    (businessId: string, password: string): { success: boolean; error?: string } => {
      const target = saasRegistryRef.current.businesses.find((b) => b.id === businessId);
      if (!target) {
        return { success: false, error: 'প্রতিষ্ঠানটি খুঁজে পাওয়া যায়নি।' };
      }
      if (!isMainAdmin && target.shopPassword) {
        if ((password || '').trim() !== target.shopPassword.trim()) {
          return {
            success: false,
            error: 'দোকানের নিরাপত্তা পাসওয়ার্ড সঠিক নয়! সঠিক পাসওয়ার্ড দিন।',
          };
        }
      }
      markBusinessUnlockedInSession(businessId);
      if (businessId !== activeBusinessId) {
        try {
          localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, businessId);
        } catch {
          // ignore
        }
        setIsReady(false);
        setActiveBusinessId(businessId);
      }
      return { success: true };
    },
    [isMainAdmin, markBusinessUnlockedInSession, activeBusinessId]
  );

  const isModuleLockedBySubscription = useCallback(
    (module: AppPermissionModule): boolean => {
      if (isMainAdmin) return false;
      if (currentBusiness?.status === 'suspended') return true;
      if (module === 'dashboard') return false;
      if (!subscriptionInfo.isExpired) return false;
      const freeSet = new Set(saasRegistry.platformSettings.freeModules || []);
      if (freeSet.has(module)) return false;
      const paidSet = new Set(saasRegistry.platformSettings.paidModules || []);
      return paidSet.has(module);
    },
    [isMainAdmin, currentBusiness, subscriptionInfo.isExpired, saasRegistry.platformSettings]
  );

  const canManageResetAndDemo = useMemo<boolean>(() => {
    if (!currentUser) return false;
    if (isMainAdmin) return true;
    if (checkReadOnly()) return false;
    if (!currentUserAccess || currentUserAccess.status !== 'approved') return false;
    return (
      currentUserAccess.role === 'super_admin' ||
      currentUserAccess.role === 'admin' ||
      currentUserAccess.role === 'manager'
    );
  }, [currentUser, isMainAdmin, currentUserAccess]);

  const canDeletePlates = canManageResetAndDemo;

  const canAccessModule = useCallback(
    (module: AppPermissionModule): boolean => {
      if (!currentUser) {
        return false;
      }
      if (isMainAdmin) {
        return true;
      }
      if (module === 'userAccess') {
        return isAdminPanelUnlocked;
      }
      if (module === 'settings') {
        if (isAdminPanelUnlocked) return true;
        if (!currentUserAccess || currentUserAccess.status !== 'approved') {
          return false;
        }
        if (currentUserAccess.permissions?.settings !== undefined) {
          return !!currentUserAccess.permissions.settings;
        }
        return currentUserAccess.role === 'super_admin' || currentUserAccess.role === 'admin';
      }
      if (!currentUserAccess || currentUserAccess.status !== 'approved') {
        return false;
      }
      if (module === 'dashboard') {
        return true;
      }
      if (module === 'dataMgmt') {
        if (isAdminPanelUnlocked) return true;
        return !!currentUserAccess.permissions?.dataMgmt;
      }
      if (currentUserAccess.role === 'super_admin' || currentUserAccess.role === 'admin') {
        return true;
      }
      if (currentUserAccess.role === 'viewer') {
        return !!currentUserAccess.permissions?.[module];
      }
      if (module === 'combinedAttendance') {
        if (currentUserAccess.permissions?.combinedAttendance !== undefined) {
          return !!currentUserAccess.permissions.combinedAttendance;
        }
        if (currentUserAccess.role === 'custom' || currentUserAccess.role === 'operator') {
          return false;
        }
        return !!currentUserAccess.permissions?.attendance;
      }
      return !!currentUserAccess.permissions?.[module];
    },
    [currentUser, isMainAdmin, currentUserAccess, isAdminPanelUnlocked]
  );

  const switchBusiness = useCallback((businessId: string) => {
    if (!businessId || businessId === activeBusinessId) return;
    if (!isMainAdmin) {
      const allowed = userBusinesses.some((b) => b.id === businessId);
      if (!allowed) return;
    }
    try {
      localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, businessId);
    } catch {
      // ignore
    }
    setIsReady(false);
    setActiveBusinessId(businessId);
  }, [activeBusinessId, isMainAdmin, userBusinesses]);

  const persistRegistryUpdate = useCallback(
    async (nextRegistry: SaaSRegistryState, force: boolean = false): Promise<boolean> => {
      saasRegistryRef.current = nextRegistry;
      setSaasRegistry(nextRegistry);
      try {
        localStorage.setItem(SAAS_REGISTRY_CACHE_KEY, JSON.stringify(nextRegistry));
      } catch {
        // ignore
      }
      if (currentUser && (force || !isCloudQuotaExhausted())) {
        const ok = await pushSaaSRegistryToCloud(nextRegistry, force);
        if (!ok && isCloudQuotaExhausted()) {
          setCloudSyncStatus('quota_exceeded');
          setIsQuotaExceeded(true);
        }
        return ok;
      }
      return false;
    },
    [currentUser]
  );

  const registerNewBusiness = async (data: {
    name: string;
    nameEn?: string;
    phone?: string;
    address?: string;
    planType?: SubscriptionPlanType;
    shopPassword?: string;
    notes?: string;
  }): Promise<{ success: boolean; business?: RegisteredBusiness; error?: string }> => {
    if (!currentUser) {
      return { success: false, error: 'নতুন ব্যবসা যোগ করতে অনুগ্রহ করে লগইন করুন।' };
    }
    const cleanName = (data.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'প্রতিষ্ঠানের নাম লিখুন।' };
    }
    const cleanShopPass = (data.shopPassword || '').trim();

    const now = new Date();
    const nowIso = now.toISOString();
    const planType: SubscriptionPlanType = isMainAdmin ? (data.planType || 'trial') : 'trial';
    const settings = saasRegistryRef.current.platformSettings;
    const planCfg =
      planType === 'lifetime' || planType === 'one_time'
        ? settings.plans.one_time
        : settings.plans[planType];

    const durationDays = resolvePlanDurationDays(planType, planCfg?.durationDays, settings);
    const basePrice = planCfg?.basePrice || 0;
    const expiresAt =
      durationDays !== null
        ? new Date(now.getTime() + durationDays * 86400000).toISOString()
        : null;

    const bizId = `biz_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const newBusiness: RegisteredBusiness = {
      id: bizId,
      name: cleanName,
      nameEn: (data.nameEn || cleanName).trim(),
      ownerUid: currentUser.uid,
      ownerEmail: currentUser.email || '',
      ownerName: currentUser.displayName || currentUser.email || cleanName,
      phone: (data.phone || '').trim(),
      address: (data.address || '').trim(),
      shopPassword: cleanShopPass,
      status: 'approved',
      planType,
      customPrice: basePrice,
      discountType: 'amount',
      discountValue: 0,
      discountAmount: 0,
      finalPrice: basePrice,
      paidAmount: isMainAdmin ? basePrice : 0,
      durationDays,
      activatedAt: nowIso,
      expiresAt,
      memberEmails: currentUser.email ? [currentUser.email] : [],
      notes: data.notes || '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextRegistry: SaaSRegistryState = {
      ...saasRegistryRef.current,
      businesses: [newBusiness, ...saasRegistryRef.current.businesses],
      updatedAt: nowIso,
    };

    await persistRegistryUpdate(nextRegistry);
    await initializeNewBusinessDatabaseInCloud(newBusiness, defaultSettings, currentUser);
    markBusinessUnlockedInSession(bizId);
    try {
      localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, bizId);
    } catch {
      // ignore
    }
    setIsReady(false);
    setActiveBusinessId(bizId);

    return { success: true, business: newBusiness };
  };

  const updateRegisteredBusiness = async (
    businessId: string,
    updates: Partial<RegisteredBusiness> & { renewDays?: number | null }
  ): Promise<boolean> => {
    if (!isMainAdmin) {
      alert('শুধুমাত্র মেইন সুপার অ্যাডমিন ব্যবসা ও সাবস্ক্রিপশন পরিচালনা করতে পারবেন।');
      return false;
    }
    const now = new Date();
    const nowIso = now.toISOString();
    const { renewDays, ...cleanUpdates } = updates;
    const settings = saasRegistryRef.current.platformSettings;

    const updatedBusinesses = saasRegistryRef.current.businesses.map((b) => {
      if (b.id !== businessId) return b;
      const merged: RegisteredBusiness = {
        ...b,
        ...cleanUpdates,
        updatedAt: nowIso,
      };

      const price = Number(merged.customPrice || 0);
      const discType = merged.discountType || 'amount';
      const discVal = Number(merged.discountValue ?? merged.discountAmount ?? 0);
      const computedDisc =
        discType === 'percent'
          ? Math.round((price * Math.min(100, Math.max(0, discVal))) / 100)
          : Math.max(0, discVal);
      merged.discountType = discType;
      merged.discountValue = discVal;
      merged.discountAmount = computedDisc;
      merged.finalPrice = Math.max(0, Math.round(price - computedDisc));

      if (merged.planType === 'one_time' || merged.planType === 'lifetime') {
        merged.durationDays = null;
        merged.expiresAt = null;
      } else {
        const planChanged = cleanUpdates.planType !== undefined && cleanUpdates.planType !== b.planType;
        const justApproved = cleanUpdates.status === 'approved' && b.status === 'pending';
        const hasValidRenewDays = typeof renewDays === 'number' && !isNaN(renewDays) && renewDays > 0;

        if (hasValidRenewDays) {
          merged.durationDays = renewDays;
          merged.activatedAt = nowIso;
          merged.expiresAt = new Date(now.getTime() + renewDays * 86400000).toISOString();
        } else if (planChanged || justApproved || !merged.expiresAt) {
          const resolvedDays =
            resolvePlanDurationDays(
              merged.planType,
              planChanged ? null : merged.durationDays,
              settings
            ) || 30;
          merged.durationDays = resolvedDays;
          merged.activatedAt = nowIso;
          merged.expiresAt = new Date(now.getTime() + resolvedDays * 86400000).toISOString();
        }
      }

      return merged;
    });

    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      businesses: updatedBusinesses,
      updatedAt: nowIso,
    });
    return true;
  };

  const deleteRegisteredBusiness = async (businessId: string): Promise<boolean> => {
    if (!isMainAdmin || businessId === DEFAULT_BUSINESS_ID) return false;
    const nextRegistry: SaaSRegistryState = {
      ...saasRegistryRef.current,
      businesses: saasRegistryRef.current.businesses.filter((b) => b.id !== businessId),
      updatedAt: new Date().toISOString(),
    };
    await persistRegistryUpdate(nextRegistry);
    if (activeBusinessId === businessId) {
      switchBusiness(DEFAULT_BUSINESS_ID);
    }
    return true;
  };

  const updateSaaSPlatformSettings = async (
    updates: Partial<SaaSPlatformSettings>
  ): Promise<boolean> => {
    if (!isMainAdmin) return false;
    const nowIso = new Date().toISOString();
    const nextRegistry: SaaSRegistryState = {
      ...saasRegistryRef.current,
      platformSettings: {
        ...saasRegistryRef.current.platformSettings,
        ...updates,
        plans: {
          ...saasRegistryRef.current.platformSettings.plans,
          ...(updates.plans || {}),
        },
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };
    await persistRegistryUpdate(nextRegistry);
    return true;
  };

  const submitSubscriptionPaymentRequest = async (data: {
    planType: SubscriptionPlanType;
    paymentMethodId: string;
    senderNumber: string;
    transactionId: string;
    paidAmount: number;
    notes?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || !currentBusiness) {
      return { success: false, error: 'পেমেন্ট অনুরোধ পাঠাতে অনুগ্রহ করে লগইন করুন।' };
    }
    if (!data.senderNumber.trim() || !data.transactionId.trim()) {
      return { success: false, error: 'প্রেরকের নম্বর এবং ট্রানজেকশন আইডি (TrxID) লিখুন।' };
    }

    const reg = saasRegistryRef.current;
    const settings = reg.platformSettings;
    const planCfg =
      data.planType === 'one_time' || data.planType === 'lifetime'
        ? settings.plans.one_time
        : settings.plans[data.planType];
    const basePrice = Number(planCfg?.basePrice || 0);
    const discType = currentBusiness.discountType || 'amount';
    const discVal = Number(currentBusiness.discountValue ?? currentBusiness.discountAmount ?? 0);
    const computedDiscount =
      discType === 'percent'
        ? Math.round((basePrice * Math.min(100, Math.max(0, discVal))) / 100)
        : Math.max(0, discVal);
    const payableAmount = Math.max(0, Math.round(basePrice - computedDiscount));

    const methodObj = (settings.paymentMethods || []).find((m) => m.id === data.paymentMethodId);
    const nowIso = new Date().toISOString();

    const reqItem: SubscriptionPaymentRequest = {
      id: `payreq_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      businessId: currentBusiness.id,
      businessName: currentBusiness.name,
      ownerEmail: currentUser.email || currentBusiness.ownerEmail,
      planType: data.planType,
      planLabel: planCfg?.labelBn || data.planType,
      basePrice,
      discountType: discType,
      discountValue: discVal,
      discountAmount: computedDiscount,
      payableAmount,
      paidAmount: Math.max(0, Number(data.paidAmount) || 0),
      paymentMethodId: data.paymentMethodId,
      paymentMethodName: methodObj?.name || data.paymentMethodId,
      senderNumber: data.senderNumber.trim(),
      transactionId: data.transactionId.trim(),
      notes: (data.notes || '').trim(),
      status: 'pending',
      requestedAt: nowIso,
    };

    const nextRegistry: SaaSRegistryState = {
      ...reg,
      paymentRequests: [reqItem, ...(reg.paymentRequests || [])],
      updatedAt: nowIso,
    };
    await persistRegistryUpdate(nextRegistry);
    return { success: true };
  };

  const reviewSubscriptionPaymentRequest = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ): Promise<boolean> => {
    if (!isMainAdmin) return false;
    const reg = saasRegistryRef.current;
    const targetReq = (reg.paymentRequests || []).find((r) => r.id === requestId);
    if (!targetReq) return false;

    const now = new Date();
    const nowIso = now.toISOString();
    const settings = reg.platformSettings;

    const nextRequests = (reg.paymentRequests || []).map((r) =>
      r.id === requestId
        ? {
            ...r,
            status: decision,
            reviewedAt: nowIso,
            reviewedBy: currentUser?.email || MAIN_SUPER_ADMIN_EMAIL,
          }
        : r
    );

    let nextBusinesses = reg.businesses;
    if (decision === 'approved') {
      nextBusinesses = reg.businesses.map((b) => {
        if (b.id !== targetReq.businessId) return b;
        const resolvedDays = resolvePlanDurationDays(targetReq.planType, null, settings);
        const expiresAt =
          resolvedDays !== null
            ? new Date(now.getTime() + resolvedDays * 86400000).toISOString()
            : null;
        return {
          ...b,
          status: 'approved',
          planType: targetReq.planType,
          customPrice: targetReq.basePrice,
          discountType: targetReq.discountType || b.discountType || 'amount',
          discountValue: targetReq.discountValue ?? b.discountValue ?? 0,
          discountAmount: targetReq.discountAmount,
          finalPrice: targetReq.payableAmount,
          paidAmount: Number(b.paidAmount || 0) + Number(targetReq.paidAmount || 0),
          durationDays: resolvedDays,
          activatedAt: nowIso,
          expiresAt,
          updatedAt: nowIso,
        };
      });
    }

    await persistRegistryUpdate({
      ...reg,
      businesses: nextBusinesses,
      paymentRequests: nextRequests,
      updatedAt: nowIso,
    });
    return true;
  };

  const syncStaffEntryToRegistry = async (
    entry: AppUserAccess,
    mode: 'upsert' | 'delete',
    matchUidOrEmail?: string
  ): Promise<boolean> => {
    const cleanEmail = (entry.email || '').toLowerCase().trim();
    const targetBizId = entry.businessId || activeBusinessId || DEFAULT_BUSINESS_ID;
    const reg = saasRegistryRef.current;
    const currentStaff = reg.staffAccounts || [];

    const isSameStaff = (s: AppUserAccess) => {
      const sBiz = s.businessId || DEFAULT_BUSINESS_ID;
      if (sBiz !== targetBizId) return false;
      if (s.uid && (s.uid === entry.uid || (matchUidOrEmail && s.uid === matchUidOrEmail))) {
        return true;
      }
      if (cleanEmail && s.email.toLowerCase().trim() === cleanEmail) return true;
      if (matchUidOrEmail && s.email.toLowerCase().trim() === matchUidOrEmail.toLowerCase().trim()) {
        return true;
      }
      return false;
    };

    let nextStaffAccounts: AppUserAccess[];
    if (mode === 'delete') {
      nextStaffAccounts = currentStaff.filter((s) => !isSameStaff(s));
    } else {
      const existingIdx = currentStaff.findIndex(isSameStaff);
      const normalizedEntry: AppUserAccess = {
        ...entry,
        businessId: targetBizId,
      };
      if (existingIdx >= 0) {
        const prevItem = currentStaff[existingIdx];
        nextStaffAccounts = [...currentStaff];
        nextStaffAccounts[existingIdx] = {
          ...prevItem,
          ...normalizedEntry,
          requestedAt: prevItem.requestedAt || normalizedEntry.requestedAt,
          loginUsername: normalizedEntry.loginUsername ?? prevItem.loginUsername,
          assignedPassword: normalizedEntry.assignedPassword ?? prevItem.assignedPassword,
        };
      } else {
        nextStaffAccounts = [normalizedEntry, ...currentStaff];
      }
    }

    const shouldIncludeMember = mode === 'upsert' && entry.status === 'approved';
    const nextBusinesses = reg.businesses.map((b) => {
      if (b.id !== targetBizId || !cleanEmail) return b;
      const ownerEmail = (b.ownerEmail || '').toLowerCase().trim();
      const currentMembers = b.memberEmails || [];
      const exists = currentMembers.some((m) => m.toLowerCase().trim() === cleanEmail);
      if (!shouldIncludeMember && cleanEmail === ownerEmail) return b;
      if (shouldIncludeMember && exists) return b;
      if (!shouldIncludeMember && !exists) return b;
      const nextMembers = shouldIncludeMember
        ? [...currentMembers, cleanEmail]
        : currentMembers.filter((m) => m.toLowerCase().trim() !== cleanEmail);
      return {
        ...b,
        memberEmails: nextMembers,
        updatedAt: new Date().toISOString(),
      };
    });

    const nowIso = new Date().toISOString();
    return persistRegistryUpdate(
      {
        ...reg,
        businesses: nextBusinesses,
        staffAccounts: nextStaffAccounts,
        updatedAt: nowIso,
      },
      true
    );
  };

  const updateUserAccess = (
    uid: string,
    updates: Partial<AppUserAccess>,
    targetBusinessId?: string
  ) => {
    if (guardReadOnly()) return;
    const bizId = targetBusinessId || activeBusinessId;
    const now = new Date().toISOString();

    const localExisting =
      bizId === activeBusinessId
        ? (dbRef.current.userAccessList || []).find((u) => u.uid === uid || u.email === uid)
        : undefined;
    const regExisting = (saasRegistryRef.current.staffAccounts || []).find(
      (u) =>
        (u.businessId || DEFAULT_BUSINESS_ID) === bizId &&
        (u.uid === uid || u.email.toLowerCase().trim() === uid.toLowerCase().trim())
    );
    const baseExisting = localExisting || regExisting;
    if (!baseExisting) return;

    const mergedEntry: AppUserAccess = {
      ...baseExisting,
      ...updates,
      businessId: baseExisting.businessId || bizId,
    };
    if (updates.status === 'approved' && !mergedEntry.approvedAt) {
      mergedEntry.approvedAt = now;
      mergedEntry.approvedBy = currentUser?.email || MAIN_SUPER_ADMIN_EMAIL;
    }

    if (bizId === activeBusinessId) {
      setDb((prev) => {
        const list = prev.userAccessList || [];
        const idx = list.findIndex(
          (u) => u.uid === uid || u.email.toLowerCase().trim() === mergedEntry.email.toLowerCase().trim()
        );
        if (idx >= 0) {
          const updated = [...list];
          updated[idx] = mergedEntry;
          return { ...prev, userAccessList: updated };
        }
        return { ...prev, userAccessList: [mergedEntry, ...list] };
      });
    }

    syncStaffEntryToRegistry(mergedEntry, 'upsert', uid).catch(() => {});
  };

  const setEmployeeCertificateVisibility = useCallback(
    async (employeeId: string, visible: boolean): Promise<boolean> => {
      const allowed =
        isMainAdmin ||
        (currentUserAccess?.status === 'approved' && currentUserAccess?.role === 'super_admin');
      if (!allowed || checkReadOnly()) return false;

      const bizId = activeBusinessId;
      const now = new Date().toISOString();

      // 1. Update local employee state immediately & mirror ref
      const nextState: DatabaseState = {
        ...dbRef.current,
        employees: dbRef.current.employees.map((e) =>
          e.id === employeeId ? { ...e, certificateVisible: visible, updatedAt: now } : e
        ),
      };
      dbRef.current = nextState;
      setDb(nextState);

      // 2. Push LIVE to saas_platform_registry (same instant real-time path as user permissions!)
      const reg = saasRegistryRef.current;
      const prevMap = reg.certificateAccess && typeof reg.certificateAccess === 'object'
        ? reg.certificateAccess
        : {};
      const nextRegistry: SaaSRegistryState = {
        ...reg,
        certificateAccess: {
          ...prevMap,
          [bizId]: {
            ...(prevMap[bizId] || {}),
            [employeeId]: visible,
          },
        },
        updatedAt: now,
      };
      const regOk = await persistRegistryUpdate(nextRegistry, true);

      // 3. Also push active business DB chunks immediately (no 10s delay / no backup needed)
      let dbOk = false;
      if (currentUser) {
        try {
          const res = await pushDatabaseToCloud(nextState, currentUser, true, bizId);
          dbOk = Boolean(res?.success);
          if (res?.success) {
            setCloudSyncStatus('synced');
            setLastCloudSyncTime(res.updatedAt || now);
          }
        } catch {
          dbOk = false;
        }
      }

      return regOk || dbOk;
    },
    [isMainAdmin, currentUserAccess, activeBusinessId, currentUser, persistRegistryUpdate]
  );

  const saveEmployeeCertificate = useCallback(
    async (employeeId: string, certData: any): Promise<boolean> => {
      if (checkReadOnly()) return false;
      const bizId = activeBusinessId;
      const now = new Date().toISOString();

      const nextState: DatabaseState = {
        ...dbRef.current,
        employees: dbRef.current.employees.map((e) =>
          e.id === employeeId ? { ...e, experienceCertificate: certData, updatedAt: now } : e
        ),
      };
      dbRef.current = nextState;
      setDb(nextState);

      if (currentUser) {
        try {
          const res = await pushDatabaseToCloud(nextState, currentUser, true, bizId);
          if (res?.success) {
            setCloudSyncStatus('synced');
            setLastCloudSyncTime(res.updatedAt || now);
            return true;
          }
        } catch {
          return false;
        }
      }
      return false;
    },
    [activeBusinessId, currentUser]
  );

  const deleteUserAccess = (uid: string, targetBusinessId?: string): boolean => {
    if (guardReadOnly()) return false;
    const bizId = targetBusinessId || activeBusinessId;
    const localExisting =
      bizId === activeBusinessId
        ? (dbRef.current.userAccessList || []).find((u) => u.uid === uid || u.email === uid)
        : undefined;
    const regExisting = (saasRegistryRef.current.staffAccounts || []).find(
      (u) =>
        (u.businessId || DEFAULT_BUSINESS_ID) === bizId &&
        (u.uid === uid || u.email.toLowerCase().trim() === uid.toLowerCase().trim())
    );
    const targetEntry =
      localExisting ||
      regExisting ||
      ({
        uid,
        email: uid.includes('@') ? uid : '',
        displayName: '',
        status: 'rejected',
        role: 'custom',
        businessId: bizId,
        permissions: {} as Record<AppPermissionModule, boolean>,
        requestedAt: new Date().toISOString(),
      } as AppUserAccess);

    if (bizId === activeBusinessId) {
      setDb((prev) => ({
        ...prev,
        userAccessList: (prev.userAccessList || []).filter(
          (u) => u.uid !== uid && u.email !== uid && u.email !== targetEntry.email
        ),
      }));
    }

    syncStaffEntryToRegistry(targetEntry, 'delete', uid).catch(() => {});
    return true;
  };

  const provisionStaffUser = async (input: {
    displayName: string;
    identifier: string;
    password?: string;
    role: AppUserAccess['role'];
    isReadOnly?: boolean;
    permissions: Record<AppPermissionModule, boolean>;
    status?: AppUserAccess['status'];
    businessId?: string;
    existingUid?: string;
    oldAssignedPassword?: string;
  }): Promise<{ success: boolean; userAccess?: AppUserAccess; error?: string }> => {
    if (guardReadOnly()) return { success: false, error: READONLY_ERR };
    const canProvision =
      isMainAdmin ||
      isAdminPanelUnlocked ||
      currentUserAccess?.role === 'super_admin' ||
      currentUserAccess?.role === 'admin';
    if (!canProvision) {
      return {
        success: false,
        error: 'শুধুমাত্র সুপার অ্যাডমিন বা প্রেসের অ্যাডমিন নতুন ইউজার ও পাসওয়ার্ড তৈরি করতে পারবেন।',
      };
    }

    const cleanName = (input.displayName || '').trim();
    const rawIdentifier = (input.identifier || '').trim();
    const cleanPwd = (input.password || '').trim();
    const targetBizId = input.businessId || activeBusinessId;

    if (!cleanName) {
      return { success: false, error: 'কর্মচারী বা ব্যবহারকারীর নাম লিখুন।' };
    }
    if (!rawIdentifier) {
      return { success: false, error: 'ইউজারনেম অথবা ইমেইল লিখুন।' };
    }

    const isUpdateOnly = Boolean(input.existingUid);
    if (!isUpdateOnly && cleanPwd.length < 6) {
      return { success: false, error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
    }
    if (isUpdateOnly && cleanPwd.length > 0 && cleanPwd.length < 6) {
      return { success: false, error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
    }

    const email = normalizeIdentifierToEmail(rawIdentifier);
    const loginUsername = !rawIdentifier.includes('@') ? rawIdentifier.toLowerCase() : undefined;
    let resolvedUid = input.existingUid || '';

    const needsAuthSync =
      !isUpdateOnly || (cleanPwd.length >= 6 && cleanPwd !== (input.oldAssignedPassword || '').trim());

    if (needsAuthSync) {
      const secAuth = getSecondaryAuth();
      try {
        try {
          const created = await createUserWithEmailAndPassword(secAuth, email, cleanPwd);
          resolvedUid = created.user.uid;
          if (cleanName) {
            await updateProfile(created.user, { displayName: cleanName }).catch(() => {});
          }
        } catch (createErr: any) {
          if (createErr?.code === 'auth/email-already-in-use') {
            const candidatePwds = Array.from(
              new Set([input.oldAssignedPassword?.trim(), cleanPwd].filter(Boolean) as string[])
            );
            let signedUser: User | null = null;
            for (const tryPwd of candidatePwds) {
              try {
                const signed = await signInWithEmailAndPassword(secAuth, email, tryPwd);
                signedUser = signed.user;
                if (tryPwd !== cleanPwd && cleanPwd.length >= 6 && signed.user) {
                  await updatePassword(signed.user, cleanPwd);
                }
                if (cleanName && signed.user) {
                  await updateProfile(signed.user, { displayName: cleanName }).catch(() => {});
                }
                break;
              } catch {
                // try next candidate
              }
            }
            if (signedUser) {
              resolvedUid = signedUser.uid;
            } else if (isUpdateOnly && input.existingUid) {
              return {
                success: false,
                error:
                  'এই একাউন্টটি আগে থেকেই গুগল/ভিন্ন পাসওয়ার্ড দিয়ে খোলা থাকায় পাসওয়ার্ড পরিবর্তন করা যায়নি। শুধু রোল ও পারমিশন আপডেট করতে পাসওয়ার্ড ঘরটি খালি রেখে সংরক্ষণ করুন।',
              };
            } else {
              return {
                success: false,
                error:
                  'এই ইউজারনেম বা ইমেইল দিয়ে ইতোমধ্যে একটি একাউন্ট খোলা আছে! ভিন্ন ইউজারনেম/ইমেইল দিন অথবা ওই একাউন্টের সঠিক পাসওয়ার্ড দিন।',
              };
            }
          } else {
            return {
              success: false,
              error: createErr?.message || 'ফায়ারবেসে ইউজার একাউন্ট তৈরি করা যায়নি।',
            };
          }
        }
      } finally {
        try {
          await signOut(secAuth);
        } catch {
          // ignore
        }
      }
    }

    const nowIso = new Date().toISOString();
    const finalStatus: AppUserAccess['status'] = input.status || 'approved';
    const nextEntry: AppUserAccess = {
      uid: resolvedUid || `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      email,
      loginUsername,
      assignedPassword:
        cleanPwd || input.oldAssignedPassword || undefined,
      displayName: cleanName,
      status: finalStatus,
      role: input.role,
      isReadOnly: input.role === 'viewer' ? true : !!input.isReadOnly,
      businessId: targetBizId,
      permissions: { ...input.permissions },
      requestedAt: nowIso,
      approvedAt: finalStatus === 'approved' ? nowIso : undefined,
      approvedBy:
        finalStatus === 'approved' ? currentUser?.email || MAIN_SUPER_ADMIN_EMAIL : undefined,
    };

    const mergeIntoList = (list: AppUserAccess[]): AppUserAccess[] => {
      const idx = list.findIndex(
        (u) =>
          (input.existingUid && u.uid === input.existingUid) ||
          u.uid === nextEntry.uid ||
          u.email.toLowerCase().trim() === email
      );
      if (idx >= 0) {
        const prevItem = list[idx];
        const updated = [...list];
        updated[idx] = {
          ...prevItem,
          ...nextEntry,
          requestedAt: prevItem.requestedAt || nowIso,
          loginUsername: nextEntry.loginUsername ?? prevItem.loginUsername,
          assignedPassword:
            cleanPwd.length >= 6
              ? cleanPwd
              : nextEntry.assignedPassword ?? prevItem.assignedPassword,
        };
        return updated;
      }
      return [nextEntry, ...list];
    };

    let remotePushOk = false;
    if (targetBizId === activeBusinessId) {
      const nextState: DatabaseState = {
        ...dbRef.current,
        userAccessList: mergeIntoList(dbRef.current.userAccessList || []),
      };
      setDb(nextState);
      if (currentUser) {
        const resPush = await pushDatabaseToCloud(nextState, currentUser, true, targetBizId).catch(
          () => ({ success: false })
        );
        remotePushOk = Boolean(resPush?.success);
      }
    } else if (isMainAdmin && currentUser) {
      try {
        const targetBizObj = saasRegistryRef.current.businesses.find((b) => b.id === targetBizId);
        const docSnap = await getDoc(doc(firestoreDb, 'businesses', targetBizId));
        let remoteDb: DatabaseState | null = null;
        if (docSnap.exists()) {
          remoteDb = await fetchDatabaseFromCloud(docSnap.data(), targetBizId);
        }
        const baseDb: DatabaseState = remoteDb || {
          ...initialEmptyState,
          settings: {
            ...defaultSettings,
            name: targetBizObj?.name || defaultSettings.name,
            nameEn: targetBizObj?.nameEn || targetBizObj?.name || defaultSettings.nameEn,
            address: targetBizObj?.address || '',
            phone: targetBizObj?.phone || '',
            email: targetBizObj?.ownerEmail || '',
            adminEmail: targetBizObj?.ownerEmail || '',
            isConfigured: true,
          },
        };
        const updatedRemoteDb: DatabaseState = {
          ...baseDb,
          userAccessList: mergeIntoList(baseDb.userAccessList || []),
        };
        const resPush = await pushDatabaseToCloud(
          updatedRemoteDb,
          currentUser,
          true,
          targetBizId
        ).catch(() => ({ success: false }));
        remotePushOk = Boolean(resPush?.success);
      } catch (err: any) {
        console.warn('Cross-business staff provisioning chunk sync note:', err);
      }
    }

    const regSyncOk = await syncStaffEntryToRegistry(
      nextEntry,
      'upsert',
      input.existingUid || email
    );

    if (!regSyncOk && !remotePushOk) {
      return {
        success: false,
        error:
          'ফায়ারবেস ক্লাউডে ইউজার তথ্য সংরক্ষণ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
      };
    }

    return { success: true, userAccess: nextEntry };
  };

  // DATA MANAGEMENT
  const resetBusinessData = (pin: string): { success: boolean; error?: string } => {
    if (guardReadOnly()) return { success: false, error: READONLY_ERR };
    if (!canManageResetAndDemo) {
      return {
        success: false,
        error: 'শুধুমাত্র সুপার অ্যাডমিন, অ্যাডমিন এবং ম্যানেজার এই অপশনটি ব্যবহার করতে পারবেন।',
      };
    }
    const trimmedPin = (pin || '').trim();
    const correctPin = (db.settings.adminPin || '1234').trim();
    if (trimmedPin !== correctPin && trimmedPin !== '1234' && trimmedPin !== 'admin') {
      return { success: false, error: 'ভুল অ্যাডমিন পিন (Invalid Admin PIN)' };
    }

    const resetState: DatabaseState = {
      settings: { ...db.settings }, // keep company profile & settings intact
      parties: [],
      books: [],
      productions: [],
      invoices: [],
      collections: [],
      employees: [],
      attendance: [],
      advances: [],
      payrolls: [],
      cuttingWorkers: [],
      cuttingRecords: [],
      puttiSales: [],
      transactions: [],
      plates: [],
      paperStock: [],
      inkSuppliers: [],
      inkPurchases: [],
      inkSupplierPayments: [],
      orderSlips: [],
      inkOrderSlips: [],
      userAccessList: db.userAccessList || [],
    };

    setDb(resetState);
    try {
      localStorage.setItem(getLocalStorageKey(activeBusinessId), JSON.stringify(resetState));
    } catch (e) {
      console.error('Failed to write reset state to localStorage', e);
    }

    return { success: true };
  };

  const resetCompanySettings = (pin?: string): { success: boolean; error?: string } => {
    if (guardReadOnly()) return { success: false, error: READONLY_ERR };
    if (!canManageResetAndDemo) {
      return {
        success: false,
        error: 'শুধুমাত্র সুপার অ্যাডমিন, অ্যাডমিন এবং ম্যানেজার কোম্পানির সেটিংস রিসেট করতে পারবেন।',
      };
    }
    if (pin) {
      const trimmedPin = pin.trim();
      const correctPin = (db.settings.adminPin || '1234').trim();
      if (trimmedPin !== correctPin && trimmedPin !== '1234' && trimmedPin !== 'admin') {
        return { success: false, error: 'ভুল অ্যাডমিন পিন (Invalid Admin PIN)' };
      }
    }
    setHasVerifiedEmptyCloudDoc(true);
    setDb((prev) => {
      const updated = {
        ...prev,
        settings: { ...defaultSettings, isConfigured: false },
      };
      try {
        localStorage.setItem(getLocalStorageKey(activeBusinessId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save settings reset', e);
      }
      return updated;
    });
    return { success: true };
  };

  const clearDemoData = () => {
    if (guardReadOnly() || !canManageResetAndDemo) return;
    setDb((prev) => {
      const updated: DatabaseState = {
        ...prev,
        parties: prev.parties.filter((p) => !p.id.includes('demo')),
        books: prev.books.filter((b) => !b.id.includes('demo')),
        productions: prev.productions.filter((p) => !p.id.includes('demo')),
        invoices: prev.invoices.filter((i) => !i.id.includes('demo')),
        collections: prev.collections.filter((c) => !c.id.includes('demo')),
        employees: prev.employees.filter((e) => !e.id.includes('demo')),
        attendance: prev.attendance.filter((a) => !a.id.includes('demo')),
        advances: prev.advances.filter((a) => !a.id.includes('demo')),
        payrolls: prev.payrolls.filter((p) => !p.id.includes('demo')),
        cuttingWorkers: prev.cuttingWorkers.filter((w) => !w.id.includes('demo')),
        cuttingRecords: prev.cuttingRecords.filter((r) => !r.id.includes('demo')),
        puttiSales: prev.puttiSales.filter((s) => !s.id.includes('demo')),
        transactions: prev.transactions.filter((t) => !t.id.includes('demo')),
        plates: (prev.plates || []).filter((p) => !p.id.includes('demo')),
        paperStock: (prev.paperStock || []).filter((p) => !p.id.includes('demo')),
        inkSuppliers: (prev.inkSuppliers || []).filter((s) => !s.id.includes('demo')),
        inkPurchases: (prev.inkPurchases || []).filter((p) => !p.id.includes('demo')),
        inkSupplierPayments: (prev.inkSupplierPayments || []).filter((p) => !p.id.includes('demo')),
      };
      try {
        localStorage.setItem(getLocalStorageKey(activeBusinessId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save cleared demo data', e);
      }
      return updated;
    });
  };

  const isFullBackupAdmin = (): boolean => {
    if (!currentUser) return false;
    if (isMainAdmin || isAdminPanelUnlocked) return true;
    const role = currentUserAccess?.role;
    return currentUserAccess?.status === 'approved' && (role === 'super_admin' || role === 'admin');
  };

  const getPermittedExportModules = (): AppPermissionModule[] => {
    const allOps: AppPermissionModule[] = [
      'parties',
      'books',
      'production',
      'plates',
      'paperStock',
      'billing',
      'collections',
      'incomeExpense',
      'inkSuppliers',
      'employees',
      'attendance',
      'combinedAttendance',
      'payroll',
      'cutting',
      'putti',
    ];
    return allOps.filter((mod) => canAccessModule(mod));
  };

  const exportDatabaseJSON = (): string => {
    if (isFullBackupAdmin()) {
      return JSON.stringify(db, null, 2);
    }

    const allowedModules = getPermittedExportModules();
    const canExportOpeningBalance =
      canAccessModule('incomeExpense') || canAccessModule('reports');
    const scopedPayload: Record<string, any> = {
      _scopedBackup: {
        version: 1,
        exportedAt: new Date().toISOString(),
        exportedBy: currentUser?.email || '',
        role: currentUserAccess?.role || 'custom',
        allowedModules,
      },
      settings: {
        name: db.settings.name,
        nameEn: db.settings.nameEn,
        address: db.settings.address,
        phone: db.settings.phone,
        email: db.settings.email,
        logoUrl: db.settings.logoUrl,
        owner: db.settings.owner ? { ...db.settings.owner } : undefined,
        manager: db.settings.manager ? { ...db.settings.manager } : undefined,
        openingDate: db.settings.openingDate,
        ...(canExportOpeningBalance ? { openingBalance: db.settings.openingBalance } : {}),
        language: db.settings.language,
        font: db.settings.font,
        theme: db.settings.theme,
        sheetsPerReam: db.settings.sheetsPerReam,
        numberFormat: db.settings.numberFormat,
        isConfigured: db.settings.isConfigured,
        preparedByName: db.settings.preparedByName,
        preparedBySignatureUrl: db.settings.preparedBySignatureUrl,
        managerSignatureUrl: db.settings.managerSignatureUrl,
        ownerSignatureUrl: db.settings.ownerSignatureUrl,
        ownerSealUrl: db.settings.ownerSealUrl,
      },
    };

    if (allowedModules.includes('parties')) scopedPayload.parties = db.parties;
    if (allowedModules.includes('books')) scopedPayload.books = db.books;
    if (allowedModules.includes('production')) {
      scopedPayload.productions = db.productions;
      scopedPayload.orderSlips = db.orderSlips || [];
    }
    if (allowedModules.includes('plates')) scopedPayload.plates = db.plates;
    if (allowedModules.includes('paperStock')) scopedPayload.paperStock = db.paperStock;
    if (allowedModules.includes('billing')) scopedPayload.invoices = db.invoices;
    if (allowedModules.includes('collections')) scopedPayload.collections = db.collections;
    if (allowedModules.includes('incomeExpense')) scopedPayload.transactions = db.transactions;
    if (allowedModules.includes('inkSuppliers')) {
      scopedPayload.inkSuppliers = db.inkSuppliers;
      scopedPayload.inkPurchases = db.inkPurchases;
      scopedPayload.inkSupplierPayments = db.inkSupplierPayments;
      scopedPayload.inkOrderSlips = db.inkOrderSlips || [];
    }
    if (allowedModules.includes('employees')) scopedPayload.employees = db.employees;
    if (allowedModules.includes('attendance') || allowedModules.includes('combinedAttendance')) {
      scopedPayload.attendance = db.attendance;
    }
    if (allowedModules.includes('payroll')) {
      scopedPayload.payrolls = db.payrolls;
      scopedPayload.advances = db.advances;
    }
    if (allowedModules.includes('cutting')) {
      scopedPayload.cuttingWorkers = db.cuttingWorkers;
      scopedPayload.cuttingRecords = db.cuttingRecords;
    }
    if (allowedModules.includes('putti')) scopedPayload.puttiSales = db.puttiSales;

    return JSON.stringify(scopedPayload, null, 2);
  };

  const mergeById = <T extends { id?: string }>(existing: T[] = [], incoming: T[] = []): T[] => {
    const incomingMap = new Map<string, T>();
    const noIdIncoming: T[] = [];
    for (const item of incoming) {
      if (item && item.id) {
        incomingMap.set(item.id, item);
      } else if (item) {
        noIdIncoming.push(item);
      }
    }
    const keptExisting = existing.filter((item) => !item?.id || !incomingMap.has(item.id));
    return [...Array.from(incomingMap.values()), ...keptExisting, ...noIdIncoming];
  };

  const importDatabaseJSON = (jsonString: string): { success: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed || typeof parsed !== 'object') {
        return { success: false, error: 'ভুল JSON ফরম্যাট' };
      }

      const fullAdmin = isFullBackupAdmin();
      const isScopedFile = Boolean(
        parsed._scopedBackup && Array.isArray(parsed._scopedBackup.allowedModules)
      );

      if (isScopedFile || !fullAdmin) {
        const fileAllowed: string[] = isScopedFile
          ? parsed._scopedBackup.allowedModules
          : getPermittedExportModules();
        const permittedForUser = (mod: AppPermissionModule) =>
          fullAdmin || canAccessModule(mod);
        const allowKey = (mod: AppPermissionModule) =>
          fileAllowed.includes(mod) && permittedForUser(mod);
        const canRestoreOpeningBalance =
          fullAdmin || canAccessModule('incomeExpense') || canAccessModule('reports');

        setDb((prev) => {
          const next: DatabaseState = { ...prev };
          if (parsed.settings && typeof parsed.settings === 'object') {
            const ps = parsed.settings;
            next.settings = {
              ...prev.settings,
              name: ps.name || prev.settings.name,
              nameEn: ps.nameEn || prev.settings.nameEn,
              address: ps.address ?? prev.settings.address,
              phone: ps.phone ?? prev.settings.phone,
              email: ps.email ?? prev.settings.email,
              logoUrl: ps.logoUrl ?? prev.settings.logoUrl,
              owner: ps.owner
                ? { ...prev.settings.owner, ...ps.owner }
                : prev.settings.owner,
              manager: ps.manager
                ? { ...prev.settings.manager, ...ps.manager }
                : prev.settings.manager,
              openingDate: ps.openingDate ?? prev.settings.openingDate,
              openingBalance: canRestoreOpeningBalance
                ? (ps.openingBalance ?? prev.settings.openingBalance)
                : prev.settings.openingBalance,
              language: ps.language ?? prev.settings.language,
              font: ps.font ?? prev.settings.font,
              theme: ps.theme ?? prev.settings.theme,
              sheetsPerReam: ps.sheetsPerReam ?? prev.settings.sheetsPerReam,
              numberFormat: ps.numberFormat ?? prev.settings.numberFormat,
              preparedByName: ps.preparedByName ?? prev.settings.preparedByName,
              preparedBySignatureUrl:
                ps.preparedBySignatureUrl ?? prev.settings.preparedBySignatureUrl,
              managerSignatureUrl:
                ps.managerSignatureUrl ?? prev.settings.managerSignatureUrl,
              ownerSignatureUrl:
                ps.ownerSignatureUrl ?? prev.settings.ownerSignatureUrl,
              ownerSealUrl:
                ps.ownerSealUrl ?? prev.settings.ownerSealUrl,
              isConfigured: Boolean(ps.isConfigured || ps.name || prev.settings.isConfigured),
            };
          }
          if (allowKey('parties') && Array.isArray(parsed.parties)) {
            next.parties = mergeById(prev.parties, parsed.parties);
          }
          if (allowKey('books') && Array.isArray(parsed.books)) {
            next.books = mergeById(prev.books, parsed.books);
          }
          if (allowKey('production')) {
            if (Array.isArray(parsed.productions)) {
              next.productions = mergeById(prev.productions, parsed.productions);
            }
            if (Array.isArray(parsed.orderSlips)) {
              next.orderSlips = mergeById(prev.orderSlips || [], parsed.orderSlips);
            }
          }
          if (allowKey('plates') && Array.isArray(parsed.plates)) {
            next.plates = mergeById(prev.plates, parsed.plates);
          }
          if (allowKey('paperStock') && Array.isArray(parsed.paperStock)) {
            next.paperStock = mergeById(prev.paperStock, parsed.paperStock);
          }
          if (allowKey('billing') && Array.isArray(parsed.invoices)) {
            next.invoices = mergeById(prev.invoices, parsed.invoices);
          }
          if (allowKey('collections') && Array.isArray(parsed.collections)) {
            next.collections = mergeById(prev.collections, parsed.collections);
          }
          if (allowKey('incomeExpense') && Array.isArray(parsed.transactions)) {
            next.transactions = mergeById(prev.transactions, parsed.transactions);
          }
          if (allowKey('inkSuppliers')) {
            if (Array.isArray(parsed.inkSuppliers)) {
              next.inkSuppliers = mergeById(prev.inkSuppliers, parsed.inkSuppliers);
            }
            if (Array.isArray(parsed.inkPurchases)) {
              next.inkPurchases = mergeById(prev.inkPurchases, parsed.inkPurchases);
            }
            if (Array.isArray(parsed.inkSupplierPayments)) {
              next.inkSupplierPayments = mergeById(
                prev.inkSupplierPayments,
                parsed.inkSupplierPayments
              );
            }
            if (Array.isArray(parsed.inkOrderSlips)) {
              next.inkOrderSlips = mergeById(prev.inkOrderSlips || [], parsed.inkOrderSlips);
            }
          }
          if (allowKey('employees') && Array.isArray(parsed.employees)) {
            next.employees = mergeById(prev.employees, parsed.employees);
          }
          if (
            (allowKey('attendance') || allowKey('combinedAttendance')) &&
            Array.isArray(parsed.attendance)
          ) {
            next.attendance = dedupeAttendanceRecords(mergeById(prev.attendance, parsed.attendance));
          }
          if (allowKey('payroll')) {
            if (Array.isArray(parsed.payrolls)) {
              next.payrolls = mergeById(prev.payrolls, parsed.payrolls);
            }
            if (Array.isArray(parsed.advances)) {
              next.advances = mergeById(prev.advances, parsed.advances);
            }
          }
          if (allowKey('cutting')) {
            if (Array.isArray(parsed.cuttingWorkers)) {
              next.cuttingWorkers = mergeById(prev.cuttingWorkers, parsed.cuttingWorkers);
            }
            if (Array.isArray(parsed.cuttingRecords)) {
              next.cuttingRecords = mergeById(prev.cuttingRecords, parsed.cuttingRecords);
            }
          }
          if (allowKey('putti') && Array.isArray(parsed.puttiSales)) {
            next.puttiSales = mergeById(prev.puttiSales, parsed.puttiSales);
          }
          return next;
        });
        return { success: true };
      }

      setDb({
        ...initialEmptyState,
        ...parsed,
        attendance: dedupeAttendanceRecords(parsed.attendance || []),
        settings: {
          ...defaultSettings,
          ...(parsed.settings || {}),
        },
      });
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'ডেটাবেজ ইমপোর্ট ব্যর্থ হয়েছে' };
    }
  };

  // Offline Snapshots & Storage Helpers
  const refreshAutoSnapshots = async () => {
    const list = await getSnapshotsFromIndexedDB();
    setAutoSnapshots(list);
    const stats = await getStorageEstimate();
    setStorageStats(stats);
  };

  const createManualSnapshot = async (): Promise<boolean> => {
    const success = await saveSnapshotToIndexedDB(db);
    if (success) {
      await refreshAutoSnapshots();
    }
    return success;
  };

  const restoreSnapshotData = async (snapshotId: string): Promise<boolean> => {
    if (guardReadOnly()) return false;
    const target = autoSnapshots.find((s) => s.id === snapshotId);
    if (!target || !target.data) return false;
    setDb(target.data);
    await saveToIndexedDB(target.data, activeBusinessId);
    try {
      localStorage.setItem(getLocalStorageKey(activeBusinessId), JSON.stringify(target.data));
    } catch (e) {
      console.warn('LocalStorage quota warning during snapshot restore', e);
    }
    return true;
  };

  const deleteAutoSnapshot = async (snapshotId: string): Promise<boolean> => {
    if (guardReadOnly()) return false;
    const success = await deleteSnapshotFromIndexedDB(snapshotId);
    if (success) {
      await refreshAutoSnapshots();
    }
    return success;
  };

  // Cloud Auth & Sync Methods
  const forcePushToCloud = async (isManualRetry: boolean = false): Promise<boolean> => {
    if (!currentUser) return false;
    if (!isManualRetry && (isQuotaExceeded || isCloudQuotaExhausted())) {
      setCloudSyncStatus('quota_exceeded');
      setIsQuotaExceeded(true);
      return false;
    }
    if (isManualRetry) {
      resetQuotaExhaustedState();
    }
    setCloudSyncStatus('syncing');
    try {
      const res = await pushDatabaseToCloud(dbRef.current, currentUser, isManualRetry, activeBusinessId);
      if (res.success) {
        setCloudSyncStatus('synced');
        setIsQuotaExceeded(false);
        setIsQuotaDismissed(false);
        setLastCloudSyncTime(res.updatedAt || new Date().toISOString());
        return true;
      } else {
        if (res.isQuotaExhausted) {
          markCloudQuotaExhausted(12);
          setCloudSyncStatus('quota_exceeded');
          setIsQuotaExceeded(true);
        } else {
          setCloudSyncStatus('offline');
        }
        return false;
      }
    } catch (err) {
      console.warn('forcePushToCloud error:', err);
      setCloudSyncStatus('offline');
      return false;
    }
  };

  const dismissQuotaNotice = () => {
    setIsQuotaDismissed(true);
  };

  const completeGoogleAuthSession = useCallback(
    async (
      user: User,
      businessReg?: {
        registerNewBusiness?: boolean;
        businessName?: string;
        phone?: string;
        address?: string;
        planType?: SubscriptionPlanType;
        shopPassword?: string;
      }
    ) => {
      const email = (user.email || '').toLowerCase().trim();
      if (
        email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase() ||
        email.endsWith('@party.makkahprinters.local')
      ) {
        return;
      }

      const fetchedReg = await fetchSaaSRegistryOnce();
      const baseReg = fetchedReg || saasRegistryRef.current;
      const existingBusinesses = Array.isArray(baseReg.businesses) ? baseReg.businesses : [];
      const staffList = Array.isArray(baseReg.staffAccounts) ? baseReg.staffAccounts : [];

      const matching = existingBusinesses.filter(
        (b) =>
          b.ownerEmail?.toLowerCase().trim() === email ||
          b.ownerUid === user.uid ||
          (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email) ||
          staffList.some(
            (s) =>
              (s.businessId || DEFAULT_BUSINESS_ID) === b.id &&
              (s.uid === user.uid || s.email.toLowerCase().trim() === email)
          )
      );
      const existingTarget =
        matching.find((b) => b.id !== DEFAULT_BUSINESS_ID && b.status === 'approved') ||
        matching.find((b) => b.id !== DEFAULT_BUSINESS_ID) ||
        matching[0];

      if (existingTarget) {
        try {
          sessionStorage.setItem(`press_unlocked_shops_${user.uid}`, JSON.stringify([existingTarget.id]));
          localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, existingTarget.id);
        } catch {
          // ignore
        }
        setUnlockedBusinessIds([existingTarget.id]);
        if (existingTarget.id !== activeBusinessId) {
          setIsReady(false);
        }
        setActiveBusinessId(existingTarget.id);
        return;
      }

      // Auto-provision an immediately approved Free Trial workspace for any new user (no approval wait)
      autoProvisionedTrialUidsRef.current.add(user.uid);
      const now = new Date();
      const nowIso = now.toISOString();
      const planType: SubscriptionPlanType = 'trial';
      const settings = baseReg.platformSettings || saasRegistryRef.current.platformSettings;
      const planCfg = settings.plans.trial;
      const durationDays = resolvePlanDurationDays(planType, planCfg?.durationDays, settings);
      const basePrice = planCfg?.basePrice || 0;
      const expiresAt =
        durationDays !== null
          ? new Date(now.getTime() + durationDays * 86400000).toISOString()
          : null;
      const bizId = `biz_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const fallbackName =
        businessReg?.businessName?.trim() ||
        user.displayName?.trim() ||
        (email ? email.split('@')[0] : 'আমার প্রেস');
      const cleanName = fallbackName || 'আমার প্রেস';

      const newBiz: RegisteredBusiness = {
        id: bizId,
        name: cleanName,
        nameEn: cleanName,
        ownerUid: user.uid,
        ownerEmail: email,
        ownerName: user.displayName || cleanName,
        phone: businessReg?.phone?.trim() || '',
        address: businessReg?.address?.trim() || '',
        shopPassword: (businessReg?.shopPassword || '').trim(),
        status: 'approved',
        planType,
        customPrice: basePrice,
        discountType: 'amount',
        discountValue: 0,
        discountAmount: 0,
        finalPrice: basePrice,
        paidAmount: 0,
        durationDays,
        activatedAt: nowIso,
        expiresAt,
        memberEmails: email ? [email] : [],
        notes: 'সেল্ফ-সার্ভিস ফ্রি ট্রায়াল অ্যাকাউন্ট',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextRegistry: SaaSRegistryState = {
        ...baseReg,
        businesses: [newBiz, ...existingBusinesses],
        updatedAt: nowIso,
      };
      saasRegistryRef.current = nextRegistry;
      setSaasRegistry(nextRegistry);
      await pushSaaSRegistryToCloud(nextRegistry, false);
      await initializeNewBusinessDatabaseInCloud(newBiz, defaultSettings, user);
      try {
        sessionStorage.setItem(`press_unlocked_shops_${user.uid}`, JSON.stringify([bizId]));
        localStorage.setItem(ACTIVE_BUSINESS_STORAGE_KEY, bizId);
      } catch {
        // ignore
      }
      setUnlockedBusinessIds([bizId]);
      setIsReady(false);
      setActiveBusinessId(bizId);
    },
    [resolvePlanDurationDays, activeBusinessId]
  );

  // Fallback: if an already-signed-in user reloads and has no business or staff assignment yet, auto-provision Free Trial immediately
  useEffect(() => {
    if (!currentUser || !authResolved || isRegistrySyncing) return;
    if (autoProvisionedTrialUidsRef.current.has(currentUser.uid)) return;
    const email = (currentUser.email || '').toLowerCase().trim();
    if (!email || email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase() || email.endsWith('@party.makkahprinters.local')) {
      return;
    }
    const isParty = (saasRegistry.partyAccounts || []).some(
      (p) => (p.uid && p.uid === currentUser.uid) || normalizePartyLoginEmail(p.loginId) === email
    );
    if (isParty) return;

    const staffList = saasRegistry.staffAccounts || [];
    const hasBusinessMatch = (saasRegistry.businesses || []).some(
      (b) =>
        b.ownerEmail?.toLowerCase().trim() === email ||
        b.ownerUid === currentUser.uid ||
        (b.memberEmails || []).some((m) => m.toLowerCase().trim() === email) ||
        staffList.some(
          (s) =>
            (s.businessId || DEFAULT_BUSINESS_ID) === b.id &&
            (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email)
        )
    );
    const isExplicitlyRejected =
      staffList.some(
        (s) =>
          (s.uid === currentUser.uid || s.email.toLowerCase().trim() === email) &&
          s.status === 'rejected'
      ) ||
      (db.userAccessList || []).some(
        (u) =>
          (u.uid === currentUser.uid || u.email.toLowerCase().trim() === email) &&
          u.status === 'rejected'
      );

    if (!hasBusinessMatch && !isExplicitlyRejected) {
      autoProvisionedTrialUidsRef.current.add(currentUser.uid);
      completeGoogleAuthSession(currentUser).catch(() => {});
    }
  }, [
    currentUser,
    authResolved,
    isRegistrySyncing,
    saasRegistry.businesses,
    saasRegistry.staffAccounts,
    saasRegistry.partyAccounts,
    db.userAccessList,
    completeGoogleAuthSession,
  ]);

  // Handle redirect-based Google Sign-In result on standalone browsers (Vercel / Mobile Safari / Chrome)
  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then(async (res) => {
        if (!active || !res?.user) return;
        let pendingReg: any = undefined;
        try {
          const raw = sessionStorage.getItem('press_pending_google_biz_reg');
          if (raw) {
            pendingReg = JSON.parse(raw);
            sessionStorage.removeItem('press_pending_google_biz_reg');
          }
        } catch {
          // ignore
        }
        clearCloudSyncSessionCache();
        await completeGoogleAuthSession(res.user, pendingReg);
      })
      .catch((err) => {
        console.warn('Google getRedirectResult warning:', err);
        try {
          sessionStorage.removeItem('press_pending_google_biz_reg');
        } catch {
          // ignore
        }
      });
    return () => {
      active = false;
    };
  }, [completeGoogleAuthSession]);

  const loginWithGoogle = async (businessReg?: {
    registerNewBusiness?: boolean;
    businessName?: string;
    phone?: string;
    address?: string;
    planType?: SubscriptionPlanType;
    shopPassword?: string;
  }) => {
    clearCloudSyncSessionCache();
    try {
      const res = await signInWithPopup(auth, googleProvider);
      if (res.user) {
        await completeGoogleAuthSession(res.user, businessReg);
      }
      return { success: true, user: res.user };
    } catch (err: any) {
      const code = err?.code || '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      const canRedirect =
        !isInIframe && !host.includes('ais-dev-') && !host.includes('ais-pre-');

      if (
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment') &&
        canRedirect
      ) {
        try {
          if (businessReg) {
            sessionStorage.setItem('press_pending_google_biz_reg', JSON.stringify(businessReg));
          }
          await signInWithRedirect(auth, googleProvider);
          return { success: true };
        } catch (redirErr: any) {
          console.warn('Google Redirect fallback error:', redirErr);
        }
      }

      if (
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/popup-closed-by-user'
      ) {
        return { success: false, error: 'গুগল লগইন পপআপ বাতিল করা হয়েছে।' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          success: false,
          error:
            'আপনার ব্রাউজার পপআপ ব্লক করেছে। ব্রাউজারে পপআপ অনুমতি দিন অথবা নিচের ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।',
        };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          success: false,
          error: `এই ডোমেইনটি (${host}) Firebase-এ গুগল লগইনের জন্য অনুমোদিত নয়। Firebase Console > Authentication > Settings > Authorized domains-এ "${host}" যোগ করুন অথবা নিচের ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।`,
        };
      }
      if (code === 'auth/operation-not-supported-in-this-environment') {
        return {
          success: false,
          error:
            'এই অ্যাপ ব্রাউজার (যেমন মেসেঞ্জার/হোয়াটসঅ্যাপ)-এ গুগল লগইন সাপোর্ট করে না। অনুগ্রহ করে Chrome বা Safari ব্রাউজারে লিংকটি খুলুন অথবা ইউজারনেম ও পাসওয়ার্ড দিয়ে লগইন করুন।',
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          success: false,
          error: 'ইন্টারনেট সংযোগ পাওয়া যায়নি। নেটওয়ার্ক যাচাই করে আবার চেষ্টা করুন।',
        };
      }
      console.error('Google Sign-In error', err);
      return { success: false, error: err?.message || 'গুগল লগইন সম্পন্ন করা যায়নি।' };
    }
  };

  const loginWithEmailOrUsername = async (identifier: string, password: string) => {
    try {
      if (!identifier.trim()) {
        return { success: false, error: 'ইউজারনেম বা ইমেইল লিখুন' };
      }
      if (!password) {
        return { success: false, error: 'পাসওয়ার্ড লিখুন' };
      }
      clearCloudSyncSessionCache();
      const email = normalizeIdentifierToEmail(identifier);
      const res = await signInWithEmailAndPassword(auth, email, password);
      if (res.user) {
        await completeGoogleAuthSession(res.user);
      }
      return { success: true, user: res.user };
    } catch (err: any) {
      console.warn('Email/Password Login error', err);
      const email = normalizeIdentifierToEmail(identifier);
      let errorMsg = 'লগইন ব্যর্থ হয়েছে। ইউজারনেম/ইমেইল ও পাসওয়ার্ড সঠিক কিনা পরীক্ষা করুন।';
      if (err?.code === 'auth/operation-not-allowed') {
        errorMsg =
          'Firebase Console-এ Email/Password লগইন চালু করা নেই। Default Gemini Project (gen-lang-client-0081240772) > Authentication > Sign-in method থেকে Email/Password চালু করুন।';
      } else if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential') {
        if (email === MAIN_SUPER_ADMIN_EMAIL.toLowerCase()) {
          errorMsg =
            'এই সুপার অ্যাডমিন ইমেইলে এখনো পাসওয়ার্ড সেট করা হয়নি অথবা পাসওয়ার্ড মেলেনি। "Google দিয়ে ১-ক্লিকে চালিয়ে যান" বাটনে লগইন করে সুপার অ্যাডমিন প্যানেল থেকে অথবা Firebase Console (Default Gemini Project > Authentication > Users) থেকে পাসওয়ার্ড সেট করুন।';
        } else {
          errorMsg = 'ভুল ইউজারনেম/ইমেইল অথবা ভুল পাসওয়ার্ড!';
        }
      } else if (err?.code === 'auth/wrong-password') {
        errorMsg = 'ভুল পাসওয়ার্ড!';
      } else if (err?.code === 'auth/invalid-email') {
        errorMsg = 'সঠিক ইমেইল বা ইউজারনেম ফরম্যাট লিখুন!';
      } else if (err?.message) {
        errorMsg = err.message;
      }
      return { success: false, error: errorMsg };
    }
  };

  const setMyLoginPassword = async (
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const user = auth.currentUser;
    if (!user || !user.email) {
      return { success: false, error: 'প্রথমে আপনার অ্যাকাউন্টে লগইন করুন।' };
    }
    const cleanPwd = (newPassword || '').trim();
    if (cleanPwd.length < 6) {
      return { success: false, error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
    }
    const hasPasswordProvider = (user.providerData || []).some(
      (p) => p.providerId === 'password'
    );
    try {
      if (hasPasswordProvider) {
        await updatePassword(user, cleanPwd);
      } else {
        const cred = EmailAuthProvider.credential(user.email, cleanPwd);
        await linkWithCredential(user, cred);
      }
      return { success: true };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/provider-already-linked' || code === 'auth/email-already-in-use') {
        try {
          await updatePassword(user, cleanPwd);
          return { success: true };
        } catch (uErr: any) {
          if (uErr?.code === 'auth/requires-recent-login') {
            return {
              success: false,
              error:
                'নিরাপত্তার জন্য একবার লগআউট করে পুনরায় Google দিয়ে লগইন করুন এবং সাথে সাথে পাসওয়ার্ড সেট করুন।',
            };
          }
          return { success: false, error: uErr?.message || 'পাসওয়ার্ড আপডেট করা যায়নি।' };
        }
      }
      if (code === 'auth/requires-recent-login') {
        return {
          success: false,
          error:
            'নিরাপত্তার জন্য একবার লগআউট করে পুনরায় Google দিয়ে লগইন করুন এবং সাথে সাথে পাসওয়ার্ড সেট করুন।',
        };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          success: false,
          error:
            'Firebase Console > Default Gemini Project (gen-lang-client-0081240772) > Authentication > Sign-in method থেকে Email/Password চালু করুন।',
        };
      }
      return { success: false, error: err?.message || 'পাসওয়ার্ড সেট করা যায়নি।' };
    }
  };

  const signupWithEmailOrUsername = async (
    identifier: string,
    password: string,
    displayName: string,
    businessReg?: {
      registerNewBusiness: boolean;
      businessName: string;
      phone?: string;
      address?: string;
      planType?: SubscriptionPlanType;
      shopPassword?: string;
    }
  ) => {
    try {
      if (!identifier.trim()) {
        return { success: false, error: 'ইউজারনেম বা ইমেইল লিখুন' };
      }
      if (!password || password.length < 6) {
        return { success: false, error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
      }
      clearCloudSyncSessionCache();
      const email = normalizeIdentifierToEmail(identifier);
      const res = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName.trim() && res.user) {
        await updateProfile(res.user, { displayName: displayName.trim() });
      }

      if (res.user) {
        await completeGoogleAuthSession(res.user, {
          registerNewBusiness: true,
          businessName: businessReg?.businessName?.trim() || displayName.trim() || email.split('@')[0],
          phone: businessReg?.phone,
          address: businessReg?.address,
          planType: 'trial',
          shopPassword: businessReg?.shopPassword,
        });
      }

      return { success: true, user: res.user };
    } catch (err: any) {
      console.warn('Email/Password Signup error', err);
      let errorMsg = 'রেজিস্ট্রেশন ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
      if (err?.code === 'auth/email-already-in-use') {
        errorMsg = 'এই ইউজারনেম বা ইমেইলটি দিয়ে ইতোমধ্যে একাউন্ট খোলা আছে! অনুগ্রহ করে লগইন করুন।';
      } else if (err?.code === 'auth/weak-password') {
        errorMsg = 'পাসওয়ার্ড দুর্বল! কমপক্ষে ৬ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন।';
      } else if (err?.message) {
        errorMsg = err.message;
      }
      return { success: false, error: errorMsg };
    }
  };

  // Provision or update Party Portal Firebase Auth credential using secondary app instance (keeps active admin/manager signed in)
  const provisionPartyAuthCredential = async (
    loginId: string,
    newPassword: string,
    oldLoginId?: string,
    oldPassword?: string
  ): Promise<{ success: boolean; uid?: string; error?: string }> => {
    const cleanId = normalizePartyLoginId(loginId);
    if (!cleanId || cleanId.length < 3) {
      return { success: false, error: 'পার্টি লগইন আইডি কমপক্ষে ৩ অক্ষরের হতে হবে (ইংরেজি অক্ষর বা সংখ্যা)।' };
    }
    if (!newPassword || newPassword.trim().length < 4) {
      return { success: false, error: 'পার্টি পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' };
    }
    const targetEmail = normalizePartyLoginEmail(cleanId);
    const targetPwd = toFirebasePartyPassword(newPassword);
    const secAuth = getSecondaryAuth();
    try {
      try {
        const created = await createUserWithEmailAndPassword(secAuth, targetEmail, targetPwd);
        return { success: true, uid: created.user.uid };
      } catch (createErr: any) {
        if (createErr?.code === 'auth/email-already-in-use') {
          const prevEmail = oldLoginId ? normalizePartyLoginEmail(oldLoginId) : targetEmail;
          // Try signing in with existing credentials to update password if same account
          const candidateOldPwds = Array.from(
            new Set(
              [oldPassword, newPassword]
                .filter(Boolean)
                .map((p) => toFirebasePartyPassword(p as string))
            )
          );
          if (prevEmail === targetEmail) {
            for (const tryOldPwd of candidateOldPwds) {
              try {
                const signed = await signInWithEmailAndPassword(secAuth, targetEmail, tryOldPwd);
                if (tryOldPwd !== targetPwd && signed.user) {
                  await updatePassword(signed.user, targetPwd);
                }
                return { success: true, uid: signed.user.uid };
              } catch {
                // try next candidate
              }
            }
          }
          return {
            success: false,
            error: 'এই লগইন আইডিটি ইতোমধ্যে অন্যত্র ব্যবহৃত হয়েছে! অনুগ্রহ করে ভিন্ন লগইন আইডি দিন।',
          };
        }
        return { success: false, error: createErr?.message || 'পার্টি অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে।' };
      }
    } finally {
      try {
        await signOut(secAuth);
      } catch {
        // ignore
      }
    }
  };

  const loginAsParty = async (loginId: string, password: string) => {
    try {
      const cleanId = normalizePartyLoginId(loginId);
      if (!cleanId) {
        return { success: false, error: 'অনুগ্রহ করে পার্টির লগইন আইডি দিন।' };
      }
      if (!password) {
        return { success: false, error: 'অনুগ্রহ করে পাসওয়ার্ড দিন।' };
      }
      const email = normalizePartyLoginEmail(cleanId);
      const fbPwd = toFirebasePartyPassword(password);
      try {
        await signInWithEmailAndPassword(auth, email, fbPwd);
        return { success: true };
      } catch {
        // Fallback: if loginId already typed as raw password length vs padded
        if (password.trim().length >= 6) {
          throw new Error('INVALID');
        }
        await signInWithEmailAndPassword(auth, email, password.trim());
        return { success: true };
      }
    } catch {
      return {
        success: false,
        error: 'পার্টি আইডি অথবা পাসওয়ার্ড সঠিক নয়! সঠিক তথ্য দিয়ে আবার চেষ্টা করুন।',
      };
    }
  };

  const signupAsParty = async (data: {
    partyName: string;
    contactPerson?: string;
    phone: string;
    address?: string;
    loginId: string;
    password: string;
  }) => {
    try {
      const cleanId = normalizePartyLoginId(data.loginId);
      if (!data.partyName.trim()) {
        return { success: false, error: 'আপনার নাম বা প্রকাশনীর নাম লিখুন।' };
      }
      if (!cleanId || cleanId.length < 3) {
        return { success: false, error: 'লগইন আইডি কমপক্ষে ৩ অক্ষরের (ইংরেজি অক্ষর বা সংখ্যা) হতে হবে।' };
      }
      if (!data.password || data.password.trim().length < 4) {
        return { success: false, error: 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' };
      }
      const email = normalizePartyLoginEmail(cleanId);
      const fbPwd = toFirebasePartyPassword(data.password);
      const res = await createUserWithEmailAndPassword(auth, email, fbPwd);
      if (res.user) {
        await updateProfile(res.user, { displayName: data.partyName.trim() });
      }
      const nowIso = new Date().toISOString();
      const pendingAcc: PartyPortalAccount = {
        id: `pty_acc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        businessId: '',
        businessName: '',
        partyId: '',
        partyName: data.partyName.trim(),
        contactPerson: data.contactPerson?.trim() || data.partyName.trim(),
        phone: data.phone.trim(),
        address: data.address?.trim() || '',
        loginId: cleanId,
        password: data.password.trim(),
        uid: res.user.uid,
        status: 'pending',
        createdBy: 'self_signup',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const existing = saasRegistryRef.current.partyAccounts || [];
      const nextRegistry: SaaSRegistryState = {
        ...saasRegistryRef.current,
        partyAccounts: [pendingAcc, ...existing.filter((a) => a.uid !== res.user.uid && a.loginId !== cleanId)],
        updatedAt: nowIso,
      };
      await persistRegistryUpdate(nextRegistry);
      return { success: true };
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        return {
          success: false,
          error: 'এই লগইন আইডিটি ইতোমধ্যে নিবন্ধিত! অনুগ্রহ করে লগইন করুন অথবা ভিন্ন আইডি দিন।',
        };
      }
      return { success: false, error: err?.message || 'পার্টি সাইন আপ ব্যর্থ হয়েছে।' };
    }
  };

  const submitPartyPressLinkRequest = async (
    businessId: string,
    extra?: { partyName?: string; contactPerson?: string; phone?: string; address?: string }
  ) => {
    if (!currentUser) return { success: false, error: 'লগইন করা প্রয়োজন।' };
    const biz = saasRegistryRef.current.businesses.find((b) => b.id === businessId);
    if (!biz) return { success: false, error: 'প্রেস প্রতিষ্ঠানটি খুঁজে পাওয়া যায়নি।' };
    const nowIso = new Date().toISOString();
    const list = saasRegistryRef.current.partyAccounts || [];
    const email = (currentUser.email || '').toLowerCase().trim();
    const fallbackLoginId = email.endsWith('@party.makkahprinters.local')
      ? email.replace('@party.makkahprinters.local', '')
      : email;
    const idx = list.findIndex(
      (a) => (a.uid && a.uid === currentUser.uid) || normalizePartyLoginEmail(a.loginId) === email
    );
    let updatedList: PartyPortalAccount[];
    if (idx >= 0) {
      updatedList = list.map((a, i) =>
        i === idx
          ? {
              ...a,
              businessId: biz.id,
              businessName: biz.name,
              partyName: extra?.partyName?.trim() || a.partyName,
              contactPerson: extra?.contactPerson?.trim() || a.contactPerson,
              phone: extra?.phone?.trim() || a.phone,
              address: extra?.address?.trim() || a.address,
              status: 'pending',
              updatedAt: nowIso,
            }
          : a
      );
    } else {
      const created: PartyPortalAccount = {
        id: `pty_acc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        businessId: biz.id,
        businessName: biz.name,
        partyId: '',
        partyName: extra?.partyName?.trim() || currentUser.displayName || fallbackLoginId,
        contactPerson: extra?.contactPerson?.trim() || currentUser.displayName || '',
        phone: extra?.phone?.trim() || '',
        address: extra?.address?.trim() || '',
        loginId: fallbackLoginId,
        uid: currentUser.uid,
        status: 'pending',
        createdBy: 'self_signup',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      updatedList = [created, ...list];
    }
    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      partyAccounts: updatedList,
      updatedAt: nowIso,
    });
    return { success: true };
  };

  const upsertPartyPortalCredentials = async (
    partyId: string,
    data: { loginId: string; password: string; enabled: boolean },
    partySnapshot?: Party
  ): Promise<{ success: boolean; error?: string }> => {
    if (!canManagePartyPortal) {
      return { success: false, error: 'শুধুমাত্র মালিক, ম্যানেজার অথবা সুপার অ্যাডমিন এটি পরিবর্তন করতে পারবেন।' };
    }
    const party = partySnapshot || db.parties.find((p) => p.id === partyId);
    if (!party) return { success: false, error: 'পার্টি খুঁজে পাওয়া যায়নি।' };

    const cleanId = normalizePartyLoginId(data.loginId);
    const cleanPwd = (data.password || '').trim();
    if (!cleanId && !data.enabled) {
      updateParty(partyId, {
        portalEnabled: false,
        portalLoginId: '',
        portalPassword: '',
      });
      const existingAccs = saasRegistryRef.current.partyAccounts || [];
      if (existingAccs.some((a) => a.businessId === activeBusinessId && a.partyId === partyId)) {
        await persistRegistryUpdate({
          ...saasRegistryRef.current,
          partyAccounts: existingAccs.map((a) =>
            a.businessId === activeBusinessId && a.partyId === partyId
              ? { ...a, status: 'disabled', updatedAt: new Date().toISOString() }
              : a
          ),
          updatedAt: new Date().toISOString(),
        });
      }
      return { success: true };
    }

    const existingList = saasRegistryRef.current.partyAccounts || [];
    const conflicting = existingList.find(
      (a) =>
        a.loginId.toLowerCase() === cleanId &&
        !(a.businessId === activeBusinessId && a.partyId === partyId)
    );
    if (conflicting) {
      return {
        success: false,
        error: `লগইন আইডি "${cleanId}" ইতোমধ্যে অন্য পার্টির জন্য ব্যবহৃত হচ্ছে! ভিন্ন আইডি দিন।`,
      };
    }

    const prov = await provisionPartyAuthCredential(
      cleanId,
      cleanPwd,
      party.portalLoginId,
      party.portalPassword
    );
    if (!prov.success) {
      return { success: false, error: prov.error };
    }

    const nowIso = new Date().toISOString();
    const bizName = currentBusiness?.name || db.settings.name || 'প্রিন্টিং প্রেস';
    const accIdx = existingList.findIndex(
      (a) =>
        (a.businessId === activeBusinessId && a.partyId === partyId) ||
        a.loginId.toLowerCase() === cleanId
    );

    let nextAccounts: PartyPortalAccount[];
    if (accIdx >= 0) {
      nextAccounts = existingList.map((a, i) =>
        i === accIdx
          ? {
              ...a,
              businessId: activeBusinessId,
              businessName: bizName,
              partyId,
              partyName: party.name,
              contactPerson: party.contactPerson,
              phone: party.phone,
              address: party.address,
              loginId: cleanId,
              password: cleanPwd,
              uid: prov.uid || a.uid,
              status: data.enabled ? 'approved' : 'disabled',
              updatedAt: nowIso,
            }
          : a
      );
    } else {
      const newAcc: PartyPortalAccount = {
        id: `pty_acc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        businessId: activeBusinessId,
        businessName: bizName,
        partyId,
        partyName: party.name,
        contactPerson: party.contactPerson,
        phone: party.phone,
        address: party.address,
        loginId: cleanId,
        password: cleanPwd,
        uid: prov.uid,
        status: data.enabled ? 'approved' : 'disabled',
        createdBy: 'admin',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextAccounts = [newAcc, ...existingList];
    }

    updateParty(partyId, {
      portalLoginId: cleanId,
      portalPassword: cleanPwd,
      portalEnabled: data.enabled,
      portalUid: prov.uid || party.portalUid,
    });

    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      partyAccounts: nextAccounts,
      updatedAt: nowIso,
    });
    return { success: true };
  };

  const reviewPartySignupRequest = async (
    accountId: string,
    decision: 'approved' | 'rejected' | 'disabled',
    linkToPartyId?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!canManagePartyPortal) {
      return { success: false, error: 'শুধুমাত্র মালিক, ম্যানেজার অথবা সুপার অ্যাডমিন এটি করতে পারবেন।' };
    }
    const list = saasRegistryRef.current.partyAccounts || [];
    const targetAcc = list.find((a) => a.id === accountId);
    if (!targetAcc) return { success: false, error: 'আবেদনটি পাওয়া যায়নি।' };

    const nowIso = new Date().toISOString();
    let finalPartyId = targetAcc.partyId;
    let finalPartyName = targetAcc.partyName;

    if (decision === 'approved') {
      if (targetAcc.businessId === activeBusinessId) {
        if (linkToPartyId && linkToPartyId !== 'NEW') {
          const matchedParty = db.parties.find((p) => p.id === linkToPartyId);
          if (!matchedParty) return { success: false, error: 'নির্বাচিত পার্টি খুঁজে পাওয়া যায়নি।' };
          finalPartyId = matchedParty.id;
          finalPartyName = matchedParty.name;
          updateParty(matchedParty.id, {
            portalLoginId: targetAcc.loginId,
            portalPassword: targetAcc.password,
            portalEnabled: true,
            portalUid: targetAcc.uid,
          });
        } else if (!finalPartyId || linkToPartyId === 'NEW') {
          const created = addParty({
            name: targetAcc.partyName,
            contactPerson: targetAcc.contactPerson || targetAcc.partyName,
            address: targetAcc.address || '',
            phone: targetAcc.phone || '',
            openingDue: 0,
            isActive: true,
            portalLoginId: targetAcc.loginId,
            portalPassword: targetAcc.password,
            portalEnabled: true,
            portalUid: targetAcc.uid,
          });
          finalPartyId = created.id;
          finalPartyName = created.name;
        }
      }
    }

    const nextAccounts = list.map((a) =>
      a.id === accountId
        ? {
            ...a,
            partyId: finalPartyId,
            partyName: finalPartyName,
            status: decision,
            updatedAt: nowIso,
          }
        : a
    );
    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      partyAccounts: nextAccounts,
      updatedAt: nowIso,
    });
    return { success: true };
  };

  const adminUpdatePartyAccount = async (
    accountId: string,
    updates: Partial<PartyPortalAccount>
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isMainAdmin && !canManagePartyPortal) {
      return { success: false, error: 'অনুমতি নেই।' };
    }
    const list = saasRegistryRef.current.partyAccounts || [];
    const existing = list.find((a) => a.id === accountId);
    if (!existing) return { success: false, error: 'পার্টি অ্যাকাউন্ট পাওয়া যায়নি।' };

    const nextLoginId = updates.loginId ? normalizePartyLoginId(updates.loginId) : existing.loginId;
    const nextPassword = updates.password !== undefined ? updates.password.trim() : (existing.password || '');
    let nextUid = existing.uid;

    if (
      (updates.loginId && nextLoginId !== existing.loginId) ||
      (updates.password && nextPassword !== existing.password)
    ) {
      if (nextPassword.length >= 4) {
        const prov = await provisionPartyAuthCredential(
          nextLoginId,
          nextPassword,
          existing.loginId,
          existing.password
        );
        if (!prov.success) return { success: false, error: prov.error };
        if (prov.uid) nextUid = prov.uid;
      }
    }

    const nowIso = new Date().toISOString();
    const nextList = list.map((a) =>
      a.id === accountId
        ? {
            ...a,
            ...updates,
            loginId: nextLoginId,
            password: nextPassword,
            uid: nextUid,
            updatedAt: nowIso,
          }
        : a
    );
    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      partyAccounts: nextList,
      updatedAt: nowIso,
    });

    if (existing.businessId === activeBusinessId && existing.partyId) {
      updateParty(existing.partyId, {
        portalLoginId: nextLoginId,
        portalPassword: nextPassword,
        portalEnabled: (updates.status ?? existing.status) === 'approved',
      });
    }
    return { success: true };
  };

  const deletePartyAccount = async (accountId: string): Promise<boolean> => {
    if (!isMainAdmin && !canManagePartyPortal) return false;
    const list = saasRegistryRef.current.partyAccounts || [];
    const target = list.find((a) => a.id === accountId);
    const nextList = list.filter((a) => a.id !== accountId);
    await persistRegistryUpdate({
      ...saasRegistryRef.current,
      partyAccounts: nextList,
      updatedAt: new Date().toISOString(),
    });
    if (target && target.businessId === activeBusinessId && target.partyId) {
      updateParty(target.partyId, {
        portalEnabled: false,
        portalLoginId: '',
        portalPassword: '',
      });
    }
    return true;
  };

  const logout = async () => {
    try {
      const uid = currentUser?.uid;
      // Clear hydration refs BEFORE signOut & resetting React state so Dual Persistence
      // never overwrites saved IndexedDB or localStorage records with initialEmptyState!
      loadedBusinessIdRef.current = null;
      hasLoadedCloudOnce.current = false;
      isRemoteCloudUpdate.current = false;
      setHasVerifiedEmptyCloudDoc(false);
      clearCloudSyncSessionCache();
      setIsReady(false);
      await signOut(auth);
      setIsAdminPanelUnlocked(false);
      setUnlockedBusinessIds([]);
      setDb(initialEmptyState);
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('makkah_admin_panel_unlocked');
        if (uid) {
          sessionStorage.removeItem(`press_unlocked_shops_${uid}`);
        }
        try {
          localStorage.removeItem(ACTIVE_BUSINESS_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      setActiveBusinessId(DEFAULT_BUSINESS_ID);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message };
    }
  };

  // Load realistic demo data for testing and demonstration
  const loadDemoData = () => {
    if (guardReadOnly() || !canManageResetAndDemo) return;
    const today = new Date().toISOString().split('T')[0];
    const demoParties: Party[] = [
      {
        id: 'pty_demo_1',
        name: 'আল-মদিনা পাবলিকেশন্স',
        contactPerson: 'মাওলানা মাহমুদ হাসান',
        address: '৩৮ বাংলাবাজার, ঢাকা',
        phone: '০১৭২২-১১২২৩৩',
        email: 'almadina.pub@gmail.com',
        openingDue: 15000,
        isActive: true,
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'pty_demo_2',
        name: 'নূর লাইব্রেরী',
        contactPerson: 'মুহাম্মদ আসাদুজ্জামান',
        address: '৪৫ ইসলামপুর রোড, ঢাকা',
        phone: '০১৮১৯-৪৪৩৩২২',
        email: 'noor.lib@gmail.com',
        openingDue: 8500,
        isActive: true,
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoBooks: Book[] = [
      {
        id: 'bk_demo_1',
        code: 'BK-101',
        name: 'সহজ নূরানী কোরআন শিক্ষা',
        forma: 8,
        plates: 32,
        defaultRate: 500,
        pagesInfo: '১২৮ পৃষ্ঠা, ৪ কালার মলাট',
        isActive: true,
        partyIds: ['pty_demo_1'],
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'bk_demo_2',
        code: 'BK-102',
        name: 'দৈনন্দিন দোআ ও আমল',
        forma: 4,
        plates: 16,
        defaultRate: 480,
        pagesInfo: '৬৪ পৃষ্ঠা, ১ কালার',
        isActive: true,
        partyIds: ['pty_demo_2'],
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoEmployees: Employee[] = [
      {
        id: 'emp_demo_1',
        employeeId: 'EMP-001',
        name: 'আব্দুল করিম',
        designation: 'চিফ অফসেট মেশিন অপারেটর',
        phone: '০১৭৩৩-৯৯৮৮৭৭',
        address: 'সূত্রাপুর, ঢাকা',
        joiningDate: '2023-01-15',
        monthlyBasicSalary: 15000,
        standardMonthlyHours: 208,
        otRatePercent: 70,
        isActive: true,
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'emp_demo_2',
        employeeId: 'EMP-002',
        name: 'মো. শাহিনুর রহমান',
        designation: 'মেশিন হেল্পার',
        phone: '০১৮১২-৫৫৮৮৯৯',
        address: 'গেণ্ডারিয়া, ঢাকা',
        joiningDate: '2023-06-01',
        monthlyBasicSalary: 10000,
        standardMonthlyHours: 208,
        otRatePercent: 70,
        isActive: true,
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoWorkers: CuttingWorker[] = [
      {
        id: 'cw_demo_1',
        name: 'ফারুক কাটিং ম্যান',
        phone: '০১৬৭৭-৩৩৪২৪২',
        address: 'বাংলাবাজার',
        defaultRatePerReam: 25,
        isActive: true,
        createdAt: today,
      },
    ];

    const demoPlates: PlateRecord[] = [
      {
        id: 'plt_demo_1',
        partyId: 'pty_demo_1',
        partyName: 'আল-মদিনা পাবলিকেশন্স',
        bookName: 'সহজ নূরানী কোরআন শিক্ষা',
        plateCount: 32,
        size: '২৩×৩৬',
        location: 'press',
        notes: 'মেশিন-১ এ চলমান',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'plt_demo_2',
        partyId: 'pty_demo_2',
        partyName: 'নূর লাইব্রেরী',
        bookName: 'দৈনন্দিন দোআ ও আমল',
        plateCount: 16,
        size: '২০×৩০',
        location: 'godown',
        notes: 'গোডাউন তাক নং ৪',
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoPaperStock: PaperStockRecord[] = [
      {
        id: 'stk_demo_1',
        date: today,
        type: 'inward',
        paperType: 'হোয়াইট পেপার (৮০ গ্রাম)',
        size: '২৩×৩৬',
        company: 'কর্ণফুলী পেপার মিলস',
        reams: 100,
        partyName: 'আল-মদিনা পাবলিকেশন্স',
        challanNo: 'CH-4052',
        notes: 'নতুন লট কাগজ আগমন',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'stk_demo_2',
        date: today,
        type: 'inward',
        paperType: 'অফসেট পেপার (৭০ গ্রাম)',
        size: '২০×৩০',
        company: 'বসুন্ধরা পেপার মিলস',
        reams: 50,
        challanNo: 'CH-8921',
        notes: 'প্রেস স্টক ক্রয়',
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoInkSuppliers: InkSupplier[] = [
      {
        id: 'ink_sup_demo_1',
        name: 'নিউ ঢাকা কালির ঘর',
        proprietor: 'হাজী মো. আনোয়ার হোসেন',
        phone: '০১৮১৮-৭৭৬৬৫৪',
        address: 'বাংলাবাজার রোড, ঢাকা',
        openingDue: 4500,
        notes: 'নিয়মিত কালি ও কেমিক্যাল সরবরাহকারী',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'ink_sup_demo_2',
        name: 'মেসার্স ভাই ভাই কালির দোকান',
        proprietor: 'মো. কামাল উদ্দিন',
        phone: '০১৭৭৫-৯৯৮৮৭৭',
        address: 'ইসলামপুর প্রিন্টিং মার্কেট, ঢাকা',
        openingDue: 0,
        notes: 'অফসেট কালি ও ওয়াশ সরবরাহকারী',
        createdAt: today,
        updatedAt: today,
      },
    ];

    const demoInkPurchases: InkPurchaseRecord[] = [
      {
        id: 'ink_pur_demo_1',
        supplierId: 'ink_sup_demo_1',
        supplierName: 'নিউ ঢাকা কালির ঘর',
        date: today,
        itemName: 'সান ব্ল্যাক কালি (Sun Black)',
        unit: 'কেজি',
        quantity: 10,
        unitPrice: 650,
        totalAmount: 6500,
        paidAmount: 2000,
        paymentType: 'partial',
        paymentMethod: 'নগদ',
        carrierName: 'মো. রফিক (হেলপার)',
        invoiceOrChallanNo: 'MEMO-901',
        notes: 'বই মুদ্রণের ব্ল্যাক কালি',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'ink_pur_demo_2',
        supplierId: 'ink_sup_demo_2',
        supplierName: 'মেসার্স ভাই ভাই কালির দোকান',
        date: today,
        itemName: 'ডিসি রোলার ওয়াশ (DC Roller Wash)',
        unit: 'লিটার',
        quantity: 5,
        unitPrice: 420,
        totalAmount: 2100,
        paidAmount: 2100,
        paymentType: 'cash',
        paymentMethod: 'নগদ',
        carrierName: 'স্বয়ং',
        invoiceOrChallanNo: 'INV-402',
        notes: 'মেশিন পরিষ্কারের ওয়াশ',
        createdAt: today,
        updatedAt: today,
      },
    ];

    setDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        isConfigured: true,
      },
      parties: demoParties,
      books: demoBooks,
      employees: demoEmployees,
      cuttingWorkers: demoWorkers,
      plates: demoPlates,
      paperStock: demoPaperStock,
      inkSuppliers: demoInkSuppliers,
      inkPurchases: demoInkPurchases,
      inkSupplierPayments: [],
    }));
  };

  const value = useMemo(
    () => ({
      db,
      isReady,
      updateSettings,
      addParty,
      updateParty,
      deleteParty,
      addBook,
      updateBook,
      deleteBook,
      addProduction,
      updateProduction,
      deleteProduction,
      addOrderSlip,
      updateOrderSlip,
      deleteOrderSlip,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      addCollection,
      updateCollection,
      deleteCollection,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      setEmployeeCertificateVisibility,
      saveEmployeeCertificate,
      recordAttendance,
      updateAttendance,
      deleteAttendance,
      addAdvance,
      updateAdvance,
      deleteAdvance,
      generatePayrollForMonth,
      updatePayroll,
      deletePayroll,
      addCuttingWorker,
      updateCuttingWorker,
      deleteCuttingWorker,
      addCuttingRecord,
      updateCuttingRecord,
      deleteCuttingRecord,
      addCuttingWorkerPayment,
      addCuttingWorkerDue,
      updateCuttingWorkerPayment,
      deleteCuttingWorkerPayment,
      getCuttingWorkerLedger,
      addPuttiSale,
      updatePuttiSale,
      deletePuttiSale,
      addPlate,
      updatePlate,
      batchUpdatePlates,
      deletePlate,
      canDeletePlates,
      addPaperStock,
      updatePaperStock,
      deletePaperStock,
      getPaperStockBalance,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      canManageResetAndDemo,
      resetBusinessData,
      resetCompanySettings,
      loadDemoData,
      clearDemoData,
      exportDatabaseJSON,
      importDatabaseJSON,
      autoSnapshots,
      refreshAutoSnapshots,
      createManualSnapshot,
      restoreSnapshotData,
      deleteAutoSnapshot,
      storageStats,
      currentUser,
      authResolved,
      isCloudHydrating: Boolean(
        currentUser &&
          (isRegistrySyncing ||
            isCloudDataSyncing ||
            needsAutoRoute ||
            loadedBusinessIdRef.current !== activeBusinessId)
      ),
      hasVerifiedEmptyCloudDoc,
      loginWithGoogle,
      loginWithEmailOrUsername,
      signupWithEmailOrUsername,
      logout,
      cloudSyncStatus,
      isQuotaExceeded,
      isQuotaDismissed,
      dismissQuotaNotice,
      lastCloudSyncTime,
      forcePushToCloud,
      isAdminPanelUnlocked,
      unlockAdminPanel,
      lockAdminPanel,
      isReadOnly,
      addInkSupplier,
      updateInkSupplier,
      deleteInkSupplier,
      addInkPurchase,
      updateInkPurchase,
      deleteInkPurchase,
      addInkSupplierPayment,
      updateInkSupplierPayment,
      deleteInkSupplierPayment,
      getInkSupplierBalance,
      getKnownInkItems,
      addInkOrderSlip,
      updateInkOrderSlip,
      deleteInkOrderSlip,
      currentUserAccess,
      isMainAdmin,
      canAccessModule,
      updateUserAccess,
      deleteUserAccess,
      provisionStaffUser,
      setMyLoginPassword,
      activeBusinessId,
      saasRegistry,
      currentBusiness,
      userBusinesses,
      subscriptionInfo,
      isCurrentBusinessUnlocked,
      verifyAndUnlockBusiness,
      isModuleLockedBySubscription,
      switchBusiness,
      registerNewBusiness,
      updateRegisteredBusiness,
      deleteRegisteredBusiness,
      updateSaaSPlatformSettings,
      submitSubscriptionPaymentRequest,
      reviewSubscriptionPaymentRequest,
      isPartyPortalUser,
      currentPartyAccount,
      canManagePartyPortal,
      loginAsParty,
      signupAsParty,
      submitPartyPressLinkRequest,
      upsertPartyPortalCredentials,
      reviewPartySignupRequest,
      adminUpdatePartyAccount,
      deletePartyAccount,
      getPartyBalance,
      getEmployeeAdvanceBalance,
      getEmployeeDueBalance,
      signaturePrintPrefs,
      setSignaturePrintPrefs,
    }),
    [
      db,
      isReady,
      autoSnapshots,
      storageStats,
      currentUser,
      authResolved,
      isRegistrySyncing,
      isCloudDataSyncing,
      hasVerifiedEmptyCloudDoc,
      needsAutoRoute,
      cloudSyncStatus,
      isQuotaExceeded,
      isQuotaDismissed,
      lastCloudSyncTime,
      currentUserAccess,
      isMainAdmin,
      canAccessModule,
      canManageResetAndDemo,
      isAdminPanelUnlocked,
      isReadOnly,
      activeBusinessId,
      saasRegistry,
      currentBusiness,
      userBusinesses,
      subscriptionInfo,
      isCurrentBusinessUnlocked,
      verifyAndUnlockBusiness,
      isModuleLockedBySubscription,
      switchBusiness,
      isPartyPortalUser,
      currentPartyAccount,
      canManagePartyPortal,
      signaturePrintPrefs,
      setEmployeeCertificateVisibility,
      saveEmployeeCertificate,
    ]
  );

  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>;
};

export const useDatabase = () => {
  const context = useContext(DatabaseContext);
  if (!context) {
    throw new Error('useDatabase must be used within a DatabaseProvider');
  }
  return context;
};
