export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCompactCurrency(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(isoOrDate: string): string {
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return isoOrDate;
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffHours = Math.floor((Date.now() - ts) / 3600000);
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function getStatusTextClass(status: string): string {
  switch (status) {
    case 'Approved':
    case 'Converted to PO':
    case 'Invoiced':
    case '3-Way Matched':
    case 'Preferred':
    case 'Active':
    case 'Completed':
    case 'Paid':
    case 'Passed':
    case 'Awarded':
    case 'In Stock':
      return 'text-emerald-700 dark:text-emerald-400 font-medium';
    case 'Submitted':
    case 'Pending Approval':
    case 'Pending':
    case 'Partially Received':
    case 'Partially Delivered':
    case 'Partial Match':
    case 'Partial':
    case 'Partially Paid':
    case 'Under Review':
    case 'Urgent':
    case 'Expiring Soon':
    case 'Low Stock':
    case 'Unpaid':
    case 'Evaluated':
      return 'text-amber-700 dark:text-amber-400 font-medium';
    case 'Rejected':
    case 'Cancelled':
    case 'Discrepancy':
    case 'Critical':
    case 'Expired':
    case 'Terminated':
    case 'Inactive':
    case 'Suspended':
    case 'Blacklisted':
    case 'Failed':
      return 'text-red-700 dark:text-red-400 font-medium';
    case 'Issued':
    case 'Sent to Vendor':
    case 'Acknowledged':
    case 'Received':
    case 'ApprovedVendor':
    case 'Open':
      return 'text-blue-700 dark:text-blue-400 font-medium';
    default:
      return 'text-slate-600 dark:text-slate-400 font-medium';
  }
}

export function downloadCsv(filename: string, rows: string[][]): void {
  const escapeCell = (cell: string) => {
    const safe = cell.replace(/"/g, '""');
    return /[",\n]/.test(safe) ? `"${safe}"` : safe;
  };
  const csvContent = rows.map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
