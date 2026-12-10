import {
  AlertTriangle,
  ArrowRight,
  Check,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AiSpendInsights,
  AuthUser,
  ProcurementSnapshot,
  Requisition,
} from '../types/procurement.ts';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  getStatusTextClass,
} from '../utils/format.ts';
import { canUserApproveStep } from './RequisitionsView.tsx';

interface OverviewViewProps {
  snapshot: ProcurementSnapshot;
  authUser: AuthUser;
  authToken: string;
  busyId: string | null;
  onRequisitionAction: (
    id: string,
    action: 'approve' | 'reject' | 'convert_to_po',
    note?: string,
  ) => Promise<void>;
  onNavigate: (
    tab: 'requisitions' | 'purchase-orders' | 'vendors' | 'contracts' | 'budgets' | 'governance',
  ) => void;
  onSelectRequisition: (req: Requisition) => void;
}

export function OverviewView({
  snapshot,
  authUser,
  authToken,
  busyId,
  onRequisitionAction,
  onNavigate,
  onSelectRequisition,
}: OverviewViewProps) {
  const [insights, setInsights] = useState<AiSpendInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const totalAllocated = snapshot.budgets.reduce((s, b) => s + b.allocatedAnnual, 0);
  const totalCommitted = snapshot.budgets.reduce((s, b) => s + b.committedSpend, 0);
  const pendingReqs = snapshot.requisitions.filter((r) => r.status === 'Pending Approval');
  const pendingValue = pendingReqs.reduce((s, r) => s + r.totalAmount, 0);
  const openPos = snapshot.purchaseOrders.filter(
    (p) => p.status !== 'Invoiced' && p.status !== 'Cancelled',
  );
  const matchedCount = snapshot.purchaseOrders.filter(
    (p) => p.matchStatus === '3-Way Matched',
  ).length;
  const discrepancyCount = snapshot.purchaseOrders.filter(
    (p) => p.matchStatus === 'Discrepancy',
  ).length;
  const matchRate = snapshot.purchaseOrders.length
    ? Math.round((matchedCount / snapshot.purchaseOrders.length) * 100)
    : 0;

  const canIssuePo = authUser.role === 'Admin' || authUser.role === 'Buyer';

  async function handleAnalyzeSpend() {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const res = await fetch('/api/ai/spend-insights', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = (await res.json()) as AiSpendInsights & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate spend insights.');
      }
      setInsights(data);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Unable to analyze spend.');
    } finally {
      setInsightsLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Committed Spend (YTD)
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(totalCommitted)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {Math.round((totalCommitted / Math.max(1, totalAllocated)) * 100)}% of{' '}
            {formatCompactCurrency(totalAllocated)} annual budget
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Approvals
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {pendingReqs.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {formatCurrency(pendingValue)} awaiting review
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Purchase Orders
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {openPos.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {snapshot.purchaseOrders.length} total orders · {snapshot.contracts.length} active
            contracts
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            3-Way Match Compliance
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {matchRate}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {discrepancyCount > 0 ? (
              <span className="text-red-700 dark:text-red-400 font-medium">
                {discrepancyCount} invoice variance held
              </span>
            ) : (
              'Zero invoice discrepancies'
            )}
          </p>
        </div>
      </section>

      {/* Main Split: Actionable Approval Queue + Smart Spend Insights */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Multi-Level Approval & PO Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Requisitions routed by INR threshold rules or cleared for purchase order release
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('requisitions')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all requisitions
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Requisition</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Needed By</th>
                  <th className="py-2.5 px-3">Workflow Stage</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {snapshot.requisitions
                  .filter((r) => r.status === 'Pending Approval' || r.status === 'Approved')
                  .map((req) => {
                    const { allowed: canApproveCurrent, currentStepLabel } = canUserApproveStep(
                      req,
                      authUser,
                      snapshot.delegations,
                    );
                    const requiredRole =
                      req.approvalSteps.find((s) => s.level === req.currentApprovalLevel)
                        ?.requiredRole ?? 'Approver';

                    return (
                      <tr
                        key={req.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-5">
                          <button
                            type="button"
                            onClick={() => onSelectRequisition(req)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400">
                              {req.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                              {req.prNumber} · {req.preferredVendorName}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                          <div>{req.department}</div>
                          <div className="text-slate-400 dark:text-slate-500 font-mono">
                            {req.costCenter}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">
                          {formatDate(req.neededBy)}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          <span className={getStatusTextClass(req.status)}>{req.status}</span>
                          {currentStepLabel && (
                            <div className="text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                              {currentStepLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(req.totalAmount)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {req.status === 'Pending Approval' ? (
                            canApproveCurrent ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => onRequisitionAction(req.id, 'approve')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectRequisition(req)}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors cursor-pointer"
                                  title="Inspect and add rejection reason"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                Awaiting {requiredRole}
                              </span>
                            )
                          ) : canIssuePo ? (
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => onRequisitionAction(req.id, 'convert_to_po')}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Issue PO
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              Ready for Buyer PO
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {snapshot.requisitions.filter(
                  (r) => r.status === 'Pending Approval' || r.status === 'Approved',
                ).length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      All requisitions have been processed.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Smart Spend & Risk Advisory */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Spend & Risk Briefing
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  On-demand analysis of open POs, variances, and vendor exposure
                </p>
              </div>
              <button
                type="button"
                onClick={handleAnalyzeSpend}
                disabled={insightsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${insightsLoading ? 'animate-spin' : ''}`} />
                {insightsLoading ? 'Analyzing...' : insights ? 'Refresh' : 'Run Analysis'}
              </button>
            </div>

            {insightsError && (
              <div className="mt-4 p-3 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-800 dark:text-red-300">
                {insightsError}
              </div>
            )}

            {!insights && !insightsError && !insightsLoading && (
              <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Analyze live department encumbrances, three-way invoice variances, and supplier
                  on-time performance to surface immediate cost-saving and risk actions.
                </p>
                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                  <div>
                    · Currently tracking {discrepancyCount} held invoice variance on PO-2026-0412
                  </div>
                  <div>
                    · {pendingReqs.length} requisitions totaling {formatCurrency(pendingValue)} in
                    approval queue
                  </div>
                </div>
              </div>
            )}

            {insightsLoading && (
              <div className="mt-5 space-y-3">
                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-5/6" />
                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded w-full" />
              </div>
            )}

            {insights && !insightsLoading && (
              <div className="mt-4 space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-3">
                  {insights.executiveSummary}
                </p>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                  {insights.recommendations.map((rec, i) => (
                    <div key={i} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {rec.category === 'Savings' && (
                            <TrendingDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          )}
                          {rec.category === 'Risk' && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          )}
                          {rec.category === 'Compliance' && (
                            <ShieldAlert className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />
                          )}
                          {rec.title}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {rec.impact}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {rec.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Split: Department Budget Utilization + Audit Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Department Budget Encumbrance
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
            >
              Ledger details
            </button>
          </div>
          <div className="space-y-4">
            {snapshot.budgets.map((bud) => {
              const pct = Math.min(
                100,
                Math.round((bud.committedSpend / Math.max(1, bud.allocatedAnnual)) * 100),
              );
              return (
                <div key={bud.id}>
                  <div className="flex items-baseline justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {bud.department}{' '}
                      <span className="text-slate-400 dark:text-slate-500 font-mono">
                        · {bud.costCenter}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatCompactCurrency(bud.committedSpend)} /{' '}
                      {formatCompactCurrency(bud.allocatedAnnual)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct > 85 ? 'bg-amber-600' : 'bg-blue-700 dark:bg-blue-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Audit Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('governance')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
            >
              Full audit log
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {snapshot.activities.slice(0, 5).map((act) => (
              <div key={act.id} className="py-2.5 flex items-baseline justify-between gap-4 text-xs">
                <div className="text-slate-700 dark:text-slate-300">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{act.actor}</span>{' '}
                  {act.action}{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-100">{act.target}</span>
                </div>
                <span className="text-slate-400 dark:text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                  {formatRelativeTime(act.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
