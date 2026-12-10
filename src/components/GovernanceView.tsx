import {
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ApprovalDelegation,
  ApprovalRule,
  AuditLogEntry,
  AuthUser,
  UserRole,
  UserSessionInfo,
} from '../types/procurement.ts';
import {
  downloadCsv,
  formatCompactCurrency,
  formatDate,
  formatDateTime,
  getStatusTextClass,
} from '../utils/format.ts';

interface GovernanceViewProps {
  authUser: AuthUser;
  authToken: string;
  departments: string[];
  approvalRules: ApprovalRule[];
  delegations: ApprovalDelegation[];
  auditLogs: AuditLogEntry[];
  searchQuery: string;
  onRefreshSnapshot: () => Promise<void>;
  onNotify: (message: string) => void;
}

type GovernanceSubTab = 'users' | 'rules' | 'audit' | 'sessions';

const ALL_ROLES: UserRole[] = ['Admin', 'Buyer', 'Approver', 'Finance', 'Inventory', 'Requester'];

export function GovernanceView({
  authUser,
  authToken,
  departments,
  approvalRules,
  delegations,
  auditLogs,
  searchQuery,
  onRefreshSnapshot,
  onNotify,
}: GovernanceViewProps) {
  const [subTab, setSubTab] = useState<GovernanceSubTab>('users');

  // Users directory state
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Add User modal
  const [showAddUser, setShowAddUser] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDepartment, setNewDepartment] = useState(departments[0] ?? 'Engineering & R&D');
  const [newRole, setNewRole] = useState<UserRole>('Requester');
  const [newPassword, setNewPassword] = useState('');
  const [savingUser, setSavingUser] = useState(false);
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Password reset modal
  const [resetTargetUser, setResetTargetUser] = useState<AuthUser | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Deactivate / activate confirmation
  const [confirmToggleUser, setConfirmToggleUser] = useState<AuthUser | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // Approval rules editor
  const [editableRules, setEditableRules] = useState<ApprovalRule[]>(approvalRules);
  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);

  // Delegation creation
  const [delegateToUserId, setDelegateToUserId] = useState('');
  const [delegateUntil, setDelegateUntil] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  );
  const [creatingDelegation, setCreatingDelegation] = useState(false);
  const [delegationError, setDelegationError] = useState<string | null>(null);
  const [confirmRevokeDelegationId, setConfirmRevokeDelegationId] = useState<string | null>(null);

  // Audit filter
  const [auditEntityFilter, setAuditEntityFilter] = useState<string>('All');

  // Sessions state
  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);
  const [currentJti, setCurrentJti] = useState<string>('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [confirmRevokeJti, setConfirmRevokeJti] = useState<string | null>(null);

  const isAdmin = authUser.role === 'Admin';
  const canDelegate = ['Admin', 'Approver', 'Buyer', 'Finance'].includes(authUser.role);

  useEffect(() => {
    setEditableRules(approvalRules);
  }, [approvalRules]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { users?: AuthUser[]; error?: string };
      if (!res.ok || !data.users) {
        throw new Error(data.error || 'Failed to load user directory.');
      }
      setUsers(data.users);
      if (!delegateToUserId) {
        const firstOther = data.users.find((u) => u.active && u.id !== authUser.id);
        if (firstOther) setDelegateToUserId(firstOther.id);
      }
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setUsersLoading(false);
    }
  }, [authToken, authUser.id, delegateToUserId]);

  const fetchSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const res = await fetch('/api/auth/sessions', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as {
        sessions?: UserSessionInfo[];
        currentJti?: string;
        error?: string;
      };
      if (!res.ok || !data.sessions) {
        throw new Error(data.error || 'Failed to load active sessions.');
      }
      setSessions(data.sessions);
      setCurrentJti(data.currentJti ?? '');
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : 'Unable to load sessions.');
    } finally {
      setSessionsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    if (subTab === 'sessions') {
      void fetchSessions();
    }
  }, [subTab, fetchSessions]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    setAddUserError(null);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          fullName: newFullName,
          email: newEmail,
          department: newDepartment,
          role: newRole,
          password: newPassword,
        }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Failed to create user.');
      }
      setShowAddUser(false);
      setNewFullName('');
      setNewEmail('');
      setNewPassword('');
      await Promise.all([fetchUsers(), onRefreshSnapshot()]);
      onNotify(`Created ${data.user.role} account for ${data.user.fullName}.`);
    } catch (err) {
      setAddUserError(err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setSavingUser(false);
    }
  }

  async function handleUpdateUserRoleOrDept(userId: string, patch: { role?: UserRole; department?: string }) {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Unable to update user.');
      }
      await Promise.all([fetchUsers(), onRefreshSnapshot()]);
      onNotify(`Updated access profile for ${data.user.fullName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update user.');
    }
  }

  async function handleConfirmToggleActive() {
    if (!confirmToggleUser) return;
    setTogglingUserId(confirmToggleUser.id);
    try {
      const nextActive = !confirmToggleUser.active;
      const res = await fetch(`/api/users/${confirmToggleUser.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ active: nextActive }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Unable to update user status.');
      }
      setConfirmToggleUser(null);
      await Promise.all([fetchUsers(), onRefreshSnapshot()]);
      onNotify(
        nextActive
          ? `Reactivated ${data.user.fullName}.`
          : `Deactivated ${data.user.fullName} and revoked active sessions.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setTogglingUserId(null);
    }
  }

  async function handleResetUserPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTargetUser) return;
    setResettingPassword(true);
    setResetError(null);
    try {
      const res = await fetch(`/api/users/${resetTargetUser.id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ newPassword: resetPasswordValue }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset password.');
      }
      setResetTargetUser(null);
      setResetPasswordValue('');
      await onRefreshSnapshot();
      onNotify(data.message ?? 'Password reset completed.');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setResettingPassword(false);
    }
  }

  function updateRuleField(index: number, patch: Partial<ApprovalRule>) {
    setEditableRules((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function toggleRuleRole(index: number, role: UserRole) {
    setEditableRules((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const exists = r.requiredRoles.includes(role);
        const nextRoles = exists
          ? r.requiredRoles.filter((x) => x !== role)
          : [...r.requiredRoles, role];
        return { ...r, requiredRoles: nextRoles };
      }),
    );
  }

  async function handleSaveRules() {
    setSavingRules(true);
    setRulesError(null);
    try {
      const res = await fetch('/api/approval-rules', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ rules: editableRules }),
      });
      const data = (await res.json()) as { rules?: ApprovalRule[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save approval rules.');
      }
      await onRefreshSnapshot();
      onNotify('Updated enterprise multi-level approval threshold rules.');
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : 'Unable to save rules.');
    } finally {
      setSavingRules(false);
    }
  }

  async function handleCreateDelegation(e: React.FormEvent) {
    e.preventDefault();
    setCreatingDelegation(true);
    setDelegationError(null);
    try {
      const res = await fetch('/api/delegations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          toUserId: delegateToUserId,
          validUntil: delegateUntil,
        }),
      });
      const data = (await res.json()) as { toUserName?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to create delegation.');
      }
      await onRefreshSnapshot();
      onNotify(`Delegated ${authUser.role} approvals to ${data.toUserName ?? 'colleague'}.`);
    } catch (err) {
      setDelegationError(err instanceof Error ? err.message : 'Delegation failed.');
    } finally {
      setCreatingDelegation(false);
    }
  }

  async function handleRevokeDelegation(id: string) {
    try {
      const res = await fetch(`/api/delegations/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to revoke delegation.');
      }
      setConfirmRevokeDelegationId(null);
      await onRefreshSnapshot();
      onNotify('Revoked approval delegation.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revoke failed.');
    }
  }

  async function handleRevokeSession(jti: string) {
    try {
      const res = await fetch(`/api/auth/sessions/${jti}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to revoke session.');
      }
      setConfirmRevokeJti(null);
      await Promise.all([fetchSessions(), onRefreshSnapshot()]);
      onNotify('Session token revoked.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to revoke session.');
    }
  }

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const filteredAudit = auditLogs.filter((entry) => {
    const matchesEntity = auditEntityFilter === 'All' || entry.entityType === auditEntityFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      entry.actorName.toLowerCase().includes(q) ||
      entry.entityId.toLowerCase().includes(q) ||
      entry.action.toLowerCase().includes(q);
    return matchesEntity && matchesSearch;
  });

  function handleExportAuditCsv() {
    const rows: string[][] = [
      ['Timestamp', 'Actor', 'Role', 'Entity Type', 'Entity ID', 'Action', 'Previous Value', 'New Value'],
      ...filteredAudit.map((a) => [
        a.timestamp,
        a.actorName,
        a.actorRole,
        a.entityType,
        a.entityId,
        a.action,
        a.previousValue ?? '',
        a.newValue ?? '',
      ]),
    ];
    downloadCsv('meridian-audit-log.csv', rows);
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'users', label: 'Users & Roles' },
              { id: 'rules', label: 'Approval Rules & Delegation' },
              { id: 'audit', label: 'Audit Log' },
              { id: 'sessions', label: 'Active Sessions' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'users' && isAdmin && (
            <button
              type="button"
              onClick={() => {
                setAddUserError(null);
                setShowAddUser(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add User
            </button>
          )}
          {subTab === 'audit' && (
            <button
              type="button"
              onClick={handleExportAuditCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Audit CSV
            </button>
          )}
          {subTab === 'sessions' && (
            <button
              type="button"
              onClick={() => void fetchSessions()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>
      </div>

      {/* USERS & ROLES */}
      {subTab === 'users' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Signed in as {authUser.fullName} ({authUser.role})
                </span>
                <span className="text-slate-500 dark:text-slate-400 ml-2">
                  · Permissions: {authUser.permissions.join(', ') || 'Standard Workspace Access'}
                </span>
              </div>
            </div>
            {!isAdmin && (
              <span className="text-slate-500 dark:text-slate-400">
                Read-only directory · Admin role required to modify user access
              </span>
            )}
          </div>

          {usersError && (
            <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {usersError}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">User</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Last Login</th>
                    {isAdmin && <th className="py-3 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {usersLoading && users.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 6 : 5} className="py-10 text-center text-slate-500">
                        Loading user directory...
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {u.fullName}
                            {u.id === authUser.id && (
                              <span className="ml-2 text-blue-700 dark:text-blue-400 font-normal">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 font-mono">
                            {u.email}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {isAdmin ? (
                            <select
                              value={u.department}
                              onChange={(e) =>
                                void handleUpdateUserRoleOrDept(u.id, {
                                  department: e.target.value,
                                })
                              }
                              className="px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
                            >
                              {departments.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-700 dark:text-slate-300">{u.department}</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {isAdmin ? (
                            <select
                              value={u.role}
                              onChange={(e) =>
                                void handleUpdateUserRoleOrDept(u.id, {
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 font-medium"
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {u.role}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className={getStatusTextClass(u.active ? 'Active' : 'Inactive')}>
                            {u.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTargetUser(u);
                                  setResetPasswordValue('');
                                  setResetError(null);
                                }}
                                title="Reset user password"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer"
                              >
                                <KeyRound className="w-3 h-3" />
                                Reset Password
                              </button>
                              {u.id !== authUser.id && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmToggleUser(u)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer ${
                                    u.active
                                      ? 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50'
                                      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                  }`}
                                >
                                  {u.active ? (
                                    <>
                                      <UserX className="w-3 h-3" />
                                      Deactivate
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck className="w-3 h-3" />
                                      Activate
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* APPROVAL RULES & DELEGATION */}
      {subTab === 'rules' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <section className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Configurable Multi-Level Approval Thresholds
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Requisitions route sequentially through required roles based on INR value
                </p>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditableRules((prev) => [
                        ...prev,
                        {
                          id: `rule-${Date.now()}`,
                          name: `Tier ${prev.length + 1}`,
                          minAmount: 100000,
                          maxAmount: null,
                          requiredRoles: ['Approver', 'Finance'],
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Tier
                  </button>
                  <button
                    type="button"
                    disabled={savingRules}
                    onClick={() => void handleSaveRules()}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 cursor-pointer"
                  >
                    {savingRules ? 'Saving...' : 'Save Thresholds'}
                  </button>
                </div>
              )}
            </div>

            {rulesError && (
              <div className="m-4 p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                {rulesError}
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {editableRules.map((rule, idx) => (
                <div key={rule.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {isAdmin ? (
                      <input
                        type="text"
                        value={rule.name}
                        onChange={(e) => updateRuleField(idx, { name: e.target.value })}
                        className="font-semibold text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1 w-64"
                      />
                    ) : (
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {rule.name}
                      </div>
                    )}

                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      {isAdmin ? (
                        <>
                          <label className="text-slate-500 dark:text-slate-400">Min ₹</label>
                          <input
                            type="number"
                            min="0"
                            value={rule.minAmount}
                            onChange={(e) =>
                              updateRuleField(idx, { minAmount: Number(e.target.value) || 0 })
                            }
                            className="w-28 px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-right"
                          />
                          <label className="text-slate-500 dark:text-slate-400">Max ₹</label>
                          <input
                            type="number"
                            min="0"
                            value={rule.maxAmount ?? ''}
                            placeholder="No cap"
                            onChange={(e) =>
                              updateRuleField(idx, {
                                maxAmount: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="w-28 px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-right"
                          />
                          {editableRules.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditableRules((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Remove tier"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300">
                          {formatCompactCurrency(rule.minAmount)} –{' '}
                          {rule.maxAmount !== null
                            ? formatCompactCurrency(rule.maxAmount)
                            : 'Unlimited'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-500 dark:text-slate-400 mb-1.5">
                      Approval Sequence ({rule.requiredRoles.length} level
                      {rule.requiredRoles.length === 1 ? '' : 's'})
                    </div>
                    {isAdmin ? (
                      <div className="flex flex-wrap gap-2">
                        {(['Approver', 'Buyer', 'Finance', 'Admin'] as UserRole[]).map((r) => {
                          const selected = rule.requiredRoles.includes(r);
                          const order = rule.requiredRoles.indexOf(r);
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => toggleRuleRole(idx, r)}
                              className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300 font-medium'
                                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {selected ? `L${order + 1}: ${r}` : `+ ${r}`}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {rule.requiredRoles.map((r, i) => `Level ${i + 1}: ${r}`).join(' → ')}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Approval Delegation */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Approval Delegation
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Temporarily assign your approval authority to another active team member
              </p>
            </div>

            {canDelegate ? (
              <form onSubmit={handleCreateDelegation} className="space-y-3 text-xs border-b border-slate-200 dark:border-slate-800 pb-4">
                {delegationError && (
                  <div className="p-2.5 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded">
                    {delegationError}
                  </div>
                )}
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Delegate To
                  </label>
                  <select
                    value={delegateToUserId}
                    onChange={(e) => setDelegateToUserId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    required
                  >
                    <option value="">Select active colleague...</option>
                    {users
                      .filter((u) => u.active && u.id !== authUser.id)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.role} · {u.department})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={delegateUntil}
                    onChange={(e) => setDelegateUntil(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingDelegation || !delegateToUserId}
                  className="w-full py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {creatingDelegation ? 'Assigning...' : `Delegate ${authUser.role} Authority`}
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Only Approver, Buyer, Finance, or Admin roles can delegate approval authority.
              </p>
            )}

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Delegation Records
              </div>
              {delegations.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No approval delegations configured.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {delegations.map((d) => (
                    <div key={d.id} className="py-2.5 text-xs flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {d.fromUserName} ({d.fromRole}) → {d.toUserName}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          Until {formatDate(d.validUntil)} ·{' '}
                          <span className={getStatusTextClass(d.active ? 'Active' : 'Inactive')}>
                            {d.active ? 'Active' : 'Revoked'}
                          </span>
                        </div>
                      </div>
                      {d.active && (isAdmin || d.fromUserId === authUser.id) && (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeDelegationId(d.id)}
                          className="text-red-700 dark:text-red-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* AUDIT LOG */}
      {subTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Entity Filter:</span>
            {['All', 'Requisition', 'PurchaseOrder', 'ApprovalRule', 'User', 'Session', 'Budget', 'Vendor', 'Contract'].map(
              (type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setAuditEntityFilter(type)}
                  className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                    auditEntityFilter === type
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 font-medium'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {type}
                </button>
              ),
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Timestamp</th>
                    <th className="py-3 px-3">Actor</th>
                    <th className="py-3 px-3">Entity</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-5">State Transition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {filteredAudit.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(entry.timestamp)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {entry.actorName}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                          ({entry.actorRole})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {entry.entityType} · {entry.entityId}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {entry.action}
                      </td>
                      <td className="py-2.5 px-5 text-slate-600 dark:text-slate-300">
                        {entry.previousValue || entry.newValue ? (
                          <span>
                            {entry.previousValue ? `${entry.previousValue} → ` : ''}
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {entry.newValue ?? ''}
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredAudit.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        No audit records match the active filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE SESSIONS */}
      {subTab === 'sessions' && (
        <div className="space-y-4">
          {sessionsError && (
            <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {sessionsError}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">User / Role</th>
                    <th className="py-3 px-3">Client Agent</th>
                    <th className="py-3 px-3">Issued</th>
                    <th className="py-3 px-3">Expires</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {sessions.map((s) => (
                    <tr key={s.jti} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.email}
                          {s.jti === currentJti && (
                            <span className="ml-2 text-blue-700 dark:text-blue-400">
                              (Current Session)
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">{s.role}</div>
                      </td>
                      <td className="py-3 px-3 max-w-xs truncate text-slate-600 dark:text-slate-300">
                        {s.userAgent}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(s.createdAt)}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(s.expiresAt)}
                      </td>
                      <td className="py-3 px-3">
                        <span className={getStatusTextClass(s.revoked ? 'Inactive' : 'Active')}>
                          {s.revoked ? 'Revoked' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        {!s.revoked && (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeJti(s.jti)}
                            className="px-2.5 py-1 text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50 rounded cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {sessions.length === 0 && !sessionsLoading && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No session records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ADD USER MODAL */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Provision New Team Member
              </h3>
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {addUserError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {addUserError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Role
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Initial Password (min 8 chars)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {savingUser ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleResetUserPassword}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reset Password
              </h3>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {resetError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {resetError}
                </div>
              )}
              <p className="text-slate-600 dark:text-slate-300">
                Set a new password for <span className="font-semibold">{resetTargetUser.email}</span>.
              </p>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resettingPassword}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {resettingPassword ? 'Resetting...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM ACTIVATE / DEACTIVATE */}
      {confirmToggleUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {confirmToggleUser.active ? 'Deactivate User Account?' : 'Activate User Account?'}
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmToggleUser.active
                ? `Deactivating ${confirmToggleUser.fullName} (${confirmToggleUser.email}) immediately revokes all active JWT sessions and blocks sign-in.`
                : `Reactivating ${confirmToggleUser.fullName} restores sign-in access with role ${confirmToggleUser.role}.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmToggleUser(null)}
                className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={togglingUserId === confirmToggleUser.id}
                onClick={() => void handleConfirmToggleActive()}
                className={`px-4 py-2 font-medium text-white rounded-lg cursor-pointer ${
                  confirmToggleUser.active
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {confirmToggleUser.active ? 'Confirm Deactivate' : 'Confirm Activate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM REVOKE SESSION */}
      {confirmRevokeJti && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Revoke Active Session?
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              Revoking this JWT session will immediately invalidate access for that token.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRevokeJti(null)}
                className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRevokeSession(confirmRevokeJti)}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                Confirm Revoke
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM REVOKE DELEGATION */}
      {confirmRevokeDelegationId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Revoke Approval Delegation?
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              The delegate will no longer be able to approve requisitions on your behalf.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRevokeDelegationId(null)}
                className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRevokeDelegation(confirmRevokeDelegationId)}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                Confirm Revoke
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
