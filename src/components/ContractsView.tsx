import {
  AlertTriangle,
  Ban,
  FileText,
  Plus,
  RefreshCw,
  ShoppingBag,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { AttachmentMeta, UserRole, Vendor, VendorContract } from '../types/procurement.ts';
import { formatCompactCurrency, formatDate, getStatusTextClass } from '../utils/format.ts';

interface ContractsViewProps {
  contracts: VendorContract[];
  vendors: Vendor[];
  searchQuery: string;
  authToken: string;
  userRole: UserRole;
  onCreateContract: (payload: {
    title: string;
    vendorId: string;
    annualValue: number;
    startDate: string;
    endDate: string;
    autoRenew: boolean;
    slaUptimeOrDelivery: string;
    deliveryConditions: string;
    documents: AttachmentMeta[];
  }) => Promise<void>;
  onContractAction: (id: string, action: 'renew' | 'terminate') => Promise<void>;
  onQuickReorderFromContract: (contract: VendorContract) => void;
}

export function ContractsView({
  contracts,
  vendors,
  searchQuery,
  authToken,
  userRole,
  onCreateContract,
  onContractAction,
  onQuickReorderFromContract,
}: ContractsViewProps) {
  const canManage = userRole === 'Admin' || userRole === 'Buyer';
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? '');
  const [annualValue, setAnnualValue] = useState('2500000');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  );
  const [autoRenew, setAutoRenew] = useState(true);
  const [sla, setSla] = useState('97% on-time dispatch within 5 business days');
  const [deliveryConditions, setDeliveryConditions] = useState(
    'FOR Receiving Bay with QA calibration certificate',
  );
  const [documents, setDocuments] = useState<AttachmentMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmTerminate, setConfirmTerminate] = useState<VendorContract | null>(null);

  const expiringContracts = contracts.filter(
    (c) => c.status === 'Expiring Soon' || c.status === 'Expired',
  );

  const filtered = contracts.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      c.contractNumber.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.vendorName.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
    );
  });

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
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
      setDocuments((prev) => [...prev, data]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDownloadDoc(doc: AttachmentMeta) {
    const res = await fetch(`/api/attachments/${doc.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onCreateContract({
        title,
        vendorId,
        annualValue: Number(annualValue) || 0,
        startDate,
        endDate,
        autoRenew,
        slaUptimeOrDelivery: sla,
        deliveryConditions,
        documents,
      });
      setShowModal(false);
      setTitle('');
      setDocuments([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create contract.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAction(id: string, action: 'renew' | 'terminate') {
    setBusyId(id);
    try {
      await onContractAction(id, action);
      setConfirmTerminate(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Rate Contracts & SLA Renewals
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Master service agreements, delivery conditions, expiry monitoring, and call-off PRs
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Contract
          </button>
        )}
      </div>

      {expiringContracts.length > 0 && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              <span className="font-semibold">Automatic Expiry Reminder:</span>{' '}
              {expiringContracts.map((c) => `${c.contractNumber} (${c.vendorName} · ends ${formatDate(c.endDate)})`).join(' · ')}
            </span>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Contract ID</th>
                <th className="py-3 px-3">Agreement, SLA & Delivery Conditions</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Term</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Annual Cap</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    <div>{c.contractNumber}</div>
                    {c.documents && c.documents.length > 0 && (
                      <div className="mt-1 flex flex-col gap-0.5">
                        {c.documents.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => void handleDownloadDoc(d)}
                            className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-sans cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            {d.fileName}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 max-w-sm">
                    <div className="font-medium text-slate-900 dark:text-slate-100 text-xs">
                      {c.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      SLA: {c.slaUptimeOrDelivery}
                    </div>
                    {c.deliveryConditions && (
                      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                        Delivery: {c.deliveryConditions}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs">
                    <div className="text-slate-900 dark:text-slate-100">{c.vendorName}</div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {c.category} · {c.paymentTerms}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <div>
                      {formatDate(c.startDate)} – {formatDate(c.endDate)}
                    </div>
                    <div className="text-slate-400 dark:text-slate-500">
                      {c.autoRenew ? 'Auto-renew enabled' : 'Manual renewal'}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span className={getStatusTextClass(c.status)}>{c.status}</span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatCompactCurrency(c.annualValue)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {c.status !== 'Terminated' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onQuickReorderFromContract(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-md cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            Call-Off PR
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => void handleAction(c.id, 'renew')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md cursor-pointer"
                                title="Renew +12 months"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                Renew
                              </button>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => setConfirmTerminate(c)}
                                className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                                title="Terminate contract"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No contracts match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Terminate Contract */}
      {confirmTerminate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Terminate Contract {confirmTerminate.contractNumber}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Terminating <span className="font-semibold">{confirmTerminate.title}</span> with{' '}
              {confirmTerminate.vendorName} disables auto-renewal and blocks further call-off
              requisitions.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTerminate(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Keep Active
              </button>
              <button
                type="button"
                disabled={busyId === confirmTerminate.id}
                onClick={() => void handleAction(confirmTerminate.id, 'terminate')}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Confirm Termination
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Execute Vendor Rate Contract
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {error && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {error}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Contract Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Annual Server Rack & UPS Maintenance Rate Card"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Vendor
                  </label>
                  <select
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Annual Cap (₹ INR)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={annualValue}
                    onChange={(e) => setAnnualValue(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SLA Uptime / Dispatch Requirement
                </label>
                <input
                  type="text"
                  value={sla}
                  onChange={(e) => setSla(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Delivery Conditions
                </label>
                <input
                  type="text"
                  value={deliveryConditions}
                  onChange={(e) => setDeliveryConditions(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Signed Agreement PDF / Annexures
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Attach Agreement PDF'}
                    <input
                      type="file"
                      accept=".pdf,.docx,.png,.jpg"
                      onChange={(e) => void handleFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                  {documents.map((d) => (
                    <span
                      key={d.id}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded"
                    >
                      {d.fileName}
                    </span>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRenew}
                  onChange={(e) => setAutoRenew(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Enable automatic 12-month renewal unless cancelled 30 days prior
              </label>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Contract'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
