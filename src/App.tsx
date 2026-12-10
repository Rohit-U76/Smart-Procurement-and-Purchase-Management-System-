import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  FileCheck,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  Search,
  Shield,
  ShoppingBag,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AnalyticsAiView } from './components/AnalyticsAiView.tsx';
import { AuthView } from './components/AuthView.tsx';
import { BudgetsView } from './components/BudgetsView.tsx';
import { ContractsView } from './components/ContractsView.tsx';
import { GovernanceView } from './components/GovernanceView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { InvoicesView } from './components/InvoicesView.tsx';
import {
  NewRequisitionModal,
  type RequisitionFormPayload,
} from './components/NewRequisitionModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { PurchaseOrdersView } from './components/PurchaseOrdersView.tsx';
import { RequisitionsView } from './components/RequisitionsView.tsx';
import { VendorsQuotesView } from './components/VendorsQuotesView.tsx';
import type {
  AppNotification,
  AttachmentMeta,
  AuthUser,
  ProcurementSnapshot,
  Requisition,
  ThemeMode,
  VendorContract,
} from './types/procurement.ts';
import { formatRelativeTime } from './utils/format.ts';

type WorkspaceTab =
  | 'overview'
  | 'requisitions'
  | 'purchase-orders'
  | 'vendors'
  | 'contracts'
  | 'budgets'
  | 'inventory'
  | 'invoices'
  | 'analytics'
  | 'governance';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'requisitions', label: 'Requisitions', icon: ClipboardList },
  { id: 'purchase-orders', label: 'Purchase Orders', icon: ShoppingBag },
  { id: 'vendors', label: 'Vendors & Quotes', icon: Building2 },
  { id: 'contracts', label: 'Contracts & SLAs', icon: FileCheck },
  { id: 'budgets', label: 'Budget & Spend', icon: FileSpreadsheet },
  { id: 'inventory', label: 'Inventory & GRN', icon: Package },
  { id: 'invoices', label: 'Invoices & Pay', icon: Receipt },
  { id: 'analytics', label: 'Analytics & AI', icon: BarChart3 },
  { id: 'governance', label: 'Team & Governance', icon: Shield },
];

const TAB_TITLES: Record<WorkspaceTab, string> = {
  overview: 'Overview',
  requisitions: 'Purchase Requisitions',
  'purchase-orders': 'Purchase Orders',
  vendors: 'Vendors & Quotes',
  contracts: 'Rate Contracts & SLAs',
  budgets: 'Budget & Spend',
  inventory: 'Inventory & Goods Receipts',
  invoices: 'Vendor Invoices & Payments',
  analytics: 'Spend Analytics & AI Assistant',
  governance: 'Team, Rules & Audit Log',
};

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = window.localStorage.getItem('meridian_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('meridian_theme', theme);
  }, [theme]);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [hasExistingUsers, setHasExistingUsers] = useState(true);

  const [snapshot, setSnapshot] = useState<ProcurementSnapshot | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const [showNewReqModal, setShowNewReqModal] = useState(false);
  const [editingRequisition, setEditingRequisition] = useState<Requisition | null>(null);
  const [prefillContract, setPrefillContract] = useState<VendorContract | null>(null);
  const [selectedRequisition, setSelectedRequisition] = useState<Requisition | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Profile & Password Modal
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileDepartment, setProfileDepartment] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: { hasUsers?: boolean }) => {
        setHasExistingUsers(Boolean(data.hasUsers));
      })
      .catch(() => {
        setHasExistingUsers(false);
      });
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { notifications?: AppNotification[] };
        setNotifications(data.notifications ?? []);
      }
    } catch {
      // Ignore transient polling error
    }
  }, [authToken]);

  const fetchSnapshot = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/snapshot', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (res.status === 401) {
        setAuthUser(null);
        setAuthToken(null);
        setSnapshot(null);
        return;
      }
      if (!res.ok) {
        throw new Error('Failed to load procurement data.');
      }
      const data = (await res.json()) as ProcurementSnapshot;
      setSnapshot(data);
      setLoadError(null);
      await fetchNotifications();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [authToken, fetchNotifications]);

  useEffect(() => {
    if (authToken) {
      void fetchSnapshot();
    }
  }, [authToken, fetchSnapshot]);

  function notify(message: string) {
    setBannerMessage(message);
    window.setTimeout(() => {
      setBannerMessage((curr) => (curr === message ? null : curr));
    }, 4500);
  }

  function handleToggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  function handleAuthSuccess(user: AuthUser, token: string) {
    setAuthUser(user);
    setAuthToken(token);
    setHasExistingUsers(true);
  }

  function handleSignOut() {
    setAuthUser(null);
    setAuthToken(null);
    setSnapshot(null);
    setNotifications([]);
    setShowNotifications(false);
    setActiveTab('overview');
  }

  async function handleMarkNotificationRead(id: string) {
    if (!authToken) return;
    await fetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await fetchNotifications();
  }

  async function handleMarkAllRead() {
    if (!authToken) return;
    await fetch('/api/notifications/read-all', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await fetchNotifications();
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !authUser) return;
    setProfileSaving(true);
    setProfileError(null);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ fullName: profileName, department: profileDepartment }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Failed to update profile.');
      }
      setAuthUser(data.user);

      if (currentPassword || newPassword) {
        const pwRes = await fetch('/api/auth/password', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const pwData = (await pwRes.json()) as { error?: string };
        if (!pwRes.ok) {
          throw new Error(pwData.error || 'Password change failed.');
        }
      }

      setShowProfileModal(false);
      setCurrentPassword('');
      setNewPassword('');
      await fetchSnapshot();
      notify('Account profile updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleRequisitionAction(
    id: string,
    action: 'submit' | 'cancel' | 'approve' | 'reject' | 'convert_to_po',
    note?: string,
  ) {
    if (!authToken) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/requisitions/${id}/action`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action, note }),
      });
      const data = (await res.json()) as {
        error?: string;
        requisition?: Requisition;
        purchaseOrder?: { poNumber: string };
      };
      if (!res.ok) {
        throw new Error(data.error || 'Action failed.');
      }
      await fetchSnapshot();
      setSelectedRequisition(null);
      if (action === 'convert_to_po' && data.purchaseOrder) {
        notify(`Issued ${data.purchaseOrder.poNumber} and encumbered department budget.`);
      } else if (action === 'approve') {
        if (data.requisition?.status === 'Approved') {
          notify('Final approval granted. Requisition ready for PO conversion.');
        } else {
          notify(
            `Approval recorded. Advanced to Level ${data.requisition?.currentApprovalLevel ?? ''}.`,
          );
        }
      } else if (action === 'reject') {
        notify('Requisition returned as rejected.');
      } else if (action === 'cancel') {
        notify('Requisition cancelled.');
      } else {
        notify('Requisition submitted for multi-level approval.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update requisition.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveRequisition(payload: RequisitionFormPayload, editingId?: string) {
    if (!authToken) return;
    const isEdit = Boolean(editingId);
    const res = await fetch(isEdit ? `/api/requisitions/${editingId}` : '/api/requisitions', {
      method: isEdit ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { prNumber?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to save requisition.');
    }
    await fetchSnapshot();
    notify(
      isEdit
        ? `Updated ${data.prNumber ?? 'requisition'}.`
        : `Created ${data.prNumber ?? 'requisition'}.`,
    );
  }

  async function handleReceiveAndMatch(
    poId: string,
    payload: {
      receivedQuantities: Record<string, number>;
      invoicedAmount: number;
      invoiceReference: string;
    },
  ) {
    if (!authToken) return;
    const res = await fetch(`/api/purchase-orders/${poId}/receive`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { poNumber?: string; matchStatus?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to update receipt.');
    }
    await fetchSnapshot();
    notify(`Updated ${data.poNumber ?? 'PO'} (${data.matchStatus ?? 'Saved'}).`);
  }

  async function handleCancelPo(poId: string) {
    if (!authToken) return;
    try {
      const res = await fetch(`/api/purchase-orders/${poId}/cancel`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = (await res.json()) as { poNumber?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to cancel PO.');
      }
      await fetchSnapshot();
      notify(`Cancelled ${data.poNumber ?? 'PO'} and released department budget.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to cancel PO.');
    }
  }

  async function handleCreateDirectPo(payload: {
    vendorId: string;
    department: string;
    expectedDelivery: string;
    deliveryTerms: string;
    discountAmount: number;
    notes: string;
    items: Array<{
      sku: string;
      description: string;
      category: string;
      quantity: number;
      unit: string;
      unitPrice: number;
    }>;
  }) {
    if (!authToken) return;
    const res = await fetch('/api/purchase-orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { poNumber?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to issue PO.');
    }
    await fetchSnapshot();
    notify(`Issued direct purchase order ${data.poNumber ?? ''}.`);
  }

  async function handleCreateContract(payload: {
    title: string;
    vendorId: string;
    annualValue: number;
    startDate: string;
    endDate: string;
    autoRenew: boolean;
    slaUptimeOrDelivery: string;
    deliveryConditions: string;
    documents: AttachmentMeta[];
  }) {
    if (!authToken) return;
    const res = await fetch('/api/contracts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { contractNumber?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to create contract.');
    }
    await fetchSnapshot();
    notify(`Executed contract ${data.contractNumber ?? ''}.`);
  }

  async function handleContractAction(id: string, action: 'renew' | 'terminate') {
    if (!authToken) return;
    try {
      const res = await fetch(`/api/contracts/${id}/action`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { contractNumber?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to update contract.');
      }
      await fetchSnapshot();
      notify(
        action === 'renew'
          ? `Renewed ${data.contractNumber ?? 'contract'} for 12 months.`
          : `Terminated ${data.contractNumber ?? 'contract'}.`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update contract.');
    }
  }

  async function handleUpdateBudget(budgetId: string, allocatedAnnual: number) {
    if (!authToken) return;
    const res = await fetch(`/api/budgets/${budgetId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ allocatedAnnual }),
    });
    const data = (await res.json()) as { costCenter?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to update budget.');
    }
    await fetchSnapshot();
    notify(`Updated annual budget cap for ${data.costCenter ?? 'department'}.`);
  }

  if (!authUser || !authToken) {
    return (
      <AuthView
        hasExistingUsers={hasExistingUsers}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  const departments = snapshot?.budgets.map((b) => b.department) ?? [
    'Engineering & R&D',
    'Manufacturing Ops',
    'IT & Security',
    'Facilities & Logistics',
  ];

  const unreadCount = notifications.filter((n) => !n.readByUserIds.includes(authUser.id)).length;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-[248px]">
      <div className="px-6 h-16 flex items-center border-b border-slate-200 dark:border-slate-800">
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Meridian
        </span>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Enforced RBAC Access Summary */}
      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs">
        <div className="text-slate-500 dark:text-slate-400">Workspace Access Role</div>
        <div className="mt-1 flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{authUser.role}</span>
          <button
            type="button"
            onClick={() => {
              setActiveTab('governance');
              setMobileMenuOpen(false);
            }}
            className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Governance
          </button>
        </div>
      </div>

      {/* Signed-in User (opens Profile & Password modal) + Sign Out */}
      <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setProfileName(authUser.fullName);
            setProfileDepartment(authUser.department);
            setCurrentPassword('');
            setNewPassword('');
            setProfileError(null);
            setShowProfileModal(true);
          }}
          className="min-w-0 text-left hover:opacity-80 transition-opacity cursor-pointer"
          title="Edit profile & password"
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {authUser.fullName}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {authUser.department}
          </div>
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          title="Sign out"
          className="p-2 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <aside className="hidden lg:block shrink-0 print:hidden">{SidebarContent}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="relative z-10">{SidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/50"
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">Meridian</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative hidden md:block w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PR, PO, vendor..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((prev) => !prev)}
                aria-label="Notifications"
                className="relative p-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Workflow Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications for your role yet.
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((ntf) => {
                        const isRead = ntf.readByUserIds.includes(authUser.id);
                        return (
                          <button
                            key={ntf.id}
                            type="button"
                            onClick={() => void handleMarkNotificationRead(ntf.id)}
                            className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                              !isRead ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-medium ${
                                  !isRead
                                    ? 'text-slate-900 dark:text-slate-100'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {ntf.title}
                              </span>
                              <span className="text-slate-400 font-mono shrink-0">
                                {formatRelativeTime(ntf.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-500 dark:text-slate-400 leading-relaxed">
                              {ntf.message}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle color theme"
              className="p-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0 cursor-pointer"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingRequisition(null);
                setPrefillContract(null);
                setShowNewReqModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Requisition
            </button>
          </div>
        </header>

        {bannerMessage && (
          <div className="bg-slate-900 dark:bg-blue-950 text-white px-6 py-2.5 text-xs flex items-center justify-between border-b border-slate-800 print:hidden">
            <span>{bannerMessage}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loading && !snapshot && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5"
                  />
                ))}
              </div>
              <div className="h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          )}

          {loadError && !loading && (
            <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg p-6 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchSnapshot()}
                className="px-3 py-1.5 text-xs font-medium bg-red-50 dark:bg-red-950/60 hover:bg-red-100 rounded-md cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {snapshot && (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  snapshot={snapshot}
                  authUser={authUser}
                  authToken={authToken}
                  busyId={busyId}
                  onRequisitionAction={handleRequisitionAction}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onSelectRequisition={(req) => {
                    setSelectedRequisition(req);
                    setActiveTab('requisitions');
                  }}
                />
              )}

              {activeTab === 'requisitions' && (
                <RequisitionsView
                  requisitions={snapshot.requisitions}
                  delegations={snapshot.delegations}
                  searchQuery={searchQuery}
                  authUser={authUser}
                  authToken={authToken}
                  busyId={busyId}
                  onOpenNewModal={() => {
                    setEditingRequisition(null);
                    setPrefillContract(null);
                    setShowNewReqModal(true);
                  }}
                  onEditRequisition={(req) => {
                    setPrefillContract(null);
                    setEditingRequisition(req);
                    setShowNewReqModal(true);
                  }}
                  onRequisitionAction={handleRequisitionAction}
                  selectedRequisition={selectedRequisition}
                  onSelectRequisition={setSelectedRequisition}
                />
              )}

              {activeTab === 'purchase-orders' && (
                <PurchaseOrdersView
                  purchaseOrders={snapshot.purchaseOrders}
                  vendors={snapshot.vendors}
                  departments={departments}
                  searchQuery={searchQuery}
                  authToken={authToken}
                  onReceiveAndMatch={handleReceiveAndMatch}
                  onCancelPo={handleCancelPo}
                  onCreateDirectPo={handleCreateDirectPo}
                  onRefreshSnapshot={fetchSnapshot}
                  onNotify={notify}
                />
              )}

              {activeTab === 'vendors' && (
                <VendorsQuotesView
                  vendors={snapshot.vendors}
                  quotations={snapshot.quotations}
                  purchaseOrders={snapshot.purchaseOrders}
                  requisitions={snapshot.requisitions}
                  userRole={authUser.role}
                  authToken={authToken}
                  searchQuery={searchQuery}
                  onRefreshSnapshot={fetchSnapshot}
                  onNotify={notify}
                />
              )}

              {activeTab === 'contracts' && (
                <ContractsView
                  contracts={snapshot.contracts}
                  vendors={snapshot.vendors}
                  searchQuery={searchQuery}
                  authToken={authToken}
                  userRole={authUser.role}
                  onCreateContract={handleCreateContract}
                  onContractAction={handleContractAction}
                  onQuickReorderFromContract={(contract) => {
                    setEditingRequisition(null);
                    setPrefillContract(contract);
                    setShowNewReqModal(true);
                  }}
                />
              )}

              {activeTab === 'budgets' && (
                <BudgetsView
                  budgets={snapshot.budgets}
                  purchaseOrders={snapshot.purchaseOrders}
                  role={authUser.role}
                  onUpdateBudget={handleUpdateBudget}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView
                  inventory={snapshot.inventory}
                  goodsReceipts={snapshot.goodsReceipts}
                  purchaseOrders={snapshot.purchaseOrders}
                  userRole={authUser.role}
                  authToken={authToken}
                  searchQuery={searchQuery}
                  onRefreshSnapshot={fetchSnapshot}
                  onNotify={notify}
                />
              )}

              {activeTab === 'invoices' && (
                <InvoicesView
                  invoices={snapshot.invoices}
                  purchaseOrders={snapshot.purchaseOrders}
                  goodsReceipts={snapshot.goodsReceipts}
                  userRole={authUser.role}
                  authToken={authToken}
                  searchQuery={searchQuery}
                  onRefreshSnapshot={fetchSnapshot}
                  onNotify={notify}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsAiView snapshot={snapshot} authToken={authToken} />
              )}

              {activeTab === 'governance' && (
                <GovernanceView
                  authUser={authUser}
                  authToken={authToken}
                  departments={departments}
                  approvalRules={snapshot.approvalRules}
                  delegations={snapshot.delegations}
                  auditLogs={snapshot.auditLogs}
                  searchQuery={searchQuery}
                  onRefreshSnapshot={fetchSnapshot}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showNewReqModal && snapshot && (
        <NewRequisitionModal
          vendors={snapshot.vendors}
          departments={departments}
          authToken={authToken}
          prefillContract={prefillContract}
          editingRequisition={editingRequisition}
          onClose={() => {
            setShowNewReqModal(false);
            setPrefillContract(null);
            setEditingRequisition(null);
          }}
          onSaveRequisition={handleSaveRequisition}
        />
      )}

      {/* Profile & Password Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Account Profile & Security
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {authUser.email} · {authUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {profileError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {profileError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Department
                </label>
                <select
                  value={profileDepartment}
                  onChange={(e) => setProfileDepartment(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Change Password (optional)
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    New Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    minLength={newPassword ? 8 : undefined}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowProfileModal(false);
                  setActiveTab('governance');
                }}
                className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Manage Active Sessions
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {profileSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
