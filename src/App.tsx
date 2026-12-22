import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  ReceiptText,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { DocumentModal, type BrandedDocument } from './components/DocumentModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrderFormModal } from './components/OrderModals';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SafeImage } from './components/SafeImage';
import {
  AUTHORIZED_OWNER_EMAIL,
  auth,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
} from './lib/firebase';
import { getDefaultSettings, seedSampleData } from './lib/firestoreService';
import { AuditLogPage } from './pages/AuditLogPage';
import { BrandingPage } from './pages/BrandingPage';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { WalletsPage } from './pages/WalletsPage';
import type {
  AuditLog,
  BusinessSettings,
  Category,
  Customer,
  Expense,
  NavTab,
  Order,
  WalletTransaction,
} from './types/models';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'wallets', label: 'Wallets', icon: Wallet },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'branding', label: 'Branding', icon: Palette },
  { id: 'audit', label: 'Audit Log', icon: ShieldCheck },
];

const MOBILE_TABS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'customers', label: 'Clients', icon: Users },
  { id: 'wallets', label: 'Wallets', icon: Wallet },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

function WorkspaceShell({ user }: { user: User }) {
  const ownerId = user.uid;
  const actorEmail = user.email || AUTHORIZED_OWNER_EMAIL;

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<BusinessSettings>(() =>
    getDefaultSettings(ownerId, actorEmail)
  );
  const [hasSettingsDoc, setHasSettingsDoc] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeDoc, setActiveDoc] = useState<BrandedDocument | null>(null);
  const [globalOrderModalOpen, setGlobalOrderModalOpen] = useState(false);
  const [selectedCustomerIdForNav, setSelectedCustomerIdForNav] = useState<string | null>(null);
  const [selectedFolderIdForNav, setSelectedFolderIdForNav] = useState<string | null>(null);
  const [openWalletModal, setOpenWalletModal] = useState(false);
  const [walletPreselectId, setWalletPreselectId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  // Subscribe to owner-scoped Firestore collections with explicit limits
  useEffect(() => {
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 4) setDataLoading(false);
    };

    const unsubSettings = onSnapshot(
      doc(db, 'settings', ownerId),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as BusinessSettings);
          setHasSettingsDoc(true);
        } else {
          setSettings(getDefaultSettings(ownerId, actorEmail));
          setHasSettingsDoc(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `settings/${ownerId}`)
    );

    const unsubCategories = onSnapshot(
      query(
        collection(db, 'categories'),
        where('ownerId', '==', ownerId),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCategories(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
    );

    const unsubCustomers = onSnapshot(
      query(
        collection(db, 'customers'),
        where('ownerId', '==', ownerId),
        limit(300)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }));
        list.sort((a, b) => (b.registrationDate || '').localeCompare(a.registrationDate || '') || a.fullName.localeCompare(b.fullName));
        setCustomers(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubTx = onSnapshot(
      query(
        collection(db, 'walletTransactions'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WalletTransaction, 'id'>),
        }));
        list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setTransactions(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'walletTransactions')
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'orders'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
        list.sort((a, b) => (b.shoppingDate || '').localeCompare(a.shoppingDate || '') || (b.orderNumber || '').localeCompare(a.orderNumber || ''));
        setOrders(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubExpenses = onSnapshot(
      query(
        collection(db, 'expenses'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) }));
        list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setExpenses(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
    );

    const unsubAudit = onSnapshot(
      query(
        collection(db, 'auditLogs'),
        where('ownerId', '==', ownerId),
        limit(200)
      ),
      (snap) => {
        const toMs = (v: unknown) => {
          if (v instanceof Date) return v.getTime();
          if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
            return (v as { toMillis: () => number }).toMillis();
          }
          return Date.now();
        };
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
        list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );

    return () => {
      unsubSettings();
      unsubCategories();
      unsubCustomers();
      unsubTx();
      unsubOrders();
      unsubExpenses();
      unsubAudit();
    };
  }, [ownerId, actorEmail]);

  const activeLabel = useMemo(
    () => NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Overview',
    [activeTab]
  );

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickNewOrder = () => {
    if (customers.length === 0) {
      navigate('customers');
      notify('Register a customer first before creating an order.', 'error');
      return;
    }
    setGlobalOrderModalOpen(true);
  };

  const handleQuickRecordPayment = (customerId?: string) => {
    if (customers.length === 0) {
      navigate('customers');
      notify('Register a customer first before recording a payment.', 'error');
      return;
    }
    setWalletPreselectId(customerId || null);
    setOpenWalletModal(true);
    navigate('wallets');
  };

  const handleSeedSample = async () => {
    try {
      await seedSampleData(ownerId, actorEmail);
      notify('Sample customers, orders, payments, and expenses loaded');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load sample data.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#14201C] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#E2E6E3] z-30">
        <div className="px-5 py-5 border-b border-[#E2E6E3] flex items-center gap-3">
          <SafeImage
            src={settings.logoUrl}
            alt={settings.businessName}
            mode="logo"
            className="w-9 h-9 rounded-lg object-cover"
          />
          <span className="font-display text-xl font-semibold text-[#14201C] truncate">
            {settings.businessName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0E4B3A] text-white'
                    : 'text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E6E3] space-y-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <SafeImage
              src={user.photoURL}
              alt={user.displayName || actorEmail}
              fallbackText={user.displayName || actorEmail}
              mode="avatar"
              className="w-8 h-8 rounded-full object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#14201C] truncate">
                {user.displayName || 'Business Owner'}
              </p>
              <p className="text-[11px] text-[#52615B] truncate">{actorEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#E2E6E3] text-xs font-medium text-[#52615B] hover:bg-[#F1F3F1] hover:text-[#14201C] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-[#14201C]/45"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-72 max-w-[82vw] bg-white h-full border-r border-[#E2E6E3] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E6E3] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <SafeImage
                  src={settings.logoUrl}
                  alt={settings.businessName}
                  mode="logo"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="font-display text-lg font-semibold truncate">
                  {settings.businessName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#52615B] hover:bg-[#F1F3F1]"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-[#0E4B3A] text-white' : 'text-[#52615B] hover:bg-[#F1F3F1]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#E2E6E3]">
              <button
                type="button"
                onClick={() => void logOut()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-[#E2E6E3] text-xs font-medium text-[#52615B]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Clean 3-zone header, compact height for mobile 15% cap) */}
        <header className="no-print sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-[#E2E6E3] px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#52615B] hover:bg-[#F1F3F1] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-[#52615B] truncate">
              <span className="hidden sm:inline">{settings.businessName} / </span>
              <span className="text-[#14201C] font-semibold">{activeLabel}</span>
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline text-xs font-mono text-[#52615B]">
              {settings.currencyCode}
            </span>
            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-4">
              <div className="h-10 w-56 bg-[#E9ECEA] rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 bg-white border border-[#E2E6E3] rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-[#E2E6E3] rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardPage
                  settings={settings}
                  categories={categories}
                  customers={customers}
                  transactions={transactions}
                  orders={orders}
                  expenses={expenses}
                  onNavigate={navigate}
                  onOpenCustomer={(id) => {
                    setSelectedCustomerIdForNav(id);
                    navigate('customers');
                  }}
                  onOpenFolder={(folderId) => {
                    setSelectedFolderIdForNav(folderId);
                    navigate('customers');
                  }}
                  onQuickNewOrder={handleQuickNewOrder}
                  onQuickRecordPayment={() => handleQuickRecordPayment()}
                  onSeedSampleData={handleSeedSample}
                />
              )}
              {activeTab === 'customers' && (
                <CustomersPage
                  ownerId={ownerId}
                  actorEmail={actorEmail}
                  settings={settings}
                  categories={categories}
                  customers={customers}
                  transactions={transactions}
                  orders={orders}
                  initialFolderId={selectedFolderIdForNav}
                  onInitialFolderConsumed={() => setSelectedFolderIdForNav(null)}
                  initialCustomerId={selectedCustomerIdForNav}
                  onInitialCustomerConsumed={() => setSelectedCustomerIdForNav(null)}
                  onOpenDocument={setActiveDoc}
                  onQuickPaymentForCustomer={(id) => handleQuickRecordPayment(id)}
                  onNotify={notify}
                />
              )}
              {activeTab === 'wallets' && (
                <WalletsPage
                  ownerId={ownerId}
                  actorEmail={actorEmail}
                  settings={settings}
                  categories={categories}
                  customers={customers}
                  transactions={transactions}
                  orders={orders}
                  preselectedCustomerId={walletPreselectId}
                  autoOpenModal={openWalletModal}
                  onModalConsumed={() => setOpenWalletModal(false)}
                  onOpenDocument={setActiveDoc}
                  onNotify={notify}
                />
              )}
              {activeTab === 'expenses' && (
                <ExpensesPage
                  ownerId={ownerId}
                  actorEmail={actorEmail}
                  settings={settings}
                  expenses={expenses}
                  onNotify={notify}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsPage
                  settings={settings}
                  categories={categories}
                  customers={customers}
                  transactions={transactions}
                  orders={orders}
                  expenses={expenses}
                  onNotify={notify}
                />
              )}
              {activeTab === 'branding' && (
                <BrandingPage
                  ownerId={ownerId}
                  actorEmail={actorEmail}
                  settings={settings}
                  hasExistingDoc={hasSettingsDoc}
                  onNotify={notify}
                />
              )}
              {activeTab === 'audit' && <AuditLogPage logs={auditLogs} />}
            </>
          )}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (<= 56px tall) */}
      <nav
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#E2E6E3] h-14 grid grid-cols-5"
        aria-label="Mobile navigation"
      >
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
                active ? 'text-[#0E4B3A]' : 'text-[#52615B]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Branded Invoice / Receipt / Statement Modal */}
      <DocumentModal doc={activeDoc} settings={settings} onClose={() => setActiveDoc(null)} />

      {/* Global Order Modal (triggered from Dashboard + New Order shortcut) */}
      <OrderFormModal
        open={globalOrderModalOpen}
        onClose={() => setGlobalOrderModalOpen(false)}
        ownerId={ownerId}
        actorEmail={actorEmail}
        settings={settings}
        customers={customers}
        transactions={transactions}
        orders={orders}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed bottom-16 lg:bottom-5 right-4 z-50 px-4 py-2.5 rounded-lg text-xs font-medium text-white shadow-lg transition-opacity ${
            toast.tone === 'error' ? 'bg-red-700' : 'bg-[#0E4B3A]'
          }`}
          role="status"
        >
          {toast.msg}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-semibold text-[#0E4B3A]">Chooby la prospera</p>
          <p className="text-xs text-[#52615B]">Loading secure workspace...</p>
        </div>
      </div>
    );
  }

  const isAuthorizedOwner =
    user &&
    user.emailVerified &&
    (user.email || '').toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase();

  return (
    <ErrorBoundary>
      {!user ? (
        <AuthGate />
      ) : !isAuthorizedOwner ? (
        <AuthGate unauthorizedEmail={user.email || 'Unknown account'} />
      ) : (
        <WorkspaceShell user={user} />
      )}
    </ErrorBoundary>
  );
}
