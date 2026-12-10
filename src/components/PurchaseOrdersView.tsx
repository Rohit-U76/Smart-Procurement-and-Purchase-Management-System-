import {
  Ban,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  Mail,
  Plus,
  Printer,
  Send,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { PurchaseOrder, PurchaseOrderStatus, Vendor } from '../types/procurement.ts';
import {
  downloadCsv,
  formatCurrency,
  formatDate,
  formatDateTime,
  getStatusTextClass,
} from '../utils/format.ts';

interface PurchaseOrdersViewProps {
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
  departments: string[];
  searchQuery: string;
  authToken: string;
  onReceiveAndMatch: (
    poId: string,
    payload: {
      receivedQuantities: Record<string, number>;
      invoicedAmount: number;
      invoiceReference: string;
    },
  ) => Promise<void>;
  onCancelPo: (poId: string) => Promise<void>;
  onCreateDirectPo: (payload: {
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
  }) => Promise<void>;
  onRefreshSnapshot: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const PO_FILTERS: Array<'All' | PurchaseOrderStatus> = [
  'All',
  'Issued',
  'Sent to Vendor',
  'Acknowledged',
  'Partially Received',
  'Received',
  'Completed',
  'Invoiced',
  'Cancelled',
];

export function PurchaseOrdersView({
  purchaseOrders,
  vendors,
  departments,
  searchQuery,
  authToken,
  onReceiveAndMatch,
  onCancelPo,
  onCreateDirectPo,
  onRefreshSnapshot,
  onNotify,
}: PurchaseOrdersViewProps) {
  const activeVendors = vendors.filter(
    (v) => v.status !== 'Suspended' && v.status !== 'Blacklisted',
  );

  const [statusFilter, setStatusFilter] = useState<'All' | PurchaseOrderStatus>('All');
  const [activePo, setActivePo] = useState<PurchaseOrder | null>(null);
  const [printPo, setPrintPo] = useState<PurchaseOrder | null>(null);
  const [receivedQtys, setReceivedQtys] = useState<Record<string, number>>({});
  const [invoiceRef, setInvoiceRef] = useState('');
  const [invoicedAmount, setInvoicedAmount] = useState('');
  const [savingMatch, setSavingMatch] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);

  // Send PO by Email Modal
  const [sendPo, setSendPo] = useState<PurchaseOrder | null>(null);
  const [sendEmail, setSendEmail] = useState('');
  const [sendSubject, setSendSubject] = useState('');
  const [sendingPo, setSendingPo] = useState(false);

  // Cancel confirmation dialog
  const [confirmCancelPo, setConfirmCancelPo] = useState<PurchaseOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Direct PO Modal
  const [showDirectModal, setShowDirectModal] = useState(false);
  const [directVendorId, setDirectVendorId] = useState(activeVendors[0]?.id ?? '');
  const [directDept, setDirectDept] = useState(departments[0] ?? 'Engineering & R&D');
  const [directEta, setDirectEta] = useState(
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  );
  const [directDeliveryTerms, setDirectDeliveryTerms] = useState('FOR Chakan Receiving Bay B');
  const [directDiscount, setDirectDiscount] = useState('0');
  const [directNotes, setDirectNotes] = useState('');
  const [directSku, setDirectSku] = useState('SUP-104');
  const [directDesc, setDirectDesc] = useState('');
  const [directQty, setDirectQty] = useState('1');
  const [directPrice, setDirectPrice] = useState('');
  const [directSaving, setDirectSaving] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  const filtered = purchaseOrders.filter((po) => {
    const matchesStatus = statusFilter === 'All' || po.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      po.poNumber.toLowerCase().includes(q) ||
      po.vendorName.toLowerCase().includes(q) ||
      po.department.toLowerCase().includes(q) ||
      (po.invoiceReference ?? '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  function openPoDrawer(po: PurchaseOrder) {
    setActivePo(po);
    const qtyMap: Record<string, number> = {};
    for (const item of po.items) {
      qtyMap[item.id] = item.receivedQuantity ?? 0;
    }
    setReceivedQtys(qtyMap);
    setInvoiceRef(po.invoiceReference ?? '');
    setInvoicedAmount(po.invoicedAmount > 0 ? String(po.invoicedAmount) : String(po.totalAmount));
    setMatchError(null);
  }

  function openSendModal(po: PurchaseOrder) {
    const v = vendors.find((x) => x.id === po.vendorId);
    setSendPo(po);
    setSendEmail(v?.contactEmail ?? po.sentToVendorEmail ?? '');
    setSendSubject(`Purchase Order ${po.poNumber} — Meridian Enterprises Pvt. Ltd.`);
  }

  async function handleSendPoSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sendPo) return;
    setSendingPo(true);
    try {
      const res = await fetch(`/api/purchase-orders/${sendPo.id}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ email: sendEmail, subject: sendSubject }),
      });
      const data = (await res.json()) as PurchaseOrder & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to send PO.');
      setSendPo(null);
      await onRefreshSnapshot();
      onNotify(`Dispatched ${data.poNumber} to ${sendEmail}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send PO.');
    } finally {
      setSendingPo(false);
    }
  }

  async function handleUpdatePoStatus(po: PurchaseOrder, status: PurchaseOrderStatus) {
    try {
      const res = await fetch(`/api/purchase-orders/${po.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as PurchaseOrder & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update status.');
      await onRefreshSnapshot();
      onNotify(`${data.poNumber} marked as ${data.status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update PO status.');
    }
  }

  async function handleConfirmCancel() {
    if (!confirmCancelPo) return;
    setCancelling(true);
    try {
      await onCancelPo(confirmCancelPo.id);
      setConfirmCancelPo(null);
    } finally {
      setCancelling(false);
    }
  }

  async function handleSaveMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!activePo) return;
    setSavingMatch(true);
    setMatchError(null);
    try {
      await onReceiveAndMatch(activePo.id, {
        receivedQuantities: receivedQtys,
        invoicedAmount: Number(invoicedAmount) || 0,
        invoiceReference: invoiceRef,
      });
      setActivePo(null);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Unable to save receipt.');
    } finally {
      setSavingMatch(false);
    }
  }

  async function handleDirectPoSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDirectSaving(true);
    setDirectError(null);
    try {
      await onCreateDirectPo({
        vendorId: directVendorId || activeVendors[0]?.id || '',
        department: directDept,
        expectedDelivery: directEta,
        deliveryTerms: directDeliveryTerms,
        discountAmount: Number(directDiscount) || 0,
        notes: directNotes,
        items: [
          {
            sku: directSku,
            description: directDesc,
            category: 'Direct Purchase',
            quantity: Number(directQty) || 1,
            unit: 'Unit',
            unitPrice: Number(directPrice) || 0,
          },
        ],
      });
      setShowDirectModal(false);
      setDirectDesc('');
      setDirectPrice('');
      setDirectDiscount('0');
      setDirectNotes('');
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : 'Unable to issue direct PO.');
    } finally {
      setDirectSaving(false);
    }
  }

  function handleExportCsv() {
    const rows: string[][] = [
      ['PO Number', 'Vendor', 'Department', 'Issued Date', 'ETA', 'Status', '3-Way Match', 'Total (INR)', 'Invoiced (INR)'],
      ...filtered.map((po) => [
        po.poNumber,
        po.vendorName,
        po.department,
        po.issuedDate,
        po.expectedDelivery,
        po.status,
        po.matchStatus,
        String(po.totalAmount),
        String(po.invoicedAmount),
      ]),
    ];
    downloadCsv('meridian-purchase-orders.csv', rows);
  }

  const directSubtotal = (Number(directQty) || 0) * (Number(directPrice) || 0);
  const directTaxable = Math.max(0, directSubtotal - (Number(directDiscount) || 0));
  const directGst = Math.round(directTaxable * 0.18 * 100) / 100;
  const directGrand = Math.round((directTaxable + directGst) * 100) / 100;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
          {PO_FILTERS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setDirectVendorId(activeVendors[0]?.id ?? '');
              setShowDirectModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Issue Direct PO
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">PO Number</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Department</th>
                <th className="py-3 px-3">Issued / ETA</th>
                <th className="py-3 px-3">Order Status</th>
                <th className="py-3 px-3">3-Way Match</th>
                <th className="py-3 px-3 text-right">PO Total</th>
                <th className="py-3 px-3 text-right">Invoiced</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.map((po) => {
                const totalReceived = po.items.reduce((s, i) => s + (i.receivedQuantity ?? 0), 0);
                const canCancel =
                  totalReceived === 0 &&
                  !['Partially Received', 'Received', 'Completed', 'Invoiced', 'Cancelled'].includes(
                    po.status,
                  );
                return (
                  <tr
                    key={po.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                        {po.poNumber}
                      </div>
                      {po.requisitionNumber && (
                        <div className="text-xs text-slate-400 dark:text-slate-500 font-mono">
                          {po.requisitionNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100 text-xs">
                        {po.vendorName}
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        {po.paymentTerms}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      <div>{po.department}</div>
                      <div className="text-slate-400 dark:text-slate-500 font-mono">
                        {po.costCenter}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">
                      <div>{formatDate(po.issuedDate)}</div>
                      <div className="text-slate-400 dark:text-slate-500">
                        ETA {formatDate(po.expectedDelivery)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span className={getStatusTextClass(po.status)}>{po.status}</span>
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span className={getStatusTextClass(po.matchStatus)}>{po.matchStatus}</span>
                      {po.invoiceReference && (
                        <div className="text-slate-400 dark:text-slate-500 font-mono mt-0.5">
                          {po.invoiceReference}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(po.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatCurrency(po.invoicedAmount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPrintPo(po)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                          title="View / Print PO PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        {po.status !== 'Cancelled' && po.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() => openSendModal(po)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            title="Email / Send PO to Vendor"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {po.status === 'Sent to Vendor' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdatePoStatus(po, 'Acknowledged')}
                            className="px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-md cursor-pointer"
                          >
                            Acknowledge
                          </button>
                        )}
                        {po.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => openPoDrawer(po)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            Reconcile
                          </button>
                        )}
                        {(po.status === 'Received' || po.status === 'Invoiced') && (
                          <button
                            type="button"
                            onClick={() => void handleUpdatePoStatus(po, 'Completed')}
                            className="p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md cursor-pointer"
                            title="Mark PO Completed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelPo(po)}
                            className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                            title="Cancel PO and release budget"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No purchase orders match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Send PO to Vendor Modal */}
      {sendPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSendPoSubmit}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Dispatch {sendPo.poNumber} to Vendor
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSendPo(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Vendor Order Email
                </label>
                <input
                  type="email"
                  value={sendEmail}
                  onChange={(e) => setSendEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={sendSubject}
                  onChange={(e) => setSendSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Records dispatch in the immutable audit trail, updates status to{' '}
                <span className="font-semibold">Sent to Vendor</span>, and attaches{' '}
                {formatCurrency(sendPo.totalAmount)} order schedule.
              </p>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSendPo(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingPo}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {sendingPo ? 'Sending...' : 'Send PO Now'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Cancel PO Modal */}
      {confirmCancelPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cancel Purchase Order {confirmCancelPo.poNumber}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will cancel the purchase order to{' '}
              <span className="font-semibold">{confirmCancelPo.vendorName}</span> and release{' '}
              <span className="font-mono font-semibold">
                {formatCurrency(confirmCancelPo.totalAmount)}
              </span>{' '}
              back to the {confirmCancelPo.department} budget.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelPo(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Keep PO
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancel PO'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PO Receipt & 3-Way Match Drawer */}
      {activePo && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <form
            onSubmit={handleSaveMatch}
            className="w-full max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {activePo.poNumber} · {activePo.vendorName}
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  Goods Receipt & 3-Way Match
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePo(null)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {matchError && (
                <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {matchError}
                </div>
              )}

              <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-1">
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">Ship To: </span>
                  {activePo.shippingAddress}
                </div>
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    PO Total (incl. 18% GST):{' '}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(activePo.totalAmount)}
                  </span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Received Quantities
                </h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {activePo.items.map((item) => (
                    <div key={item.id} className="p-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.description}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {item.sku} · Ordered {item.quantity} {item.unit} @{' '}
                          {formatCurrency(item.unitPrice)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="text-xs text-slate-500 dark:text-slate-400">
                          Received
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={item.quantity}
                          value={receivedQtys[item.id] ?? 0}
                          onChange={(e) =>
                            setReceivedQtys((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Vendor Tax Invoice Ref
                  </label>
                  <input
                    type="text"
                    value={invoiceRef}
                    onChange={(e) => setInvoiceRef(e.target.value)}
                    placeholder="INV-2026-001"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Invoiced Amount (₹ INR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invoicedAmount}
                    onChange={(e) => setInvoicedAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActivePo(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMatch}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {savingMatch ? 'Saving...' : 'Save Receipt & Verify Match'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable PO Document Modal */}
      {printPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 print:hidden">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Purchase Order Document · {printPo.poNumber}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPo(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-slate-800 dark:text-slate-200">
              <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Meridian Enterprises Pvt. Ltd.
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-1">
                    GSTIN: 27AABCM4821K1Z5 · Chakan Industrial Area, Pune 410501
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {printPo.poNumber}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Issued {formatDate(printPo.issuedDate)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div>
                  <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Supplier
                  </div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {printPo.vendorName}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Terms: {printPo.paymentTerms} · {printPo.deliveryTerms || 'Standard Delivery'}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Deliver To
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {printPo.shippingAddress}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    Cost Center: {printPo.costCenter} · ETA {formatDate(printPo.expectedDelivery)}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3">Description</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate (₹)</th>
                      <th className="py-2 px-3 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {printPo.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 px-3 font-mono">{item.sku}</td>
                        <td className="py-2.5 px-3">{item.description}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(item.unitPrice)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCurrency(item.quantity * item.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-64 space-y-1.5 font-mono tabular-nums">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span>{formatCurrency(printPo.subtotal)}</span>
                  </div>
                  {(printPo.discountAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount</span>
                      <span>−{formatCurrency(printPo.discountAmount ?? 0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>IGST / CGST+SGST (18%)</span>
                    <span>{formatCurrency(printPo.taxAmount)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800 pt-1.5">
                    <span>Grand Total (INR)</span>
                    <span>{formatCurrency(printPo.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {printPo.dispatchLog && printPo.dispatchLog.length > 0 && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="font-semibold text-slate-500 mb-1">Vendor Dispatch Log</div>
                  {printPo.dispatchLog.map((d) => (
                    <div key={d.id} className="text-slate-500 font-mono">
                      Sent to {d.sentTo} by {d.sentBy} on {formatDateTime(d.sentAt)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Direct PO Modal */}
      {showDirectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleDirectPoSubmit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Issue Direct Purchase Order
              </h3>
              <button
                type="button"
                onClick={() => setShowDirectModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {directError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {directError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Active Approved Vendor
                  </label>
                  <select
                    value={directVendorId}
                    onChange={(e) => setDirectVendorId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {activeVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={directDept}
                    onChange={(e) => setDirectDept(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    value={directSku}
                    onChange={(e) => setDirectSku(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Item Description
                  </label>
                  <input
                    type="text"
                    value={directDesc}
                    onChange={(e) => setDirectDesc(e.target.value)}
                    placeholder="e.g. Rackmount UPS 3000VA"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={directQty}
                    onChange={(e) => setDirectQty(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Unit Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={directPrice}
                    onChange={(e) => setDirectPrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Discount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={directDiscount}
                    onChange={(e) => setDirectDiscount(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ETA Date
                  </label>
                  <input
                    type="date"
                    value={directEta}
                    onChange={(e) => setDirectEta(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Delivery Terms
                  </label>
                  <input
                    type="text"
                    value={directDeliveryTerms}
                    onChange={(e) => setDirectDeliveryTerms(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    PO Notes
                  </label>
                  <input
                    type="text"
                    value={directNotes}
                    onChange={(e) => setDirectNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex justify-between font-mono tabular-nums">
                <span>Grand Total (incl. 18% GST):</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatCurrency(directGrand)}
                </span>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDirectModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={directSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {directSaving ? 'Issuing...' : 'Issue PO'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
