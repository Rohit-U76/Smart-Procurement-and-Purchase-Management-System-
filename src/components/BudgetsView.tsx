import { AlertTriangle, Download, Pencil, X } from 'lucide-react';
import { useState } from 'react';
import type { DepartmentBudget, PurchaseOrder, UserRole } from '../types/procurement.ts';
import { downloadCsv, formatCompactCurrency, formatCurrency } from '../utils/format.ts';

interface BudgetsViewProps {
  budgets: DepartmentBudget[];
  purchaseOrders: PurchaseOrder[];
  role: UserRole;
  onUpdateBudget: (budgetId: string, allocatedAnnual: number) => Promise<void>;
}

export function BudgetsView({
  budgets,
  purchaseOrders,
  role,
  onUpdateBudget,
}: BudgetsViewProps) {
  const [periodView, setPeriodView] = useState<'annual' | 'monthly'>('annual');
  const [editingBudget, setEditingBudget] = useState<DepartmentBudget | null>(null);
  const [newAllocation, setNewAllocation] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const totalAllocated = budgets.reduce((s, b) => s + b.allocatedAnnual, 0);
  const totalCommitted = budgets.reduce((s, b) => s + b.committedSpend, 0);
  const totalInvoiced = budgets.reduce((s, b) => s + b.invoicedSpend, 0);
  const totalRemaining = totalAllocated - totalCommitted;

  const divisor = periodView === 'monthly' ? 12 : 1;
  const highRiskBudgets = budgets.filter(
    (b) => (b.committedSpend / Math.max(1, b.allocatedAnnual)) * 100 >= 85,
  );
  const maxDeptValue = Math.max(...budgets.map((b) => Math.max(b.allocatedAnnual / divisor, b.committedSpend / divisor)), 1);

  function handleExportCsv() {
    const rows: string[][] = [
      [
        'Cost Center',
        'Department',
        'Owner',
        'Allocated Annual (INR)',
        'Monthly Run-Rate Cap (INR)',
        'Committed Spend (INR)',
        'Invoiced Spend (INR)',
        'Available (INR)',
      ],
      ...budgets.map((b) => [
        b.costCenter,
        b.department,
        b.owner,
        String(b.allocatedAnnual),
        String(b.monthlyBudget ?? Math.round(b.allocatedAnnual / 12)),
        String(b.committedSpend),
        String(b.invoicedSpend),
        String(b.allocatedAnnual - b.committedSpend),
      ]),
      [],
      [
        'PO Number',
        'Vendor',
        'Department',
        'Status',
        'Match Status',
        'PO Total (INR)',
        'Invoiced Amount (INR)',
      ],
      ...purchaseOrders.map((po) => [
        po.poNumber,
        po.vendorName,
        po.department,
        po.status,
        po.matchStatus,
        String(po.totalAmount),
        String(po.invoicedAmount),
      ]),
    ];
    downloadCsv('meridian-budget-spend-ledger-inr.csv', rows);
  }

  async function handleSaveAllocation(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBudget) return;
    setSaving(true);
    setEditError(null);
    try {
      await onUpdateBudget(editingBudget.id, Number(newAllocation) || 0);
      setEditingBudget(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update budget.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Cost Center Budgets & Encumbrance Ledger
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Committed spend updates automatically in INR (₹) when purchase orders are issued or
            cancelled
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setPeriodView('annual')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                periodView === 'annual'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Annual
            </button>
            <button
              type="button"
              onClick={() => setPeriodView('monthly')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                periodView === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly Cap
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      {highRiskBudgets.length > 0 && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            <span className="font-semibold">Budget Threshold Alert:</span>{' '}
            {highRiskBudgets
              .map(
                (b) =>
                  `${b.department} (${Math.round((b.committedSpend / Math.max(1, b.allocatedAnnual)) * 100)}% committed)`,
              )
              .join(', ')}
            .
          </span>
        </div>
      )}

      {/* Preserved 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {periodView === 'monthly' ? 'Monthly Allocation Run-Rate' : 'Annual Allocation'}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(totalAllocated / divisor)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {periodView === 'monthly' ? 'Committed (Avg/Mo)' : 'Committed (POs)'}
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(totalCommitted / divisor)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Invoiced & Verified
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(totalInvoiced / divisor)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Remaining Headroom
          </p>
          <p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
            {formatCompactCurrency(totalRemaining / divisor)}
          </p>
        </div>
      </section>

      {/* Department Budget vs Actual Visual Comparison Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Department Spend vs Budget Capacity ({periodView === 'monthly' ? 'Monthly' : 'Annual'})
          </h3>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 dark:bg-slate-700" />
              Allocated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
              Committed (PO)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
              Invoiced
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {budgets.map((b) => {
            const alloc = b.allocatedAnnual / divisor;
            const comm = b.committedSpend / divisor;
            const inv = b.invoicedSpend / divisor;
            return (
              <div key={b.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {b.department}{' '}
                    <span className="font-mono text-slate-400">({b.costCenter})</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatCompactCurrency(comm)} committed / {formatCompactCurrency(alloc)}
                  </span>
                </div>
                <div className="h-5 w-full bg-slate-100 dark:bg-slate-800/80 rounded relative overflow-hidden">
                  <div
                    className="h-full bg-slate-200 dark:bg-slate-700 absolute left-0 top-0"
                    style={{ width: `${Math.min(100, (alloc / maxDeptValue) * 100)}%` }}
                  />
                  <div
                    className="h-full bg-blue-600/85 absolute left-0 top-0"
                    style={{ width: `${Math.min(100, (comm / maxDeptValue) * 100)}%` }}
                  />
                  <div
                    className="h-2 bg-emerald-500 absolute left-0 bottom-0"
                    style={{ width: `${Math.min(100, (inv / maxDeptValue) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Preserved Cost-Centre Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Cost Center</th>
                <th className="py-3 px-3">Department</th>
                <th className="py-3 px-3">Budget Owner</th>
                <th className="py-3 px-3 text-right">
                  {periodView === 'monthly' ? 'Monthly Cap' : 'Annual Budget'}
                </th>
                <th className="py-3 px-3 text-right">Committed</th>
                <th className="py-3 px-3 text-right">Invoiced</th>
                <th className="py-3 px-3 text-right">Remaining</th>
                <th className="py-3 px-3 text-right">Utilization</th>
                {(role === 'Admin' || role === 'Finance' || role === 'Approver') && (
                  <th className="py-3 px-5 text-right">Adjust</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {budgets.map((bud) => {
                const remaining = bud.allocatedAnnual - bud.committedSpend;
                const util = Math.round(
                  (bud.committedSpend / Math.max(1, bud.allocatedAnnual)) * 100,
                );
                return (
                  <tr
                    key={bud.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {bud.costCenter}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100 text-xs">
                      {bud.department}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {bud.owner}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                      {formatCurrency(bud.allocatedAnnual / divisor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 dark:text-slate-100">
                      {formatCurrency(bud.committedSpend / divisor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                      {formatCurrency(bud.invoicedSpend / divisor)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums text-xs font-medium ${
                        remaining < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCurrency(remaining / divisor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                      <span className={util >= 85 ? 'text-amber-700 dark:text-amber-400 font-semibold' : ''}>
                        {util}%
                      </span>
                    </td>
                    {(role === 'Admin' || role === 'Finance' || role === 'Approver') && (
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBudget(bud);
                            setNewAllocation(String(bud.allocatedAnnual));
                            setEditError(null);
                          }}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                          title="Adjust annual cap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editingBudget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveAllocation}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Adjust Budget Allocation · {editingBudget.costCenter}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {editError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {editError}
                </div>
              )}
              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">Department</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {editingBudget.department} ({editingBudget.owner})
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Annual Budget Cap (₹ INR)
                </label>
                <input
                  type="number"
                  min="1"
                  value={newAllocation}
                  onChange={(e) => setNewAllocation(e.target.value)}
                  className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Updating...' : 'Save Budget'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
