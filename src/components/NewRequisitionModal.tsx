import { AlertTriangle, FileText, Paperclip, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AiRequisitionDraft,
  AttachmentMeta,
  PriorityLevel,
  Requisition,
  Vendor,
  VendorContract,
} from '../types/procurement.ts';
import { formatCurrency, formatDate } from '../utils/format.ts';

export interface RequisitionFormPayload {
  title: string;
  department: string;
  preferredVendorId: string;
  preferredVendorName: string;
  priority: PriorityLevel;
  neededBy: string;
  justification: string;
  submitImmediately: boolean;
  attachments: AttachmentMeta[];
  items: Array<{
    sku: string;
    description: string;
    category: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    requiredDate?: string;
  }>;
}

interface NewRequisitionModalProps {
  vendors: Vendor[];
  departments: string[];
  authToken: string;
  prefillContract?: VendorContract | null;
  editingRequisition?: Requisition | null;
  onClose: () => void;
  onSaveRequisition: (payload: RequisitionFormPayload, editingId?: string) => Promise<void>;
}

interface DraftItemRow {
  id: string;
  sku: string;
  description: string;
  category: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  requiredDate: string;
}

interface DuplicateMatch {
  id: string;
  prNumber: string;
  title: string;
  status: string;
  totalAmount: number;
  createdAt: string;
}

export function NewRequisitionModal({
  vendors,
  departments,
  authToken,
  prefillContract,
  editingRequisition,
  onClose,
  onSaveRequisition,
}: NewRequisitionModalProps) {
  const defaultNeededBy = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState(departments[0] ?? 'Engineering & R&D');
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? '');
  const [priority, setPriority] = useState<PriorityLevel>('Standard');
  const [neededBy, setNeededBy] = useState(defaultNeededBy);
  const [justification, setJustification] = useState('');
  const [items, setItems] = useState<DraftItemRow[]>([
    {
      id: 'row-1',
      sku: 'ITEM-101',
      description: '',
      category: 'Industrial & MRO',
      quantity: 1,
      unit: 'Unit',
      unitPrice: 0,
      requiredDate: defaultNeededBy,
    },
  ]);
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [pendingSubmitFlag, setPendingSubmitFlag] = useState<boolean | null>(null);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (editingRequisition) {
      setTitle(editingRequisition.title);
      setDepartment(editingRequisition.department);
      setVendorId(editingRequisition.preferredVendorId || vendors[0]?.id || '');
      setPriority(editingRequisition.priority);
      setNeededBy(editingRequisition.neededBy);
      setJustification(editingRequisition.justification);
      setAttachments(editingRequisition.attachments ?? []);
      setItems(
        editingRequisition.items.map((item) => ({
          id: item.id,
          sku: item.sku,
          description: item.description,
          category: item.category,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          requiredDate: item.requiredDate ?? editingRequisition.neededBy,
        })),
      );
      return;
    }

    if (prefillContract) {
      setTitle(`Call-Off Order: ${prefillContract.title}`);
      setVendorId(prefillContract.vendorId);
      setJustification(
        `Scheduled call-off against master contract ${prefillContract.contractNumber} (${prefillContract.slaUptimeOrDelivery}).`,
      );
      setItems([
        {
          id: `calloff-${Date.now()}`,
          sku: prefillContract.contractNumber,
          description: prefillContract.title,
          category: prefillContract.category,
          quantity: 1,
          unit: 'Lot',
          unitPrice: Math.round(prefillContract.annualValue / 12),
          requiredDate: defaultNeededBy,
        },
      ]);
    }
  }, [editingRequisition, prefillContract, vendors, defaultNeededBy]);

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

  async function handleAiDraft() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/draft-requisition', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      const data = (await res.json()) as AiRequisitionDraft & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to draft requisition.');
      }

      setTitle(data.title);
      if (departments.includes(data.department)) {
        setDepartment(data.department);
      }
      if (data.priority === 'Standard' || data.priority === 'Urgent' || data.priority === 'Critical') {
        setPriority(data.priority);
      }
      const matchedVendor = vendors.find(
        (v) => v.name.toLowerCase() === data.suggestedVendorName.toLowerCase(),
      );
      if (matchedVendor) {
        setVendorId(matchedVendor.id);
      }
      setJustification(data.justification);
      if (Array.isArray(data.items) && data.items.length > 0) {
        setItems(
          data.items.map((item, idx) => ({
            id: `ai-row-${Date.now()}-${idx}`,
            sku: item.sku,
            description: item.description,
            category: item.category,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            requiredDate: neededBy,
          })),
        );
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate draft.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Attachment exceeds maximum size of 2 MB.');
      return;
    }

    setUploadingFile(true);
    setUploadError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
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
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        }),
      });
      const data = (await res.json()) as AttachmentMeta & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Upload failed.');
      }
      setAttachments((prev) => [...prev, data]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload attachment.');
    } finally {
      setUploadingFile(false);
    }
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}`,
        sku: `ITEM-${101 + prev.length}`,
        description: '',
        category: 'General',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 0,
        requiredDate: neededBy,
      },
    ]);
  }

  function updateRow(id: string, field: keyof DraftItemRow, value: string | number) {
    setItems((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  function removeRow(id: string) {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((r) => r.id !== id));
  }

  async function executeSave(submitImmediately: boolean) {
    setSaving(true);
    setSubmitError(null);
    try {
      const vendor = vendors.find((v) => v.id === vendorId);
      await onSaveRequisition(
        {
          title,
          department,
          preferredVendorId: vendor?.id ?? '',
          preferredVendorName: vendor?.name ?? 'Kestrel Precision Hardware',
          priority,
          neededBy,
          justification,
          submitImmediately,
          attachments,
          items: items.map(
            ({ sku, description, category, quantity, unit, unitPrice, requiredDate }) => ({
              sku,
              description,
              category,
              quantity,
              unit,
              unitPrice,
              requiredDate: requiredDate || neededBy,
            }),
          ),
        },
        editingRequisition?.id,
      );
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save requisition.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAttemptSave(submitImmediately: boolean) {
    setSubmitError(null);
    if (!title.trim()) {
      setSubmitError('Requisition title is required.');
      return;
    }
    if (items.some((i) => !i.description.trim() || i.quantity <= 0)) {
      setSubmitError('Every line item requires a product description and positive quantity.');
      return;
    }

    // Skip duplicate warning when editing an existing PR or user already confirmed bypass
    if (!editingRequisition && pendingSubmitFlag === null) {
      try {
        const res = await fetch('/api/requisitions/check-duplicate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            department,
            items: items.map((i) => ({ sku: i.sku, description: i.description })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { duplicates?: DuplicateMatch[] };
          if (data.duplicates && data.duplicates.length > 0) {
            setDuplicates(data.duplicates);
            setPendingSubmitFlag(submitImmediately);
            return;
          }
        }
      } catch {
        // Non-blocking fallback: continue save if duplicate check endpoint is temporarily unreachable
      }
    }

    await executeSave(submitImmediately);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingRequisition
                ? `Edit Requisition · ${editingRequisition.prNumber}`
                : 'New Purchase Requisition'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Describe your requirement for automated INR line-item structuring or attach vendor
              specifications directly
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
          {!editingRequisition && (
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Smart Requisition Drafter
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Need 6 ESD soldering stations and 20 spools of lead-free solder for Line 2"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={handleAiDraft}
                  disabled={aiLoading || aiPrompt.trim().length < 8}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading ? 'Drafting...' : 'Draft Line Items'}
                </button>
              </div>
              {aiError && <p className="text-xs text-red-700 dark:text-red-400">{aiError}</p>}
            </div>
          )}

          {submitError && (
            <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {submitError}
            </div>
          )}

          {duplicates.length > 0 && pendingSubmitFlag !== null && (
            <div className="p-4 text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Possible Duplicate Requisition Detected in {department}
              </div>
              <ul className="space-y-1 text-amber-800 dark:text-amber-300">
                {duplicates.map((dup) => (
                  <li key={dup.id} className="font-mono">
                    {dup.prNumber} · {dup.title} ({dup.status} · {formatCurrency(dup.totalAmount)} ·{' '}
                    {formatDate(dup.createdAt)})
                  </li>
                ))}
              </ul>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void executeSave(pendingSubmitFlag)}
                  className="px-3 py-1.5 font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md cursor-pointer"
                >
                  Proceed Anyway
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDuplicates([]);
                    setPendingSubmitFlag(null);
                  }}
                  className="px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer"
                >
                  Review Items
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Requisition Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Assembly Line 2 ESD Workstations"
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Department & Cost Center
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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
                Preferred Vendor
              </label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.paymentTerms})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Standard">Standard</option>
                <option value="Urgent">Urgent</option>
                <option value="Critical">Critical</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Required Delivery Date
              </label>
              <input
                type="date"
                value={neededBy}
                onChange={(e) => setNeededBy(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Justification
              </label>
              <textarea
                rows={2}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Explain operational impact or project milestone..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Line Items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Line Items (₹ INR)
              </h3>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Line Item
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-2">SKU</th>
                    <th className="py-2 px-2">Product / Description</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 px-2">Unit</th>
                    <th className="py-2 px-2 text-right">Est. Price (₹)</th>
                    <th className="py-2 px-2">Req. Date</th>
                    <th className="py-2 px-2 text-right">Total</th>
                    <th className="py-2 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {items.map((row) => (
                    <tr key={row.id}>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.sku}
                          onChange={(e) => updateRow(row.id, 'sku', e.target.value)}
                          className="w-20 px-2 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.description}
                          onChange={(e) => updateRow(row.id, 'description', e.target.value)}
                          placeholder="Item name & specification"
                          className="w-full min-w-[160px] px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          min="1"
                          value={row.quantity}
                          onChange={(e) => updateRow(row.id, 'quantity', Number(e.target.value))}
                          className="w-16 ml-auto block text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.unit}
                          onChange={(e) => updateRow(row.id, 'unit', e.target.value)}
                          className="w-16 px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.unitPrice}
                          onChange={(e) => updateRow(row.id, 'unitPrice', Number(e.target.value))}
                          className="w-24 ml-auto block text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="date"
                          value={row.requiredDate}
                          onChange={(e) => updateRow(row.id, 'requiredDate', e.target.value)}
                          className="w-32 px-1.5 py-1.5 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="p-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(row.quantity * row.unitPrice)}
                      </td>
                      <td className="p-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          disabled={items.length <= 1}
                          className="p-1 text-slate-400 hover:text-red-700 dark:hover:text-red-400 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2.5 flex justify-end text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              Estimated Subtotal: {formatCurrency(subtotal)}
            </div>
          </div>

          {/* Supporting Document Attachments */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-700 dark:text-slate-300">
                  Supporting Documents & Specifications
                </h3>
                <p className="text-slate-500 dark:text-slate-400">
                  PDF, PNG, JPG, CSV, TXT, or DOCX (max 2 MB per file)
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" />
                <span>{uploadingFile ? 'Uploading...' : 'Attach File'}</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.docx"
                  onChange={handleFileSelect}
                  disabled={uploadingFile}
                  className="hidden"
                />
              </label>
            </div>

            {uploadError && <p className="text-red-700 dark:text-red-400">{uploadError}</p>}

            {attachments.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="px-3 py-2 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {att.fileName}
                      </span>
                      <span className="text-slate-400 font-mono shrink-0">
                        ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      className="text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          {editingRequisition ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAttemptSave(false)}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving Changes...' : 'Save Changes'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAttemptSave(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAttemptSave(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Submitting...' : 'Submit for Approval'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
