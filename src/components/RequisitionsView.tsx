import {
  ArrowUpDown,
  Check,
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ApprovalDelegation,
  AuthUser,
  Requisition,
  RequisitionStatus,
} from '../types/procurement.ts';
import {
  downloadCsv,
  formatCurrency,
  formatDate,
  formatDateTime,
  getStatusTextClass,
} from '../utils/format.ts';

interface RequisitionsViewProps {
  requisitions: Requisition[];
  delegations: ApprovalDelegation[];
  searchQuery: string;
  authUser: AuthUser;
  authToken: string;
  busyId: string | null;
  onOpenNewModal: () => void;
  onEditRequisition: (req: Requisition) => void;
  onRequisitionAction: (
    id: string,
    action: 'submit' | 'cancel' | 'approve' | 'reject' | 'convert_to_po',
    note?: string,
  ) => Promise<void>;
  selectedRequisition: Requisition | null;
  onSelectRequisition: (req: Requisition | null) => void;
}

const FILTERS: Array<'All' | RequisitionStatus> = [
  'All',
  'Draft',
  'Submitted',
  'Pending Approval',
  'Approved',
  'Rejected',
  'Cancelled',
  'Converted to PO',
];

const PAGE_SIZE = 10;

export function canUserApproveStep(
  req: Requisition,
  authUser: AuthUser,
  delegations: ApprovalDelegation[],
): { allowed: boolean; currentStepLabel: string } {
  if (req.status !== 'Pending Approval') {
    return { allowed: false, currentStepLabel: '' };
  }
  const currentStep = req.approvalSteps.find((s) => s.level === req.currentApprovalLevel);
  if (!currentStep) {
    return { allowed: false, currentStepLabel: '' };
  }
  const hasDelegation = delegations.some(
    (d) =>
      d.active &&
      d.fromRole === currentStep.requiredRole &&
      d.toUserEmail.toLowerCase() === authUser.email.toLowerCase() &&
      new Date(d.validUntil).getTime() >= Date.now(),
  );
  const allowed =
    authUser.role === 'Admin' ||
    authUser.role === currentStep.requiredRole ||
    hasDelegation;

  return {
    allowed,
    currentStepLabel: `L${currentStep.level}/${req.approvalSteps.length} · ${currentStep.requiredRole}`,
  };
}

export function RequisitionsView({
  requisitions,
  delegations,
  searchQuery,
  authUser,
  authToken,
  busyId,
  onOpenNewModal,
  onEditRequisition,
  onRequisitionAction,
  selectedRequisition,
  onSelectRequisition,
}: RequisitionsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | RequisitionStatus>('All');
  const [sortBy, setSortBy] = useState<'createdAt' | 'totalAmount' | 'neededBy'>('createdAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);

  const [decisionNote, setDecisionNote] = useState('');
  const [drawerValidation, setDrawerValidation] = useState<string | null>(null);
  const [confirmCancelReq, setConfirmCancelReq] = useState<Requisition | null>(null);

  const filtered = requisitions
    .filter((r) => {
      const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        r.prNumber.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.preferredVendorName.toLowerCase().includes(q) ||
        r.requesterName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    })
    .sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'totalAmount') {
        cmp = a.totalAmount - b.totalAmount;
      } else if (sortBy === 'neededBy') {
        cmp = a.neededBy.localeCompare(b.neededBy);
      } else {
        cmp = a.createdAt.localeCompare(b.createdAt);
      }
      return sortAsc ? cmp : -cmp;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function toggleSort(field: 'createdAt' | 'totalAmount' | 'neededBy') {
    if (sortBy === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortBy(field);
      setSortAsc(false);
    }
  }

  function handleExportCsv() {
    const rows: string[][] = [
      [
        'PR Number',
        'Title',
        'Department',
        'Cost Center',
        'Requester',
        'Vendor',
        'Priority',
        'Needed By',
        'Status',
        'Approval Level',
        'Total (INR)',
      ],
      ...filtered.map((r) => [
        r.prNumber,
        r.title,
        r.department,
        r.costCenter,
        r.requesterName,
        r.preferredVendorName,
        r.priority,
        r.neededBy,
        r.status,
        `${r.currentApprovalLevel}/${r.approvalSteps.length}`,
        String(r.totalAmount),
      ]),
    ];
    downloadCsv('meridian-requisitions.csv', rows);
  }

  async function handleDownloadAttachment(attachmentId: string, fileName: string) {
    try {
      const res = await fetch(`/api/attachments/${encodeURIComponent(attachmentId)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        throw new Error('Unable to download attachment.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setDrawerValidation(err instanceof Error ? err.message : 'Download failed.');
    }
  }

  const canConvertToPo = authUser.role === 'Admin' || authUser.role === 'Buyer';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
          {FILTERS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusFilter(tab);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            onClick={onOpenNewModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Requisition
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">
                  <button
                    type="button"
                    onClick={() => toggleSort('createdAt')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    PR Number
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Title & Justification</th>
                <th className="py-3 px-3">Requester · Dept</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('neededBy')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Needed By
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Status / Approval Tier</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('totalAmount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Total
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {paged.map((req) => {
                const { allowed: canApproveCurrent, currentStepLabel } = canUserApproveStep(
                  req,
                  authUser,
                  delegations,
                );
                const isOwnerOrAdmin =
                  authUser.role === 'Admin' ||
                  req.requesterEmail.toLowerCase() === authUser.email.toLowerCase();
                const canEdit =
                  isOwnerOrAdmin && (req.status === 'Draft' || req.status === 'Submitted');
                const canCancel =
                  isOwnerOrAdmin &&
                  ['Draft', 'Submitted', 'Pending Approval'].includes(req.status);

                return (
                  <tr
                    key={req.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {req.prNumber}
                    </td>
                    <td className="py-3 px-3 max-w-xs">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {req.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {req.items.length} line {req.items.length === 1 ? 'item' : 'items'} ·{' '}
                        {req.priority}
                        {req.attachments.length > 0 &&
                          ` · ${req.attachments.length} file${req.attachments.length > 1 ? 's' : ''}`}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="text-slate-900 dark:text-slate-100">{req.requesterName}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {req.department} · <span className="font-mono">{req.costCenter}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                      {req.preferredVendorName}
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
                      {req.linkedPoNumber && (
                        <div className="text-slate-400 dark:text-slate-500 font-mono mt-0.5">
                          {req.linkedPoNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(req.totalAmount)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setDecisionNote('');
                            setDrawerValidation(null);
                            onSelectRequisition(req);
                          }}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                          title="Inspect requisition & approval chain"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEditRequisition(req)}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                            title="Edit requisition"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(req.status === 'Draft' || req.status === 'Submitted') && (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => onRequisitionAction(req.id, 'submit')}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md transition-colors cursor-pointer"
                          >
                            Submit
                          </button>
                        )}
                        {canApproveCurrent && (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => onRequisitionAction(req.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-md transition-colors cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                        )}
                        {req.status === 'Approved' && canConvertToPo && (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => onRequisitionAction(req.id, 'convert_to_po')}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors cursor-pointer"
                          >
                            Issue PO
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelReq(req)}
                            className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors cursor-pointer"
                            title="Cancel requisition"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paged.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No requisitions match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} requisitions
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-mono">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inspection Slide-over */}
      {selectedRequisition && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedRequisition.prNumber} · {selectedRequisition.costCenter}
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedRequisition.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectRequisition(null)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Requester</span>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedRequisition.requesterName}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Status</span>
                  <div className={`mt-0.5 ${getStatusTextClass(selectedRequisition.status)}`}>
                    {selectedRequisition.status}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Department</span>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedRequisition.department}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Preferred Vendor</span>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedRequisition.preferredVendorName}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Business Justification
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  {selectedRequisition.justification}
                </p>
              </div>

              {/* Multi-Level Approval Workflow Timeline */}
              {selectedRequisition.approvalSteps.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Multi-Level Approval Chain
                  </h4>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                    {selectedRequisition.approvalSteps.map((step) => {
                      const isCurrent =
                        selectedRequisition.status === 'Pending Approval' &&
                        step.level === selectedRequisition.currentApprovalLevel;
                      return (
                        <div
                          key={step.level}
                          className={`p-3 flex items-start justify-between gap-3 ${
                            isCurrent ? 'bg-blue-50/60 dark:bg-blue-950/30' : ''
                          }`}
                        >
                          <div>
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              Level {step.level}: {step.label}{' '}
                              <span className="text-slate-500 dark:text-slate-400 font-normal">
                                ({step.requiredRole}
                                {step.delegatedToEmail
                                  ? ` · Delegate: ${step.delegatedToEmail}`
                                  : ''}
                                )
                              </span>
                            </div>
                            {step.decidedBy && (
                              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                                {step.decidedBy} · {step.decidedAt ? formatDateTime(step.decidedAt) : ''}
                                {step.comment ? ` — "${step.comment}"` : ''}
                              </div>
                            )}
                          </div>
                          <span className={getStatusTextClass(step.status)}>{step.status}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Line Items
                </h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3">SKU / Item</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Unit Price</th>
                        <th className="py-2 px-3 text-right">Extended</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {selectedRequisition.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {item.description}
                            </div>
                            <div className="text-slate-400 dark:text-slate-500 font-mono">
                              {item.sku} · {item.category}
                              {item.requiredDate ? ` · Due ${formatDate(item.requiredDate)}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {item.quantity} {item.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {formatCurrency(item.quantity * item.unitPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex justify-end text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  Total Estimate: {formatCurrency(selectedRequisition.totalAmount)}
                </div>
              </div>

              {/* Supporting Attachments */}
              {selectedRequisition.attachments.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Supporting Attachments
                  </h4>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                    {selectedRequisition.attachments.map((att) => (
                      <div key={att.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {att.fileName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att.id, att.fileName)}
                          className="text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Download
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedRequisition.approverNote && (
                <div className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Workflow Note:{' '}
                  </span>
                  {selectedRequisition.approverNote}
                </div>
              )}

              {drawerValidation && (
                <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {drawerValidation}
                </div>
              )}

              {canUserApproveStep(selectedRequisition, authUser, delegations).allowed && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Approval Comment / Rejection Reason (required when rejecting)
                  </label>
                  <input
                    type="text"
                    value={decisionNote}
                    onChange={(e) => {
                      setDecisionNote(e.target.value);
                      setDrawerValidation(null);
                    }}
                    placeholder="Add review note or rejection reason..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-end gap-2">
              {(authUser.role === 'Admin' ||
                selectedRequisition.requesterEmail.toLowerCase() === authUser.email.toLowerCase()) &&
                (selectedRequisition.status === 'Draft' ||
                  selectedRequisition.status === 'Submitted') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedRequisition;
                      onSelectRequisition(null);
                      onEditRequisition(target);
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Edit Requisition
                  </button>
                )}

              {(authUser.role === 'Admin' ||
                selectedRequisition.requesterEmail.toLowerCase() === authUser.email.toLowerCase()) &&
                ['Draft', 'Submitted', 'Pending Approval'].includes(selectedRequisition.status) && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelReq(selectedRequisition)}
                    className="px-4 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                  >
                    Cancel PR
                  </button>
                )}

              {canUserApproveStep(selectedRequisition, authUser, delegations).allowed && (
                <>
                  <button
                    type="button"
                    disabled={busyId === selectedRequisition.id}
                    onClick={() => {
                      if (!decisionNote.trim()) {
                        setDrawerValidation('Please enter a rejection reason before rejecting.');
                        return;
                      }
                      void onRequisitionAction(selectedRequisition.id, 'reject', decisionNote);
                    }}
                    className="px-4 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busyId === selectedRequisition.id}
                    onClick={() =>
                      onRequisitionAction(selectedRequisition.id, 'approve', decisionNote)
                    }
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                  >
                    Approve Level {selectedRequisition.currentApprovalLevel}
                  </button>
                </>
              )}

              {selectedRequisition.status === 'Approved' && canConvertToPo && (
                <button
                  type="button"
                  disabled={busyId === selectedRequisition.id}
                  onClick={() => onRequisitionAction(selectedRequisition.id, 'convert_to_po')}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  Convert to Purchase Order
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectRequisition(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM CANCEL REQUISITION */}
      {confirmCancelReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cancel {confirmCancelReq.prNumber}?
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              This will mark "{confirmCancelReq.title}" as Cancelled and close any pending approval
              steps.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancelReq(null)}
                className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Keep PR
              </button>
              <button
                type="button"
                disabled={busyId === confirmCancelReq.id}
                onClick={() => {
                  const target = confirmCancelReq;
                  setConfirmCancelReq(null);
                  void onRequisitionAction(target.id, 'cancel');
                }}
                className="px-4 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
