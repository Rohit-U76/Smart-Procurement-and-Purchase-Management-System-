import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Scale,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AiQuoteEvaluation,
  AttachmentMeta,
  PurchaseOrder,
  QuotationComparison,
  Requisition,
  UserRole,
  Vendor,
  VendorStatus,
} from '../types/procurement.ts';
import {
  downloadCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  getStatusTextClass,
} from '../utils/format.ts';

interface VendorsQuotesViewProps {
  vendors: Vendor[];
  quotations: QuotationComparison[];
  purchaseOrders: PurchaseOrder[];
  requisitions: Requisition[];
  userRole: UserRole;
  authToken: string;
  searchQuery: string;
  onRefreshSnapshot: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface QuoteDraftRow {
  id: string;
  vendorName: string;
  unitPrice: number;
  quantity: number;
  discountAmount: number;
  gstRate: number;
  shippingCost: number;
  deliveryDays: number;
  warranty: string;
  qualityScore: number;
  paymentTerms: string;
  notes: string;
  attachment?: AttachmentMeta;
}

const VENDOR_STATUS_FILTERS: Array<'All' | VendorStatus> = [
  'All',
  'Preferred',
  'Active',
  'Approved',
  'Pending',
  'Under Review',
  'Suspended',
  'Blacklisted',
];

function computeLocalLanded(row: QuoteDraftRow): number {
  const taxable = Math.max(0, row.unitPrice * row.quantity - row.discountAmount);
  return Math.round((taxable * (1 + row.gstRate / 100) + row.shippingCost) * 100) / 100;
}

function computeLocalScore(row: QuoteDraftRow, allRows: QuoteDraftRow[]): number {
  const totals = allRows.map(computeLocalLanded);
  const minTotal = Math.min(...totals.map((t) => Math.max(1, t)));
  const minDays = Math.min(...allRows.map((r) => Math.max(1, r.deliveryDays || 1)));
  const priceScore = (minTotal / Math.max(1, computeLocalLanded(row))) * 50;
  const deliveryScore = (minDays / Math.max(1, row.deliveryDays || 1)) * 25;
  const qualScore = (Math.min(100, Math.max(0, row.qualityScore || 85)) / 100) * 25;
  return Math.round((priceScore + deliveryScore + qualScore) * 10) / 10;
}

export function VendorsQuotesView({
  vendors,
  quotations,
  purchaseOrders,
  requisitions,
  userRole,
  authToken,
  searchQuery,
  onRefreshSnapshot,
  onNotify,
}: VendorsQuotesViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'directory' | 'quote-compare'>('directory');
  const [statusFilter, setStatusFilter] = useState<'All' | VendorStatus>('All');
  const [sortBy, setSortBy] = useState<'spend' | 'ontime' | 'quality' | 'name'>('spend');

  const canManageVendors = userRole === 'Admin' || userRole === 'Buyer';

  // Vendor Add/Edit Modal
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vName, setVName] = useState('');
  const [vCategory, setVCategory] = useState('Industrial & MRO');
  const [vSpec, setVSpec] = useState('');
  const [vContactName, setVContactName] = useState('');
  const [vContactEmail, setVContactEmail] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vGstin, setVGstin] = useState('');
  const [vPan, setVPan] = useState('');
  const [vAddress, setVAddress] = useState('');
  const [vTerms, setVTerms] = useState('Net 30');
  const [vLeadDays, setVLeadDays] = useState('7');
  const [vCountry, setVCountry] = useState('India');
  const [vStatus, setVStatus] = useState<VendorStatus>('Active');
  const [vBankName, setVBankName] = useState('');
  const [vAccountNumber, setVAccountNumber] = useState('');
  const [vIfscCode, setVIfscCode] = useState('');
  const [vDocs, setVDocs] = useState<AttachmentMeta[]>([]);
  const [vUploading, setVUploading] = useState(false);
  const [vSaving, setVSaving] = useState(false);
  const [vError, setVError] = useState<string | null>(null);

  // Vendor Detail & Delete Confirmation
  const [inspectVendor, setInspectVendor] = useState<Vendor | null>(null);
  const [confirmDeleteVendor, setConfirmDeleteVendor] = useState<Vendor | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Smart Quotation State
  const [selectedRfqId, setSelectedRfqId] = useState<string>(quotations[0]?.id ?? 'new');
  const [rfqTitle, setRfqTitle] = useState(
    quotations[0]?.title ??
      'CNC Spindle Tri-Axial Vibration Sensors & ISO Calibration Kit',
  );
  const [linkedPrId, setLinkedPrId] = useState(quotations[0]?.requisitionId ?? '');
  const [quotes, setQuotes] = useState<QuoteDraftRow[]>(
    quotations[0]?.quotes.map((q) => ({
      id: q.id,
      vendorName: q.vendorName,
      unitPrice: q.unitPrice,
      quantity: q.quantity,
      discountAmount: q.discountAmount,
      gstRate: q.gstRate,
      shippingCost: q.shippingCost,
      deliveryDays: q.deliveryDays,
      warranty: q.warranty,
      qualityScore: q.qualityScore,
      paymentTerms: q.paymentTerms,
      notes: q.notes,
      attachment: q.attachment,
    })) ?? [
      {
        id: 'q1',
        vendorName: 'Kestrel Precision Hardware',
        unitPrice: 122000,
        quantity: 15,
        discountAmount: 45000,
        gstRate: 18,
        shippingCost: 28000,
        deliveryDays: 5,
        warranty: '24 Months Onsite',
        qualityScore: 98,
        paymentTerms: 'Net 30',
        notes: 'Ready stock in Chakan warehouse; calibration included.',
      },
      {
        id: 'q2',
        vendorName: 'Vektor Lab Instruments',
        unitPrice: 114000,
        quantity: 15,
        discountAmount: 0,
        gstRate: 18,
        shippingCost: 96000,
        deliveryDays: 14,
        warranty: '18 Months OEM',
        qualityScore: 95,
        paymentTerms: 'Net 60',
        notes: 'Air freight from Munich.',
      },
    ],
  );
  const [awardVendor, setAwardVendor] = useState(quotations[0]?.selectedVendorName ?? '');
  const [awardReason, setAwardReason] = useState(quotations[0]?.selectionReason ?? '');
  const [savingRfq, setSavingRfq] = useState(false);
  const [awardingRfq, setAwardingRfq] = useState(false);
  const [quoteActionError, setQuoteActionError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<AiQuoteEvaluation | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const activeSavedRfq = quotations.find((q) => q.id === selectedRfqId) ?? null;

  const filteredVendors = vendors
    .filter((v) => {
      const matchesStatus = statusFilter === 'All' || v.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        (v.gstin ?? '').toLowerCase().includes(q) ||
        (v.specialization ?? '').toLowerCase().includes(q) ||
        v.country.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === 'spend') return b.ytdSpend - a.ytdSpend;
      if (sortBy === 'ontime') return b.onTimeRate - a.onTimeRate;
      if (sortBy === 'quality') return b.qualityScore - a.qualityScore;
      return a.name.localeCompare(b.name);
    });

  function openCreateVendor() {
    setEditingVendor(null);
    setVName('');
    setVCategory('Industrial & MRO');
    setVSpec('');
    setVContactName('');
    setVContactEmail('');
    setVPhone('');
    setVGstin('');
    setVPan('');
    setVAddress('');
    setVTerms('Net 30');
    setVLeadDays('7');
    setVCountry('India');
    setVStatus('Active');
    setVBankName('');
    setVAccountNumber('');
    setVIfscCode('');
    setVDocs([]);
    setVError(null);
    setShowVendorModal(true);
  }

  function openEditVendor(v: Vendor) {
    setEditingVendor(v);
    setVName(v.name);
    setVCategory(v.category);
    setVSpec(v.specialization ?? '');
    setVContactName(v.contactName);
    setVContactEmail(v.contactEmail);
    setVPhone(v.phone ?? '');
    setVGstin(v.gstin ?? '');
    setVPan(v.pan ?? '');
    setVAddress(v.address ?? '');
    setVTerms(v.paymentTerms);
    setVLeadDays(String(v.leadTimeDays));
    setVCountry(v.country);
    setVStatus(v.status);
    setVBankName(v.bankMasked ? '' : v.bankName ?? '');
    setVAccountNumber(v.bankMasked ? '' : v.accountNumber ?? '');
    setVIfscCode(v.bankMasked ? '' : v.ifscCode ?? '');
    setVDocs(v.documents ?? []);
    setVError(null);
    setShowVendorModal(true);
  }

  async function uploadFile(file: File): Promise<AttachmentMeta> {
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
    return data;
  }

  async function handleVendorFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setVUploading(true);
    setVError(null);
    try {
      const meta = await uploadFile(file);
      setVDocs((prev) => [...prev, meta]);
    } catch (err) {
      setVError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setVUploading(false);
      e.target.value = '';
    }
  }

  async function handleVendorSubmit(e: React.FormEvent) {
    e.preventDefault();
    setVSaving(true);
    setVError(null);
    try {
      const payload = {
        name: vName,
        category: vCategory,
        specialization: vSpec,
        contactName: vContactName,
        contactEmail: vContactEmail,
        phone: vPhone,
        gstin: vGstin,
        pan: vPan,
        address: vAddress,
        paymentTerms: vTerms,
        leadTimeDays: Number(vLeadDays) || 7,
        country: vCountry,
        status: vStatus,
        bankName: vBankName,
        accountNumber: vAccountNumber,
        ifscCode: vIfscCode,
        documents: vDocs,
      };
      const url = editingVendor ? `/api/vendors/${editingVendor.id}` : '/api/vendors';
      const method = editingVendor ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { name?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save vendor.');
      await onRefreshSnapshot();
      setShowVendorModal(false);
      onNotify(
        editingVendor
          ? `Updated vendor ${data.name ?? vName}.`
          : `Onboarded vendor ${data.name ?? vName}.`,
      );
    } catch (err) {
      setVError(err instanceof Error ? err.message : 'Unable to save vendor.');
    } finally {
      setVSaving(false);
    }
  }

  async function handleVendorStatusChange(vendorId: string, status: VendorStatus) {
    try {
      const res = await fetch(`/api/vendors/${vendorId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as Vendor & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update status.');
      await onRefreshSnapshot();
      if (inspectVendor?.id === vendorId) setInspectVendor(data);
      onNotify(`${data.name} status updated to ${data.status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  async function handleDeleteVendor() {
    if (!confirmDeleteVendor) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/vendors/${confirmDeleteVendor.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Cannot delete vendor.');
      const deletedName = confirmDeleteVendor.name;
      setConfirmDeleteVendor(null);
      if (inspectVendor?.id === confirmDeleteVendor.id) setInspectVendor(null);
      await onRefreshSnapshot();
      onNotify(`Removed vendor ${deletedName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
      setConfirmDeleteVendor(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleDownloadAttachment(attId: string, fileName: string) {
    const res = await fetch(`/api/attachments/${attId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function loadSavedRfq(rfq: QuotationComparison) {
    setSelectedRfqId(rfq.id);
    setRfqTitle(rfq.title);
    setLinkedPrId(rfq.requisitionId ?? '');
    setQuotes(
      rfq.quotes.map((q) => ({
        id: q.id,
        vendorName: q.vendorName,
        unitPrice: q.unitPrice,
        quantity: q.quantity,
        discountAmount: q.discountAmount,
        gstRate: q.gstRate,
        shippingCost: q.shippingCost,
        deliveryDays: q.deliveryDays,
        warranty: q.warranty,
        qualityScore: q.qualityScore,
        paymentTerms: q.paymentTerms,
        notes: q.notes,
        attachment: q.attachment,
      })),
    );
    setAwardVendor(rfq.selectedVendorName ?? rfq.quotes[0]?.vendorName ?? '');
    setAwardReason(rfq.selectionReason ?? '');
    setQuoteActionError(null);
    setEvalResult(null);
  }

  function startNewRfq() {
    setSelectedRfqId('new');
    setRfqTitle('');
    setLinkedPrId('');
    setQuotes([
      {
        id: `q-${Date.now()}-1`,
        vendorName: vendors[0]?.name ?? 'Kestrel Precision Hardware',
        unitPrice: 50000,
        quantity: 10,
        discountAmount: 10000,
        gstRate: 18,
        shippingCost: 12000,
        deliveryDays: 5,
        warranty: '24 Months Onsite',
        qualityScore: 96,
        paymentTerms: 'Net 30',
        notes: '',
      },
      {
        id: `q-${Date.now()}-2`,
        vendorName: vendors[1]?.name ?? 'Northstar Cloud Systems',
        unitPrice: 48500,
        quantity: 10,
        discountAmount: 0,
        gstRate: 18,
        shippingCost: 18000,
        deliveryDays: 8,
        warranty: '12 Months Standard',
        qualityScore: 91,
        paymentTerms: 'Net 45',
        notes: '',
      },
    ]);
    setAwardVendor('');
    setAwardReason('');
    setQuoteActionError(null);
    setEvalResult(null);
  }

  async function handleQuoteAttachmentUpload(rowId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const meta = await uploadFile(file);
      setQuotes((prev) => prev.map((q) => (q.id === rowId ? { ...q, attachment: meta } : q)));
    } catch (err) {
      setQuoteActionError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSaveComparison() {
    setSavingRfq(true);
    setQuoteActionError(null);
    try {
      const res = await fetch('/api/quotations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: rfqTitle,
          requisitionId: linkedPrId || undefined,
          quotes,
        }),
      });
      const data = (await res.json()) as QuotationComparison & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Unable to save quote comparison.');
      await onRefreshSnapshot();
      setSelectedRfqId(data.id);
      const top = [...data.quotes].sort((a, b) => b.evaluatedScore - a.evaluatedScore)[0];
      if (top) setAwardVendor(top.vendorName);
      onNotify(`Saved comparison ${data.rfqNumber} with evaluated vendor scores.`);
    } catch (err) {
      setQuoteActionError(err instanceof Error ? err.message : 'Unable to save comparison.');
    } finally {
      setSavingRfq(false);
    }
  }

  async function handleSelectWinner() {
    if (!activeSavedRfq) {
      setQuoteActionError('Save the quotation comparison first before recording an award decision.');
      return;
    }
    setAwardingRfq(true);
    setQuoteActionError(null);
    try {
      const res = await fetch(`/api/quotations/${activeSavedRfq.id}/select`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          selectedVendorName: awardVendor,
          selectionReason: awardReason,
        }),
      });
      const data = (await res.json()) as QuotationComparison & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Unable to award quote.');
      await onRefreshSnapshot();
      onNotify(`Awarded ${data.rfqNumber} to ${data.selectedVendorName}.`);
    } catch (err) {
      setQuoteActionError(err instanceof Error ? err.message : 'Unable to record award.');
    } finally {
      setAwardingRfq(false);
    }
  }

  async function handleEvaluateQuotes() {
    setEvalLoading(true);
    setEvalError(null);
    try {
      const aiQuotes = quotes.map((q) => ({
        vendorName: q.vendorName,
        quotedSubtotal: Math.max(0, q.unitPrice * q.quantity - q.discountAmount),
        shippingCost: q.shippingCost,
        leadTimeDays: q.deliveryDays,
        paymentTerms: q.paymentTerms,
        notes: `Warranty: ${q.warranty}; Quality: ${q.qualityScore}/100. ${q.notes}`,
      }));
      const res = await fetch('/api/ai/compare-quotes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ rfqSummary: rfqTitle, quotes: aiQuotes }),
      });
      const data = (await res.json()) as AiQuoteEvaluation & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to evaluate supplier quotes.');
      setEvalResult(data);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Unable to evaluate quotes.');
    } finally {
      setEvalLoading(false);
    }
  }

  function handleExportComparisonReport() {
    const rows: string[][] = [
      [
        'RFQ Title',
        'Vendor',
        'Unit Price (INR)',
        'Qty',
        'Discount (INR)',
        'GST (%)',
        'Shipping (INR)',
        'Total Landed Price (INR)',
        'Delivery (Days)',
        'Warranty',
        'Quality Score',
        'Evaluated Score',
      ],
      ...quotes.map((q) => [
        rfqTitle || 'RFQ Comparison',
        q.vendorName,
        String(q.unitPrice),
        String(q.quantity),
        String(q.discountAmount),
        String(q.gstRate),
        String(q.shippingCost),
        String(computeLocalLanded(q)),
        String(q.deliveryDays),
        q.warranty,
        String(q.qualityScore),
        String(computeLocalScore(q, quotes)),
      ]),
    ];
    downloadCsv('meridian-quotation-comparison.csv', rows);
  }

  function updateQuoteRow(id: string, field: keyof QuoteDraftRow, value: string | number) {
    setQuotes((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  function addQuoteRow() {
    setQuotes((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}`,
        vendorName: 'New Bidding Supplier',
        unitPrice: 50000,
        quantity: quotes[0]?.quantity ?? 10,
        discountAmount: 0,
        gstRate: 18,
        shippingCost: 20000,
        deliveryDays: 7,
        warranty: '12 Months Standard',
        qualityScore: 88,
        paymentTerms: 'Net 30',
        notes: '',
      },
    ]);
  }

  function removeQuoteRow(id: string) {
    if (quotes.length <= 2) return;
    setQuotes((prev) => prev.filter((q) => q.id !== id));
  }

  const vendorPos = inspectVendor
    ? purchaseOrders.filter((po) => po.vendorId === inspectVendor.id)
    : [];
  const vendorBusinessTotal = vendorPos
    .filter((p) => p.status !== 'Cancelled')
    .reduce((s, p) => s + p.totalAmount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveSubTab('directory')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'directory'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Supplier Directory ({vendors.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('quote-compare')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'quote-compare'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Smart Quote Comparison ({quotations.length})
          </button>
        </div>

        {activeSubTab === 'directory' && canManageVendors && (
          <button
            type="button"
            onClick={openCreateVendor}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Onboard Vendor
          </button>
        )}
      </div>

      {activeSubTab === 'directory' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {VENDOR_STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
              >
                <option value="spend">YTD Business Value</option>
                <option value="ontime">On-Time Rate</option>
                <option value="quality">Quality Score</option>
                <option value="name">Company Name</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Code & GSTIN</th>
                    <th className="py-3 px-3">Supplier & Specialization</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Terms</th>
                    <th className="py-3 px-3 text-right">On-Time</th>
                    <th className="py-3 px-3 text-right">Quality</th>
                    <th className="py-3 px-3 text-right">YTD Spend</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {filteredVendors.map((v) => (
                    <tr
                      key={v.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">{v.code}</div>
                        <div className="text-slate-400 dark:text-slate-500">
                          {v.gstin || 'GSTIN pending'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100 text-xs">
                          {v.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {v.specialization || `${v.contactName} · ${v.contactEmail}`}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                        <div>{v.category}</div>
                        <div className="text-slate-400 dark:text-slate-500">{v.country}</div>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {v.paymentTerms} · {v.leadTimeDays}d
                      </td>
                      <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {v.onTimeRate.toFixed(1)}%
                      </td>
                      <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {v.qualityScore.toFixed(1)}%
                      </td>
                      <td className="py-3 px-3 text-right text-xs font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCompactCurrency(v.ytdSpend)}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <span
                          className={getStatusTextClass(
                            v.status === 'Approved' ? 'ApprovedVendor' : v.status,
                          )}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectVendor(v)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            title="Inspect KYC, Bank & Purchase History"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canManageVendors && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditVendor(v)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                                title="Edit vendor"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteVendor(v)}
                                className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                                title="Delete vendor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredVendors.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        No vendors match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Saved RFQs Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Saved RFQs:
              </span>
              {quotations.map((rfq) => (
                <button
                  key={rfq.id}
                  type="button"
                  onClick={() => loadSavedRfq(rfq)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer ${
                    selectedRfqId === rfq.id
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {rfq.rfqNumber} · {rfq.status}
                </button>
              ))}
            </div>
            {canManageVendors && (
              <button
                type="button"
                onClick={startNewRfq}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New RFQ Comparison
              </button>
            )}
          </div>

          {/* RFQ Builder & Comparison Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  RFQ Title & Technical Scope
                </label>
                <input
                  type="text"
                  value={rfqTitle}
                  onChange={(e) => setRfqTitle(e.target.value)}
                  placeholder="e.g. 15x Tri-axial Vibration Sensors for Line 3"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Linked Requisition (Optional)
                </label>
                <select
                  value={linkedPrId}
                  onChange={(e) => setLinkedPrId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">Standalone RFQ</option>
                  {requisitions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.prNumber} · {r.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3">Vendor Name</th>
                    <th className="py-2.5 px-2 text-right">Unit Price (₹)</th>
                    <th className="py-2.5 px-2 text-right">Qty</th>
                    <th className="py-2.5 px-2 text-right">Discount (₹)</th>
                    <th className="py-2.5 px-2 text-right">GST %</th>
                    <th className="py-2.5 px-2 text-right">Freight (₹)</th>
                    <th className="py-2.5 px-2 text-right">Total Landed (₹)</th>
                    <th className="py-2.5 px-2 text-right">Days</th>
                    <th className="py-2.5 px-2">Warranty</th>
                    <th className="py-2.5 px-2 text-right">Qual %</th>
                    <th className="py-2.5 px-2 text-right">Eval Score</th>
                    <th className="py-2.5 px-2">Quote PDF</th>
                    <th className="py-2.5 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {quotes.map((row) => {
                    const totalLanded = computeLocalLanded(row);
                    const evalScore = computeLocalScore(row, quotes);
                    const maxScore = Math.max(...quotes.map((q) => computeLocalScore(q, quotes)));
                    const isBest = evalScore === maxScore;
                    return (
                      <tr key={row.id} className={isBest ? 'bg-emerald-50/30 dark:bg-emerald-950/10' : ''}>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.vendorName}
                            onChange={(e) => updateQuoteRow(row.id, 'vendorName', e.target.value)}
                            className="w-40 px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            value={row.unitPrice}
                            onChange={(e) => updateQuoteRow(row.id, 'unitPrice', Number(e.target.value))}
                            className="w-24 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="1"
                            value={row.quantity}
                            onChange={(e) => updateQuoteRow(row.id, 'quantity', Number(e.target.value))}
                            className="w-16 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={row.discountAmount}
                            onChange={(e) => updateQuoteRow(row.id, 'discountAmount', Number(e.target.value))}
                            className="w-20 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="28"
                            value={row.gstRate}
                            onChange={(e) => updateQuoteRow(row.id, 'gstRate', Number(e.target.value))}
                            className="w-14 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={row.shippingCost}
                            onChange={(e) => updateQuoteRow(row.id, 'shippingCost', Number(e.target.value))}
                            className="w-20 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCompactCurrency(totalLanded)}
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="1"
                            value={row.deliveryDays}
                            onChange={(e) => updateQuoteRow(row.id, 'deliveryDays', Number(e.target.value))}
                            className="w-14 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.warranty}
                            onChange={(e) => updateQuoteRow(row.id, 'warranty', e.target.value)}
                            className="w-28 px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="1"
                            max="100"
                            value={row.qualityScore}
                            onChange={(e) => updateQuoteRow(row.id, 'qualityScore', Number(e.target.value))}
                            className="w-14 text-right font-mono tabular-nums px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="p-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              isBest
                                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                                : 'text-slate-700 dark:text-slate-300 font-semibold'
                            }
                          >
                            {evalScore}/100
                          </span>
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {row.attachment ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadAttachment(
                                  row.attachment!.id,
                                  row.attachment!.fileName,
                                )
                              }
                              className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              <Paperclip className="w-3 h-3" />
                              PDF
                            </button>
                          ) : (
                            <label className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                              <Upload className="w-3 h-3" />
                              <span>Attach</span>
                              <input
                                type="file"
                                accept=".pdf,.png,.jpg"
                                onChange={(e) => void handleQuoteAttachmentUpload(row.id, e)}
                                className="hidden"
                              />
                            </label>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeQuoteRow(row.id)}
                            disabled={quotes.length <= 2}
                            className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addQuoteRow}
                  className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  + Add Vendor Quote
                </button>
                <button
                  type="button"
                  onClick={handleExportComparisonReport}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Comparison Report
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canManageVendors && (
                  <button
                    type="button"
                    disabled={savingRfq}
                    onClick={() => void handleSaveComparison()}
                    className="px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {savingRfq ? 'Saving...' : 'Save RFQ Matrix'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleEvaluateQuotes}
                  disabled={evalLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  {evalLoading ? 'Evaluating with AI...' : 'Run AI Quote Analysis'}
                </button>
              </div>
            </div>

            {quoteActionError && (
              <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                {quoteActionError}
              </div>
            )}
            {evalError && (
              <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                {evalError}
              </div>
            )}

            {/* Best Vendor Selection & Reason Recorder */}
            {activeSavedRfq && (
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                {activeSavedRfq.status === 'Awarded' ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                          Awarded to {activeSavedRfq.selectedVendorName}
                        </div>
                        <div className="text-emerald-800 dark:text-emerald-300 mt-0.5">
                          Selection Reason: {activeSavedRfq.selectionReason}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      By {activeSavedRfq.awardedBy} · {formatDate(activeSavedRfq.awardedAt ?? '')}
                    </span>
                  </div>
                ) : (
                  canManageVendors && (
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Select Winning Vendor
                        </label>
                        <select
                          value={awardVendor}
                          onChange={(e) => setAwardVendor(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="">Choose vendor...</option>
                          {activeSavedRfq.quotes.map((q) => (
                            <option key={q.id} value={q.vendorName}>
                              {q.vendorName} (Score {q.evaluatedScore}/100)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Vendor Selection Reason (Audit Trail)
                        </label>
                        <input
                          type="text"
                          value={awardReason}
                          onChange={(e) => setAwardReason(e.target.value)}
                          placeholder="e.g. Highest composite score (98.4/100), shortest 5-day delivery, 24m onsite warranty"
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={awardingRfq}
                        onClick={() => void handleSelectWinner()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5" />
                        {awardingRfq ? 'Awarding...' : 'Award Best Vendor'}
                      </button>
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {evalResult && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    AI Recommended Award
                  </div>
                  <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {evalResult.recommendedVendor}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Cost Delta</div>
                  <div className="text-sm font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {evalResult.estimatedSavings}
                  </div>
                </div>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {evalResult.summary}
              </p>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Supplier</th>
                      <th className="py-2.5 px-3 text-right">Landed Subtotal</th>
                      <th className="py-2.5 px-3 text-right">Lead Time</th>
                      <th className="py-2.5 px-3">Risk</th>
                      <th className="py-2.5 px-3">Strengths</th>
                      <th className="py-2.5 px-4">Watchouts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {evalResult.vendorScores.map((vs, idx) => (
                      <tr key={idx}>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {vs.vendorName}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCurrency(vs.totalLandedCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {vs.leadTimeDays}d
                        </td>
                        <td className="py-3 px-3 font-medium">{vs.riskLevel}</td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {vs.strengths}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {vs.watchouts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Vendor Detail / KYC / Purchase History Drawer */}
      {inspectVendor && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {inspectVendor.code} · {inspectVendor.category}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspectVendor.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectVendor(null)}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div>
                  <div className="text-slate-500">GSTIN / Tax ID</div>
                  <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {inspectVendor.gstin || 'Not provided'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">PAN</div>
                  <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {inspectVendor.pan || 'Not provided'}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Registered Address & Contact</div>
                  <div className="text-slate-800 dark:text-slate-200 mt-0.5">
                    {inspectVendor.address || inspectVendor.country} · {inspectVendor.contactName} (
                    {inspectVendor.contactEmail} {inspectVendor.phone ? `· ${inspectVendor.phone}` : ''})
                  </div>
                </div>
              </div>

              {/* Role-restricted Bank Details */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    Supplier Settlement Bank Details
                  </span>
                  {inspectVendor.bankMasked && (
                    <span className="text-amber-700 dark:text-amber-400">
                      Masked ({userRole} role)
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-3 pt-1 font-mono">
                  <div>
                    <div className="text-slate-400">Bank</div>
                    <div className="text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectVendor.bankName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Account No.</div>
                    <div className="text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectVendor.accountNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">IFSC / SWIFT</div>
                    <div className="text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectVendor.ifscCode || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Controls */}
              {canManageVendors && (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Compliance Status:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['Preferred', 'Active', 'Suspended', 'Blacklisted'] as VendorStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleVendorStatusChange(inspectVendor.id, st)}
                          className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                            inspectVendor.status === st
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {st}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              )}

              {/* GST & KYC Documents */}
              {inspectVendor.documents && inspectVendor.documents.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    GST Certificate & Compliance Documents
                  </div>
                  <div className="space-y-1.5">
                    {inspectVendor.documents.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => void handleDownloadAttachment(doc.id, doc.fileName)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400">
                          <FileText className="w-3.5 h-3.5" />
                          {doc.fileName}
                        </span>
                        <span className="text-slate-400 font-mono">
                          {Math.ceil(doc.sizeBytes / 1024)} KB
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Purchase History & Total Business Value */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Purchase Order History ({vendorPos.length})
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    Lifetime Order Value: {formatCurrency(vendorBusinessTotal)}
                  </span>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {vendorPos.map((po) => (
                    <div key={po.id} className="px-3.5 py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {po.poNumber}
                        </div>
                        <div className="text-slate-500">
                          {formatDate(po.issuedDate)} · {po.department}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-medium">{formatCurrency(po.totalAmount)}</div>
                        <div className={getStatusTextClass(po.status)}>{po.status}</div>
                      </div>
                    </div>
                  ))}
                  {vendorPos.length === 0 && (
                    <div className="p-4 text-center text-slate-500">
                      No purchase orders issued to this vendor yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Vendor Modal */}
      {confirmDeleteVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Confirm Vendor Deletion
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Delete <span className="font-semibold">{confirmDeleteVendor.name}</span> (
              {confirmDeleteVendor.code}) from the supplier master? Vendors with existing purchase
              orders or active contracts cannot be deleted and should be Suspended or Blacklisted
              instead.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteVendor(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteVendor()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Vendor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vendor Onboarding / Edit Modal */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleVendorSubmit}
            className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingVendor ? `Edit Vendor · ${editingVendor.code}` : 'Onboard Enterprise Vendor'}
              </h3>
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {vError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {vError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Company Legal Name
                  </label>
                  <input
                    type="text"
                    value={vName}
                    onChange={(e) => setVName(e.target.value)}
                    placeholder="e.g. Bharat Precision Works Pvt. Ltd."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Primary Category
                  </label>
                  <input
                    type="text"
                    value={vCategory}
                    onChange={(e) => setVCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Product / Service Specialization
                </label>
                <input
                  type="text"
                  value={vSpec}
                  onChange={(e) => setVSpec(e.target.value)}
                  placeholder="e.g. CNC tooling, ISO-17025 calibration, precision fasteners"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Contact Name
                  </label>
                  <input
                    type="text"
                    value={vContactName}
                    onChange={(e) => setVContactName(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Order Email
                  </label>
                  <input
                    type="email"
                    value={vContactEmail}
                    onChange={(e) => setVContactEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={vPhone}
                    onChange={(e) => setVPhone(e.target.value)}
                    placeholder="+91 20 ..."
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={vGstin}
                    onChange={(e) => setVGstin(e.target.value.toUpperCase())}
                    placeholder="27AAACK4829L1Z8"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    PAN
                  </label>
                  <input
                    type="text"
                    value={vPan}
                    onChange={(e) => setVPan(e.target.value.toUpperCase())}
                    placeholder="AAACK4829L"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={vStatus}
                    onChange={(e) => setVStatus(e.target.value as VendorStatus)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Active">Active</option>
                    <option value="Preferred">Preferred</option>
                    <option value="Approved">Approved</option>
                    <option value="Pending">Pending</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Blacklisted">Blacklisted</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Registered Address
                </label>
                <input
                  type="text"
                  value={vAddress}
                  onChange={(e) => setVAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Payment Terms
                  </label>
                  <select
                    value={vTerms}
                    onChange={(e) => setVTerms(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Net 15">Net 15</option>
                    <option value="Net 30">Net 30</option>
                    <option value="Net 45">Net 45</option>
                    <option value="Net 60">Net 60</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lead Time (Days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={vLeadDays}
                    onChange={(e) => setVLeadDays(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={vCountry}
                    onChange={(e) => setVCountry(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={vBankName}
                    onChange={(e) => setVBankName(e.target.value)}
                    placeholder="HDFC Bank Ltd"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Account Number
                  </label>
                  <input
                    type="text"
                    value={vAccountNumber}
                    onChange={(e) => setVAccountNumber(e.target.value)}
                    placeholder="Account number"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    IFSC / SWIFT
                  </label>
                  <input
                    type="text"
                    value={vIfscCode}
                    onChange={(e) => setVIfscCode(e.target.value.toUpperCase())}
                    placeholder="HDFC0000104"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  GST Certificate & Compliance Documents
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {vUploading ? 'Uploading...' : 'Upload GST / PAN PDF'}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.docx"
                      onChange={(e) => void handleVendorFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                  {vDocs.map((d) => (
                    <span
                      key={d.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-md"
                    >
                      {d.fileName}
                      <button
                        type="button"
                        onClick={() => setVDocs((prev) => prev.filter((x) => x.id !== d.id))}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={vSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {vSaving ? 'Saving...' : editingVendor ? 'Update Vendor' : 'Save Vendor'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
