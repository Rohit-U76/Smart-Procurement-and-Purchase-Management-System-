import {
  AlertTriangle,
  CreditCard,
  Eye,
  FileText,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AttachmentMeta,
  GoodsReceipt,
  PaymentRecord,
  PurchaseOrder,
  UserRole,
  VendorInvoice,
} from '../types/procurement.ts';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  getStatusTextClass,
} from '../utils/format.ts';

interface InvoicesViewProps {
  invoices: VendorInvoice[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  userRole: UserRole;
  authToken: string;
  searchQuery: string;
  onRefreshSnapshot: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function InvoicesView({
  invoices,
  purchaseOrders,
  goodsReceipts,
  userRole,
  authToken,
  searchQuery,
  onRefreshSnapshot,
  onNotify,
}: InvoicesViewProps) {
  const [filter, setFilter] = useState<'All' | 'Unpaid' | 'Partially Paid' | 'Paid' | 'Discrepancy'>('All');
  const canCreateInvoice = userRole === 'Admin' || userRole === 'Finance' || userRole === 'Buyer';
  const canRecordPayment = userRole === 'Admin' || userRole === 'Finance';

  // Log Invoice Modal
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invNumber, setInvNumber] = useState('');
  const [invPoId, setInvPoId] = useState(purchaseOrders[0]?.id ?? '');
  const [invGrn, setInvGrn] = useState('');
  const [invSubtotal, setInvSubtotal] = useState('');
  const [invGst, setInvGst] = useState('');
  const [invDueDate, setInvDueDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  );
  const [invAttachment, setInvAttachment] = useState<AttachmentMeta | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [savingInv, setSavingInv] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  // Payment Modal
  const [payInvoice, setPayInvoice] = useState<VendorInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentRecord['method']>('NEFT');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Inspect Drawer
  const [inspectInvoice, setInspectInvoice] = useState<VendorInvoice | null>(null);

  const totalInvoiced = invoices.reduce((s, i) => s + i.totalAmount, 0);
  const totalPaid = invoices.reduce((s, i) => s + i.paidAmount, 0);
  const outstanding = Math.max(0, totalInvoiced - totalPaid);
  const discrepancyCount = invoices.filter((i) => i.matchStatus === 'Discrepancy').length;

  const filtered = invoices.filter((inv) => {
    const matchesFilter =
      filter === 'All' ||
      (filter === 'Discrepancy' ? inv.matchStatus === 'Discrepancy' : inv.paymentStatus === filter);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.poNumber.toLowerCase().includes(q) ||
      inv.vendorName.toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  function openNewInvoiceModal() {
    const firstPo = purchaseOrders.find((p) => p.status !== 'Cancelled') ?? purchaseOrders[0];
    setInvPoId(firstPo?.id ?? '');
    setInvSubtotal(firstPo ? String(firstPo.subtotal) : '');
    setInvGst(firstPo ? String(firstPo.taxAmount) : '');
    setInvNumber('');
    setInvGrn('');
    setInvAttachment(undefined);
    setInvError(null);
    setShowInvoiceModal(true);
  }

  function handlePoSelectChange(poId: string) {
    setInvPoId(poId);
    const po = purchaseOrders.find((p) => p.id === poId);
    if (po) {
      setInvSubtotal(String(po.subtotal));
      setInvGst(String(po.taxAmount));
      const matchingGrn = goodsReceipts.find((g) => g.poId === po.id);
      setInvGrn(matchingGrn?.grnNumber ?? '');
    }
  }

  async function handleUploadInvoicePdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/attachments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          base64Data,
        }),
      });
      const data = (await res.json()) as AttachmentMeta & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setInvAttachment(data);
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Unable to upload PDF.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSaveInvoice(e: React.FormEvent) {
    e.preventDefault();
    setSavingInv(true);
    setInvError(null);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          invoiceNumber: invNumber,
          poId: invPoId,
          grnNumber: invGrn || undefined,
          subtotalAmount: Number(invSubtotal),
          gstAmount: Number(invGst),
          dueDate: invDueDate,
          attachment: invAttachment,
        }),
      });
      const data = (await res.json()) as VendorInvoice & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to record invoice.');
      setShowInvoiceModal(false);
      await onRefreshSnapshot();
      onNotify(`Logged invoice ${data.invoiceNumber} (${data.matchStatus}).`);
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setSavingInv(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    setSavingPay(true);
    setPayError(null);
    try {
      const res = await fetch(`/api/invoices/${payInvoice.id}/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          reference: payRef,
          notes: payNotes,
        }),
      });
      const data = (await res.json()) as VendorInvoice & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to record payment.');
      setPayInvoice(null);
      await onRefreshSnapshot();
      if (inspectInvoice?.id === data.id) setInspectInvoice(data);
      onNotify(`Payment recorded for ${data.invoiceNumber} (${data.paymentStatus}).`);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSavingPay(false);
    }
  }

  async function handleDownloadAttachment(att: AttachmentMeta) {
    const res = await fetch(`/api/attachments/${att.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Invoiced</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(totalInvoiced)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Payments Settled</p>
          <p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
            {formatCompactCurrency(totalPaid)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Accounts Payable Balance
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatCompactCurrency(outstanding)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            3-Way Match Discrepancies
          </p>
          <p className="mt-2 text-2xl font-semibold text-red-700 dark:text-red-400 font-mono tabular-nums">
            {discrepancyCount}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(['All', 'Unpaid', 'Partially Paid', 'Paid', 'Discrepancy'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {canCreateInvoice && (
          <button
            type="button"
            onClick={openNewInvoiceModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Vendor Invoice
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Invoice No.</th>
                <th className="py-3 px-3">PO / GRN</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">3-Way Match</th>
                <th className="py-3 px-3 text-right">Total (₹)</th>
                <th className="py-3 px-3 text-right">Paid (₹)</th>
                <th className="py-3 px-3">Payment Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filtered.map((inv) => {
                const balance = Math.max(0, inv.totalAmount - inv.paidAmount);
                return (
                  <tr
                    key={inv.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      <div className="text-blue-700 dark:text-blue-400">{inv.poNumber}</div>
                      {inv.grnNumber && <div className="text-slate-400">{inv.grnNumber}</div>}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {inv.vendorName}
                      </div>
                      {inv.discrepancyNote && (
                        <div className="text-red-700 dark:text-red-400 flex items-center gap-1 mt-0.5">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-xs">{inv.discrepancyNote}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDate(inv.dueDate)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={getStatusTextClass(inv.matchStatus)}>{inv.matchStatus}</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(inv.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatCurrency(inv.paidAmount)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={getStatusTextClass(inv.paymentStatus)}>
                        {inv.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectInvoice(inv)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                          title="Inspect payment history"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canRecordPayment && inv.paymentStatus !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayInvoice(inv);
                              setPayAmount(String(balance));
                              setPayRef('');
                              setPayNotes('');
                              setPayError(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                    No vendor invoices match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Invoice Modal */}
      {showInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveInvoice}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Log Vendor Tax Invoice & Run 3-Way Match</h3>
              <button
                type="button"
                onClick={() => setShowInvoiceModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {invError && (
                <div className="p-3 text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {invError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Vendor Invoice Number</label>
                  <input
                    type="text"
                    value={invNumber}
                    onChange={(e) => setInvNumber(e.target.value)}
                    placeholder="INV-2026-9910"
                    required
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Due Date</label>
                  <input
                    type="date"
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Purchase Order</label>
                  <select
                    value={invPoId}
                    onChange={(e) => handlePoSelectChange(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {purchaseOrders
                      .filter((p) => p.status !== 'Cancelled')
                      .map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.poNumber} · {po.vendorName} ({formatCompactCurrency(po.totalAmount)})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Linked GRN (Optional)</label>
                  <input
                    type="text"
                    value={invGrn}
                    onChange={(e) => setInvGrn(e.target.value)}
                    placeholder="GRN-2026-0418"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Taxable Subtotal (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={invSubtotal}
                    onChange={(e) => setInvSubtotal(e.target.value)}
                    required
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">GST Amount (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={invGst}
                    onChange={(e) => setInvGst(e.target.value)}
                    required
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Tax Invoice PDF</label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Attach Invoice PDF'}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg"
                      onChange={(e) => void handleUploadInvoicePdf(e)}
                      className="hidden"
                    />
                  </label>
                  {invAttachment && (
                    <span className="text-blue-700 dark:text-blue-400">{invAttachment.fileName}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowInvoiceModal(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingInv}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg cursor-pointer"
              >
                {savingInv ? 'Verifying...' : 'Save & Run 3-Way Match'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">
                Record Payment · {payInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              {payError && (
                <div className="p-3 text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {payError}
                </div>
              )}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg flex justify-between font-mono">
                <span>Balance Due:</span>
                <span className="font-semibold">
                  {formatCurrency(Math.max(0, payInvoice.totalAmount - payInvoice.paidAmount))}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Payment Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    required
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Settlement Rail</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentRecord['method'])}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="NEFT">NEFT</option>
                    <option value="RTGS">RTGS</option>
                    <option value="IMPS">IMPS</option>
                    <option value="UPI Corporate">UPI Corporate</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">UTR / Transaction Reference</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UTR-HDFC261203..."
                  required
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Remittance Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                {savingPay ? 'Processing...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inspect Payment History Drawer */}
      {inspectInvoice && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="font-mono text-xs text-slate-500">{inspectInvoice.poNumber}</div>
                <h3 className="text-sm font-semibold mt-0.5">{inspectInvoice.invoiceNumber}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectInvoice(null)}
                className="p-2 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500">Taxable Subtotal</span>
                  <span>{formatCurrency(inspectInvoice.subtotalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">GST</span>
                  <span>{formatCurrency(inspectInvoice.gstAmount)}</span>
                </div>
                <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1.5">
                  <span>Invoice Total</span>
                  <span>{formatCurrency(inspectInvoice.totalAmount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Paid to Date</span>
                  <span>{formatCurrency(inspectInvoice.paidAmount)}</span>
                </div>
              </div>

              {inspectInvoice.attachment && (
                <button
                  type="button"
                  onClick={() => void handleDownloadAttachment(inspectInvoice.attachment!)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-blue-700 dark:text-blue-400 cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <FileText className="w-3.5 h-3.5" />
                    {inspectInvoice.attachment.fileName}
                  </span>
                  <span>Download</span>
                </button>
              )}

              <div>
                <h4 className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Payment Tranches ({inspectInvoice.payments.length})
                </h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {inspectInvoice.payments.map((p) => (
                    <div key={p.id} className="p-3 space-y-0.5">
                      <div className="flex justify-between font-mono font-semibold">
                        <span>
                          {p.method} · {p.reference}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(p.amount)}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        {formatDate(p.date)} · Recorded by {p.recordedBy}
                      </div>
                      {p.notes && <div className="text-slate-400">{p.notes}</div>}
                    </div>
                  ))}
                  {inspectInvoice.payments.length === 0 && (
                    <div className="p-4 text-center text-slate-500">No payments recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
