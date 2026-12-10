export type UserRole =
  | 'Admin'
  | 'Buyer'
  | 'Approver'
  | 'Finance'
  | 'Inventory'
  | 'Requester';

export type ThemeMode = 'light' | 'dark';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  department: string;
  role: UserRole;
  active: boolean;
  permissions: string[];
  createdAt: string;
  lastLoginAt?: string;
}

export interface UserSessionInfo {
  jti: string;
  userId: string;
  email: string;
  role: UserRole;
  createdAt: string;
  expiresAt: string;
  userAgent: string;
  revoked: boolean;
}

export type RequisitionStatus =
  | 'Draft'
  | 'Submitted'
  | 'Pending Approval'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled'
  | 'Converted to PO';

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Issued'
  | 'Sent to Vendor'
  | 'Acknowledged'
  | 'Partially Received'
  | 'Partially Delivered'
  | 'Received'
  | 'Completed'
  | 'Invoiced'
  | 'Cancelled';

export type MatchStatus = 'Pending Receipt' | 'Partial Match' | '3-Way Matched' | 'Discrepancy';

export type PriorityLevel = 'Standard' | 'Urgent' | 'Critical';

export type ContractStatus = 'Active' | 'Expiring Soon' | 'Expired' | 'Terminated';

export type VendorStatus =
  | 'Preferred'
  | 'Approved'
  | 'Active'
  | 'Pending'
  | 'Under Review'
  | 'Suspended'
  | 'Blacklisted';

export interface LineItem {
  id: string;
  sku: string;
  description: string;
  category: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  requiredDate?: string;
  receivedQuantity?: number;
}

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface ApprovalStep {
  level: number;
  label: string;
  requiredRole: UserRole;
  assignedToEmail?: string;
  delegatedToEmail?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Skipped';
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
}

export interface ApprovalRule {
  id: string;
  name: string;
  minAmount: number;
  maxAmount: number | null;
  requiredRoles: UserRole[];
}

export interface ApprovalDelegation {
  id: string;
  fromUserId: string;
  fromUserName: string;
  fromRole: UserRole;
  toUserId: string;
  toUserName: string;
  toUserEmail: string;
  validUntil: string;
  active: boolean;
}

export interface Requisition {
  id: string;
  prNumber: string;
  title: string;
  department: string;
  costCenter: string;
  requesterId?: string;
  requesterName: string;
  requesterEmail: string;
  preferredVendorId: string;
  preferredVendorName: string;
  priority: PriorityLevel;
  status: RequisitionStatus;
  neededBy: string;
  createdAt: string;
  updatedAt: string;
  justification: string;
  items: LineItem[];
  attachments: AttachmentMeta[];
  approvalSteps: ApprovalStep[];
  currentApprovalLevel: number;
  totalAmount: number;
  approverNote?: string;
  linkedPoId?: string;
  linkedPoNumber?: string;
}

export interface PoDispatchEntry {
  id: string;
  sentTo: string;
  sentAt: string;
  sentBy: string;
  subject: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  requisitionId?: string;
  requisitionNumber?: string;
  vendorId: string;
  vendorName: string;
  department: string;
  costCenter: string;
  paymentTerms: string;
  deliveryTerms?: string;
  currency: 'INR';
  status: PurchaseOrderStatus;
  matchStatus: MatchStatus;
  issuedDate: string;
  expectedDelivery: string;
  shippingAddress: string;
  items: LineItem[];
  subtotal: number;
  discountAmount?: number;
  taxAmount: number;
  totalAmount: number;
  invoicedAmount: number;
  invoiceReference?: string;
  notes?: string;
  sentToVendorAt?: string;
  sentToVendorEmail?: string;
  acknowledgedAt?: string;
  completedAt?: string;
  dispatchLog?: PoDispatchEntry[];
}

export interface Vendor {
  id: string;
  code: string;
  name: string;
  category: string;
  specialization?: string;
  contactName: string;
  contactEmail: string;
  phone?: string;
  gstin?: string;
  pan?: string;
  address?: string;
  paymentTerms: string;
  leadTimeDays: number;
  onTimeRate: number;
  qualityScore: number;
  activeContracts: number;
  ytdSpend: number;
  status: VendorStatus;
  country: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  bankMasked?: boolean;
  documents?: AttachmentMeta[];
}

export interface VendorQuoteBid {
  id: string;
  vendorId?: string;
  vendorName: string;
  unitPrice: number;
  quantity: number;
  discountAmount: number;
  gstRate: number;
  shippingCost: number;
  totalPrice: number;
  deliveryDays: number;
  warranty: string;
  qualityScore: number;
  paymentTerms: string;
  evaluatedScore: number;
  notes: string;
  attachment?: AttachmentMeta;
}

export interface QuotationComparison {
  id: string;
  rfqNumber: string;
  title: string;
  requisitionId?: string;
  requisitionNumber?: string;
  createdAt: string;
  createdBy: string;
  status: 'Open' | 'Evaluated' | 'Awarded';
  quotes: VendorQuoteBid[];
  selectedVendorName?: string;
  selectionReason?: string;
  awardedAt?: string;
  awardedBy?: string;
}

export interface VendorContract {
  id: string;
  contractNumber: string;
  title: string;
  vendorId: string;
  vendorName: string;
  category: string;
  annualValue: number;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  slaUptimeOrDelivery: string;
  deliveryConditions?: string;
  paymentTerms: string;
  status: ContractStatus;
  documents?: AttachmentMeta[];
}

export interface DepartmentBudget {
  id: string;
  department: string;
  costCenter: string;
  owner: string;
  allocatedAnnual: number;
  monthlyBudget?: number;
  committedSpend: number;
  invoicedSpend: number;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stockQuantity: number;
  reorderLevel: number;
  unitPrice: number;
  warehouseLocation: string;
  lastUpdatedAt: string;
}

export interface GoodsReceiptItem {
  lineItemId: string;
  sku: string;
  description: string;
  orderedQuantity: number;
  receivedQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;
}

export interface GoodsReceipt {
  id: string;
  grnNumber: string;
  poId: string;
  poNumber: string;
  vendorId: string;
  vendorName: string;
  receivedDate: string;
  receivedBy: string;
  inspectionStatus: 'Passed' | 'Partial' | 'Failed';
  notes: string;
  items: GoodsReceiptItem[];
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: 'NEFT' | 'RTGS' | 'IMPS' | 'Cheque' | 'UPI Corporate';
  reference: string;
  recordedBy: string;
  notes?: string;
}

export interface VendorInvoice {
  id: string;
  invoiceNumber: string;
  poId: string;
  poNumber: string;
  grnNumber?: string;
  vendorId: string;
  vendorName: string;
  department: string;
  invoiceDate: string;
  dueDate: string;
  subtotalAmount: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  matchStatus: MatchStatus;
  discrepancyNote?: string;
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
  attachment?: AttachmentMeta;
  payments: PaymentRecord[];
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  category: 'requisition' | 'po' | 'vendor' | 'invoice' | 'contract' | 'auth' | 'approval' | 'inventory';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  entityType:
    | 'User'
    | 'Requisition'
    | 'ApprovalRule'
    | 'PurchaseOrder'
    | 'Vendor'
    | 'Quotation'
    | 'Contract'
    | 'Budget'
    | 'Inventory'
    | 'GoodsReceipt'
    | 'Invoice'
    | 'Payment'
    | 'Session';
  entityId: string;
  action: string;
  previousValue?: string;
  newValue?: string;
}

export interface AppNotification {
  id: string;
  timestamp: string;
  title: string;
  message: string;
  category: 'requisition' | 'approval' | 'po' | 'budget' | 'contract' | 'inventory' | 'invoice' | 'system';
  targetRoles: UserRole[];
  targetEmail?: string;
  readByUserIds: string[];
  relatedCode?: string;
}

export interface ProcurementSnapshot {
  version: number;
  currency: 'INR';
  requisitions: Requisition[];
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
  quotations: QuotationComparison[];
  contracts: VendorContract[];
  budgets: DepartmentBudget[];
  inventory: InventoryItem[];
  goodsReceipts: GoodsReceipt[];
  invoices: VendorInvoice[];
  approvalRules: ApprovalRule[];
  delegations: ApprovalDelegation[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  activities: ActivityEvent[];
}

export interface AiRequisitionDraft {
  title: string;
  department: string;
  priority: PriorityLevel;
  suggestedVendorName: string;
  justification: string;
  items: Array<{
    sku: string;
    description: string;
    category: string;
    quantity: number;
    unit: string;
    unitPrice: number;
  }>;
}

export interface AiQuoteEvaluation {
  recommendedVendor: string;
  estimatedSavings: string;
  summary: string;
  vendorScores: Array<{
    vendorName: string;
    totalLandedCost: number;
    leadTimeDays: number;
    riskLevel: 'Low' | 'Medium' | 'High';
    strengths: string;
    watchouts: string;
  }>;
  negotiationPoints: string[];
}

export interface AiSpendInsights {
  executiveSummary: string;
  recommendations: Array<{
    title: string;
    impact: string;
    category: 'Savings' | 'Risk' | 'Compliance';
    detail: string;
  }>;
}

export interface AiForecastResult {
  summary: string;
  projectedNextQuarterSpend: number;
  demandForecasts: Array<{
    category: string;
    sku: string;
    recommendedOrderQty: number;
    reason: string;
    urgency: 'Low' | 'Medium' | 'High';
  }>;
  priceAnomalies: Array<{
    reference: string;
    vendorName: string;
    varianceNote: string;
    severity: 'Low' | 'Medium' | 'High';
  }>;
  vendorRecommendations: Array<{
    category: string;
    recommendedVendor: string;
    rationale: string;
  }>;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}
