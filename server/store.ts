import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityEvent,
  AppNotification,
  ApprovalRule,
  ApprovalStep,
  AuditLogEntry,
  DepartmentBudget,
  GoodsReceipt,
  InventoryItem,
  LineItem,
  ProcurementSnapshot,
  PurchaseOrder,
  QuotationComparison,
  Requisition,
  UserRole,
  Vendor,
  VendorContract,
  VendorInvoice,
  VendorQuoteBid,
} from '../src/types/procurement.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'procurement.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const CURRENT_SCHEMA_VERSION = 4;

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function scoreQuoteBids(quotes: Omit<VendorQuoteBid, 'totalPrice' | 'evaluatedScore'>[]): VendorQuoteBid[] {
  const withTotals = quotes.map((q) => {
    const qty = Math.max(1, Number(q.quantity) || 1);
    const unitPrice = Math.max(0, Number(q.unitPrice) || 0);
    const discountAmount = Math.max(0, Number(q.discountAmount) || 0);
    const gstRate = Math.max(0, Number(q.gstRate) || 0);
    const shippingCost = Math.max(0, Number(q.shippingCost) || 0);
    const taxable = Math.max(0, unitPrice * qty - discountAmount);
    const totalPrice = roundCurrency(taxable * (1 + gstRate / 100) + shippingCost);
    return {
      ...q,
      quantity: qty,
      unitPrice: roundCurrency(unitPrice),
      discountAmount: roundCurrency(discountAmount),
      gstRate,
      shippingCost: roundCurrency(shippingCost),
      totalPrice,
      evaluatedScore: 0,
    };
  });

  const minPrice = Math.min(...withTotals.map((q) => Math.max(1, q.totalPrice)));
  const minDelivery = Math.min(...withTotals.map((q) => Math.max(1, q.deliveryDays || 1)));

  return withTotals.map((q) => {
    const priceScore = (minPrice / Math.max(1, q.totalPrice)) * 50; // 50% weight
    const deliveryScore = (minDelivery / Math.max(1, q.deliveryDays || 1)) * 25; // 25% weight
    const qualityPart = (Math.min(100, Math.max(0, q.qualityScore || 85)) / 100) * 25; // 25% weight
    return {
      ...q,
      evaluatedScore: Math.round((priceScore + deliveryScore + qualityPart) * 10) / 10,
    };
  });
}

export function buildApprovalStepsForAmount(
  amount: number,
  rules: ApprovalRule[],
  delegations: ProcurementSnapshot['delegations'] = [],
): ApprovalStep[] {
  const sorted = [...rules].sort((a, b) => a.minAmount - b.minAmount);
  const matched =
    sorted.find((r) => amount >= r.minAmount && (r.maxAmount === null || amount <= r.maxAmount)) ??
    sorted[sorted.length - 1];

  const roles: UserRole[] = matched?.requiredRoles?.length
    ? matched.requiredRoles
    : amount < 10000
      ? ['Approver']
      : amount <= 100000
        ? ['Approver', 'Buyer']
        : ['Approver', 'Buyer', 'Finance'];

  const roleLabels: Record<UserRole, string> = {
    Admin: 'Admin Sign-Off',
    Approver: 'Department Manager Approval',
    Buyer: 'Procurement Manager Review',
    Finance: 'Finance Controller Sign-Off',
    Inventory: 'Inventory Verification',
    Requester: 'Requester Confirmation',
  };

  const now = Date.now();
  return roles.map((role, idx) => {
    const activeDelegation = delegations.find(
      (d) =>
        d.active &&
        d.fromRole === role &&
        new Date(d.validUntil).getTime() >= now,
    );
    return {
      level: idx + 1,
      label: roleLabels[role] ?? `${role} Approval`,
      requiredRole: role,
      delegatedToEmail: activeDelegation?.toUserEmail,
      status: 'Pending',
    };
  });
}

function createSeedQuotations(): QuotationComparison[] {
  const scored = scoreQuoteBids([
    {
      id: 'qbid-1',
      vendorId: 'vnd-101',
      vendorName: 'Kestrel Precision Hardware',
      unitPrice: 122000,
      quantity: 15,
      discountAmount: 45000,
      gstRate: 18,
      shippingCost: 28000,
      deliveryDays: 5,
      warranty: '24 Months Onsite + Calibration',
      qualityScore: 98,
      paymentTerms: 'Net 30',
      notes: 'Ready stock in Chakan Pune warehouse; includes ISO-17025 certificate.',
    },
    {
      id: 'qbid-2',
      vendorId: 'vnd-104',
      vendorName: 'Vektor Lab Instruments',
      unitPrice: 114000,
      quantity: 15,
      discountAmount: 0,
      gstRate: 18,
      shippingCost: 96000,
      deliveryDays: 14,
      warranty: '18 Months Manufacturer',
      qualityScore: 95,
      paymentTerms: 'Net 60',
      notes: 'Air freight from Munich; customs duty included in shipping.',
    },
    {
      id: 'qbid-3',
      vendorName: 'Apex Metrology Direct',
      unitPrice: 111000,
      quantity: 15,
      discountAmount: 15000,
      gstRate: 18,
      shippingCost: 54000,
      deliveryDays: 11,
      warranty: '12 Months Standard',
      qualityScore: 86,
      paymentTerms: 'Net 15',
      notes: 'New vendor; 50% advance required on first order.',
    },
  ]);

  return [
    {
      id: 'rfq-401',
      rfqNumber: 'RFQ-2026-0119',
      title: 'CNC Spindle Tri-Axial Vibration Sensors & ISO Calibration Kit',
      requisitionId: 'pr-1001',
      requisitionNumber: 'PR-2026-0841',
      createdAt: '2026-12-01T11:30:00Z',
      createdBy: 'Procurement Desk',
      status: 'Evaluated',
      quotes: scored,
    },
  ];
}

function createSeedInventory(): InventoryItem[] {
  return [
    {
      id: 'inv-101',
      sku: 'KPH-904-S',
      name: 'Tri-axial Piezo Vibration Sensor Module',
      category: 'Industrial & MRO',
      unit: 'Unit',
      stockQuantity: 4,
      reorderLevel: 8,
      unitPrice: 108000,
      warehouseLocation: 'Pune Plant Bay A-04',
      lastUpdatedAt: '2026-12-01T09:00:00Z',
    },
    {
      id: 'inv-102',
      sku: 'AFP-ESD-1812',
      name: 'Conductive Corrugated Mailer 18x12x8 in (Pack of 50)',
      category: 'Logistics & Freight',
      unit: 'Pack',
      stockQuantity: 37,
      reorderLevel: 15,
      unitPrice: 18000,
      warehouseLocation: 'Chakan Logistics Dock 4',
      lastUpdatedAt: '2026-11-28T14:20:00Z',
    },
    {
      id: 'inv-103',
      sku: 'KPH-TORQ-50',
      name: 'Digital Torque Wrench 5-100 Nm',
      category: 'Industrial & MRO',
      unit: 'Unit',
      stockQuantity: 14,
      reorderLevel: 6,
      unitPrice: 54000,
      warehouseLocation: 'Pune Tool Crib B-12',
      lastUpdatedAt: '2026-11-25T16:10:00Z',
    },
    {
      id: 'inv-104',
      sku: 'KPH-FAST-316',
      name: 'A4-80 Stainless Socket Cap Kit (500 pc)',
      category: 'Industrial & MRO',
      unit: 'Box',
      stockQuantity: 28,
      reorderLevel: 10,
      unitPrice: 12200,
      warehouseLocation: 'Pune Tool Crib B-03',
      lastUpdatedAt: '2026-11-25T16:10:00Z',
    },
    {
      id: 'inv-105',
      sku: 'NSC-KVM-16',
      name: 'IP-KVM Enterprise Rack Console 16-Port',
      category: 'IT & Infrastructure',
      unit: 'Unit',
      stockQuantity: 1,
      reorderLevel: 2,
      unitPrice: 182000,
      warehouseLocation: 'Bengaluru DC Cage 2',
      lastUpdatedAt: '2026-11-30T10:00:00Z',
    },
  ];
}

function createSeedGoodsReceipts(): GoodsReceipt[] {
  return [
    {
      id: 'grn-501',
      grnNumber: 'GRN-2026-0415',
      poId: 'po-2002',
      poNumber: 'PO-2026-0415',
      vendorId: 'vnd-101',
      vendorName: 'Kestrel Precision Hardware',
      receivedDate: '2026-11-25',
      receivedBy: 'Ramesh Patil (Inventory)',
      inspectionStatus: 'Passed',
      notes: 'All calibration certificates verified at Receiving Bay B.',
      items: [
        {
          lineItemId: 'po-li-2',
          sku: 'KPH-TORQ-50',
          description: 'Digital Torque Wrench 5-100 Nm',
          orderedQuantity: 10,
          receivedQuantity: 10,
          acceptedQuantity: 10,
          rejectedQuantity: 0,
        },
        {
          lineItemId: 'po-li-3',
          sku: 'KPH-FAST-316',
          description: 'A4-80 Stainless Socket Cap Kit (500 pc)',
          orderedQuantity: 20,
          receivedQuantity: 20,
          acceptedQuantity: 20,
          rejectedQuantity: 0,
        },
      ],
    },
    {
      id: 'grn-502',
      grnNumber: 'GRN-2026-0418',
      poId: 'po-2001',
      poNumber: 'PO-2026-0418',
      vendorId: 'vnd-103',
      vendorName: 'Alder & Finch Packaging',
      receivedDate: '2026-11-29',
      receivedBy: 'Ramesh Patil (Inventory)',
      inspectionStatus: 'Partial',
      notes: 'Pallet 1 (25 packs) received undamaged; 15 packs pending.',
      items: [
        {
          lineItemId: 'po-li-1',
          sku: 'AFP-ESD-1812',
          description: 'Conductive Corrugated Mailer 18x12x8 in (Pack of 50)',
          orderedQuantity: 40,
          receivedQuantity: 25,
          acceptedQuantity: 25,
          rejectedQuantity: 0,
        },
      ],
    },
  ];
}

function createSeedInvoices(): VendorInvoice[] {
  return [
    {
      id: 'inv-doc-1',
      invoiceNumber: 'INV-KPH-19042',
      poId: 'po-2002',
      poNumber: 'PO-2026-0415',
      grnNumber: 'GRN-2026-0415',
      vendorId: 'vnd-101',
      vendorName: 'Kestrel Precision Hardware',
      department: 'Manufacturing Ops',
      invoiceDate: '2026-11-26',
      dueDate: '2026-12-26',
      subtotalAmount: 784000,
      gstAmount: 141120,
      totalAmount: 925120,
      paidAmount: 925120,
      matchStatus: '3-Way Matched',
      paymentStatus: 'Paid',
      payments: [
        {
          id: 'pay-901',
          date: '2026-11-30',
          amount: 925120,
          method: 'NEFT',
          reference: 'UTR-HDFC2611309921',
          recordedBy: 'Finance Controller',
          notes: 'Settled against 3-way matched GRN-2026-0415',
        },
      ],
    },
    {
      id: 'inv-doc-2',
      invoiceNumber: 'INV-AF-8831',
      poId: 'po-2001',
      poNumber: 'PO-2026-0418',
      grnNumber: 'GRN-2026-0418',
      vendorId: 'vnd-103',
      vendorName: 'Alder & Finch Packaging',
      department: 'Facilities & Logistics',
      invoiceDate: '2026-11-30',
      dueDate: '2026-12-30',
      subtotalAmount: 450000,
      gstAmount: 81000,
      totalAmount: 531000,
      paidAmount: 250000,
      matchStatus: 'Partial Match',
      discrepancyNote: 'Partial delivery (25/40 packs). Balance payable upon Pallet 2 GRN.',
      paymentStatus: 'Partially Paid',
      payments: [
        {
          id: 'pay-902',
          date: '2026-12-01',
          amount: 250000,
          method: 'RTGS',
          reference: 'UTR-ICIC2612014412',
          recordedBy: 'Finance Controller',
          notes: 'Partial tranche for Pallet 1',
        },
      ],
    },
    {
      id: 'inv-doc-3',
      invoiceNumber: 'INV-HAL-4410',
      poId: 'po-2004',
      poNumber: 'PO-2026-0412',
      vendorId: 'vnd-105',
      vendorName: 'Halcyon Workplace Supply',
      department: 'Facilities & Logistics',
      invoiceDate: '2026-11-21',
      dueDate: '2026-12-06',
      subtotalAmount: 614203.39,
      gstAmount: 110556.61,
      totalAmount: 724760,
      paidAmount: 0,
      matchStatus: 'Discrepancy',
      discrepancyNote: 'Includes ₹38,000 unapproved white-glove freight surcharge above PO total.',
      paymentStatus: 'Unpaid',
      payments: [],
    },
  ];
}

function createInitialData(): ProcurementSnapshot {
  const approvalRules: ApprovalRule[] = [
    {
      id: 'rule-tier-1',
      name: 'Standard Small Purchase (< ₹10,000)',
      minAmount: 0,
      maxAmount: 9999.99,
      requiredRoles: ['Approver'],
    },
    {
      id: 'rule-tier-2',
      name: 'Mid-Tier Departmental Purchase (₹10,000 – ₹1,00,000)',
      minAmount: 10000,
      maxAmount: 100000,
      requiredRoles: ['Approver', 'Buyer'],
    },
    {
      id: 'rule-tier-3',
      name: 'Capital & High-Value Spend (> ₹1,00,000)',
      minAmount: 100000.01,
      maxAmount: null,
      requiredRoles: ['Approver', 'Buyer', 'Finance'],
    },
  ];

  const vendors: Vendor[] = [
    {
      id: 'vnd-101',
      code: 'VND-1042',
      name: 'Kestrel Precision Hardware',
      category: 'Industrial & MRO',
      specialization: 'CNC Spindles, Calibration Sensors & Torque Tooling',
      contactName: 'Rohan Kulkarni',
      contactEmail: 'orders@kestrelprecision.in',
      phone: '+91 20 6712 4400',
      gstin: '27AAACK4829L1Z8',
      pan: 'AAACK4829L',
      address: 'Plot E-14 MIDC Bhosari, Pune, Maharashtra 411026',
      paymentTerms: 'Net 30',
      leadTimeDays: 5,
      onTimeRate: 97.4,
      qualityScore: 98.2,
      activeContracts: 2,
      ytdSpend: 15480000,
      status: 'Preferred',
      country: 'India (Pune)',
      bankName: 'HDFC Bank Ltd',
      accountNumber: '50200048291042',
      ifscCode: 'HDFC0000104',
      documents: [],
    },
    {
      id: 'vnd-102',
      code: 'VND-1089',
      name: 'Northstar Cloud Systems',
      category: 'IT & Infrastructure',
      specialization: 'Zero-Trust Firewalls, Rack KVMs & Core Switching',
      contactName: 'Priya Nair',
      contactEmail: 'enterprise@northstarcloud.in',
      phone: '+91 80 4190 8820',
      gstin: '29AABCN9104M1Z2',
      pan: 'AABCN9104M',
      address: 'Prestige Tech Park Block 3, Bellandur, Bengaluru 560103',
      paymentTerms: 'Net 45',
      leadTimeDays: 2,
      onTimeRate: 99.1,
      qualityScore: 96.8,
      activeContracts: 2,
      ytdSpend: 20730000,
      status: 'Preferred',
      country: 'India (Bengaluru)',
      bankName: 'ICICI Bank Ltd',
      accountNumber: '004205009812',
      ifscCode: 'ICIC0000042',
      documents: [],
    },
    {
      id: 'vnd-103',
      code: 'VND-1124',
      name: 'Alder & Finch Packaging',
      category: 'Logistics & Freight',
      specialization: 'ESD-Safe Corrugated Packaging & Anti-Static Inserts',
      contactName: 'Ananya Deshmukh',
      contactEmail: 'supply@alderfinch.in',
      phone: '+91 22 4912 3110',
      gstin: '27AADCA7712P1Z4',
      pan: 'AADCA7712P',
      address: 'Unit 8TTC Industrial Area, Mahape, Navi Mumbai 400710',
      paymentTerms: 'Net 30',
      leadTimeDays: 7,
      onTimeRate: 91.5,
      qualityScore: 93.0,
      activeContracts: 1,
      ytdSpend: 6420000,
      status: 'Active',
      country: 'India (Mumbai)',
      bankName: 'Axis Bank Ltd',
      accountNumber: '918020045129011',
      ifscCode: 'UTIB0000112',
      documents: [],
    },
    {
      id: 'vnd-104',
      code: 'VND-1156',
      name: 'Vektor Lab Instruments',
      category: 'R&D Equipment',
      specialization: 'Mixed-Signal Oscilloscopes & Thermal Metrology',
      contactName: 'Henrik Lindqvist',
      contactEmail: 'sales@vektorlab.de',
      phone: '+49 89 2109 8840',
      gstin: '9918DEU00491K1Z1',
      pan: 'AAACV9910E',
      address: 'Landsberger Str. 184, 80687 Munich, Germany',
      paymentTerms: 'Net 60',
      leadTimeDays: 14,
      onTimeRate: 88.2,
      qualityScore: 97.5,
      activeContracts: 1,
      ytdSpend: 11160000,
      status: 'Approved',
      country: 'Germany',
      bankName: 'Deutsche Bank Corporate',
      accountNumber: 'DE89370400440532013000',
      ifscCode: 'DEUTDEFFXXX',
      documents: [],
    },
    {
      id: 'vnd-105',
      code: 'VND-1190',
      name: 'Halcyon Workplace Supply',
      category: 'Facilities & Office',
      specialization: 'Ergonomic Lab Workstations & Cleanroom Furniture',
      contactName: 'Vikram Mehta',
      contactEmail: 'b2b@halcyonsupply.in',
      phone: '+91 124 4109 770',
      gstin: '06AABCH3321K1Z9',
      pan: 'AABCH3321K',
      address: 'Sector 18 Udyog Vihar Phase IV, Gurugram 122015',
      paymentTerms: 'Net 15',
      leadTimeDays: 4,
      onTimeRate: 94.8,
      qualityScore: 91.4,
      activeContracts: 1,
      ytdSpend: 3460000,
      status: 'Under Review',
      country: 'India (Gurugram)',
      bankName: 'Kotak Mahindra Bank',
      accountNumber: '381209441200',
      ifscCode: 'KKBK0000261',
      documents: [],
    },
  ];

  const contracts: VendorContract[] = [
    {
      id: 'cnt-301',
      contractNumber: 'MSA-2026-014',
      title: 'Annual CNC Spindles, Sensors & MRO Rate Card',
      vendorId: 'vnd-101',
      vendorName: 'Kestrel Precision Hardware',
      category: 'Industrial & MRO',
      annualValue: 18500000,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      autoRenew: true,
      slaUptimeOrDelivery: '97% on-time dispatch within 5 business days',
      deliveryConditions: 'FOR Chakan Plant Gate; free onsite calibration for defective units',
      paymentTerms: 'Net 30',
      status: 'Expiring Soon',
      documents: [],
    },
    {
      id: 'cnt-302',
      contractNumber: 'MSA-2026-021',
      title: 'Enterprise Network Security & Rack Hardware SLA',
      vendorId: 'vnd-102',
      vendorName: 'Northstar Cloud Systems',
      category: 'IT & Infrastructure',
      annualValue: 24000000,
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      autoRenew: true,
      slaUptimeOrDelivery: '4-hour critical hardware replacement SLA',
      deliveryConditions: 'Insured air courier to Bengaluru & Pune NOCs within 48h',
      paymentTerms: 'Net 45',
      status: 'Active',
      documents: [],
    },
    {
      id: 'cnt-303',
      contractNumber: 'MSA-2026-008',
      title: 'ESD-Safe Corrugated Packaging Supply Agreement',
      vendorId: 'vnd-103',
      vendorName: 'Alder & Finch Packaging',
      category: 'Logistics & Freight',
      annualValue: 7500000,
      startDate: '2026-02-15',
      endDate: '2027-02-14',
      autoRenew: false,
      slaUptimeOrDelivery: 'Zero moisture-damage warranty & 7-day fulfillment',
      deliveryConditions: 'Palletized shrink-wrapped delivery to Dock 4',
      paymentTerms: 'Net 30',
      status: 'Active',
      documents: [],
    },
  ];

  const budgets: DepartmentBudget[] = [
    {
      id: 'bud-eng',
      department: 'Engineering & R&D',
      costCenter: 'CC-4100',
      owner: 'Siddharth Rao',
      allocatedAnnual: 54000000,
      monthlyBudget: 4500000,
      committedSpend: 18020000,
      invoicedSpend: 13640000,
    },
    {
      id: 'bud-ops',
      department: 'Manufacturing Ops',
      costCenter: 'CC-2200',
      owner: 'Meera Iyer',
      allocatedAnnual: 43500000,
      monthlyBudget: 3625000,
      committedSpend: 16530000,
      invoicedSpend: 12450000,
    },
    {
      id: 'bud-it',
      department: 'IT & Security',
      costCenter: 'CC-3100',
      owner: 'Arjun Verma',
      allocatedAnnual: 34500000,
      monthlyBudget: 2875000,
      committedSpend: 13780000,
      invoicedSpend: 11720000,
    },
    {
      id: 'bud-fac',
      department: 'Facilities & Logistics',
      costCenter: 'CC-1400',
      owner: 'Kavita Nair',
      allocatedAnnual: 23500000,
      monthlyBudget: 1958333,
      committedSpend: 7510000,
      invoicedSpend: 5970000,
    },
  ];

  const requisitions: Requisition[] = [
    {
      id: 'pr-1001',
      prNumber: 'PR-2026-0841',
      title: 'CNC Spindle Calibration & Sensor Kit',
      department: 'Manufacturing Ops',
      costCenter: 'CC-2200',
      requesterName: 'Meera Iyer',
      requesterEmail: 'm.iyer@meridian.in',
      preferredVendorId: 'vnd-101',
      preferredVendorName: 'Kestrel Precision Hardware',
      priority: 'Critical',
      status: 'Pending Approval',
      neededBy: '2026-12-14',
      createdAt: '2026-12-01T09:15:00Z',
      updatedAt: '2026-12-01T09:15:00Z',
      justification:
        'Line 3 assembly spindle vibration exceeded tolerance during Q4 QA audit; replacement sensors prevent unplanned downtime.',
      items: [
        {
          id: 'li-1',
          sku: 'KPH-904-S',
          description: 'Tri-axial Piezo Vibration Sensor Module',
          category: 'Industrial & MRO',
          quantity: 12,
          unit: 'Unit',
          unitPrice: 108000,
          requiredDate: '2026-12-14',
        },
        {
          id: 'li-2',
          sku: 'KPH-CAL-02',
          description: 'ISO-17025 Laser Calibration Kit',
          category: 'Industrial & MRO',
          quantity: 2,
          unit: 'Kit',
          unitPrice: 290000,
          requiredDate: '2026-12-14',
        },
      ],
      attachments: [],
      approvalSteps: [
        {
          level: 1,
          label: 'Department Manager Approval',
          requiredRole: 'Approver',
          status: 'Pending',
        },
        {
          level: 2,
          label: 'Procurement Manager Review',
          requiredRole: 'Buyer',
          status: 'Pending',
        },
        {
          level: 3,
          label: 'Finance Controller Sign-Off',
          requiredRole: 'Finance',
          status: 'Pending',
        },
      ],
      currentApprovalLevel: 1,
      totalAmount: 1876000,
    },
    {
      id: 'pr-1002',
      prNumber: 'PR-2026-0842',
      title: 'Q1 Zero-Trust Edge Firewall Appliances',
      department: 'IT & Security',
      costCenter: 'CC-3100',
      requesterName: 'Arjun Verma',
      requesterEmail: 'a.verma@meridian.in',
      preferredVendorId: 'vnd-102',
      preferredVendorName: 'Northstar Cloud Systems',
      priority: 'Urgent',
      status: 'Approved',
      neededBy: '2026-12-18',
      createdAt: '2026-11-29T14:40:00Z',
      updatedAt: '2026-12-02T10:05:00Z',
      justification:
        'Replacing end-of-support perimeter appliances across Pune and Bengaluru campuses before compliance renewal.',
      items: [
        {
          id: 'li-3',
          sku: 'NSC-FW-400G',
          description: 'Dual-PSU 10G Rackmount Security Gateway',
          category: 'IT & Infrastructure',
          quantity: 4,
          unit: 'Appliance',
          unitPrice: 410000,
          requiredDate: '2026-12-18',
        },
        {
          id: 'li-4',
          sku: 'NSC-SUP-36M',
          description: '36-Month Enterprise Threat Feed & Hardware Warranty',
          category: 'IT & Infrastructure',
          quantity: 4,
          unit: 'License',
          unitPrice: 118000,
          requiredDate: '2026-12-18',
        },
      ],
      attachments: [],
      approvalSteps: [
        {
          level: 1,
          label: 'Department Manager Approval',
          requiredRole: 'Approver',
          status: 'Approved',
          decidedBy: 'Department Manager',
          decidedAt: '2026-12-01T11:20:00Z',
          comment: 'Required for SOC2 compliance window.',
        },
        {
          level: 2,
          label: 'Procurement Manager Review',
          requiredRole: 'Buyer',
          status: 'Approved',
          decidedBy: 'Procurement Desk',
          decidedAt: '2026-12-01T16:10:00Z',
          comment: 'Contract MSA-2026-021 pricing verified.',
        },
        {
          level: 3,
          label: 'Finance Controller Sign-Off',
          requiredRole: 'Finance',
          status: 'Approved',
          decidedBy: 'Finance Controller',
          decidedAt: '2026-12-02T10:05:00Z',
          comment: 'Approved under Q4 security modernization budget.',
        },
      ],
      currentApprovalLevel: 3,
      totalAmount: 2112000,
      approverNote: 'Approved under Q4 security modernization budget.',
    },
    {
      id: 'pr-1003',
      prNumber: 'PR-2026-0843',
      title: 'Thermal Imaging & Benchtop Oscilloscope Pack',
      department: 'Engineering & R&D',
      costCenter: 'CC-4100',
      requesterName: 'Siddharth Rao',
      requesterEmail: 's.rao@meridian.in',
      preferredVendorId: 'vnd-104',
      preferredVendorName: 'Vektor Lab Instruments',
      priority: 'Standard',
      status: 'Pending Approval',
      neededBy: '2026-12-28',
      createdAt: '2026-12-02T11:20:00Z',
      updatedAt: '2026-12-02T11:20:00Z',
      justification:
        'Required for EVT board thermal validation on the Series-B power controller revision.',
      items: [
        {
          id: 'li-5',
          sku: 'VKL-OSC-4CH',
          description: '1 GHz 4-Channel Mixed-Signal Oscilloscope',
          category: 'R&D Equipment',
          quantity: 2,
          unit: 'Unit',
          unitPrice: 580000,
          requiredDate: '2026-12-28',
        },
        {
          id: 'li-6',
          sku: 'VKL-THM-640',
          description: '640x480 Radiometric Benchtop Thermal Camera',
          category: 'R&D Equipment',
          quantity: 1,
          unit: 'Unit',
          unitPrice: 455000,
          requiredDate: '2026-12-28',
        },
      ],
      attachments: [],
      approvalSteps: [
        {
          level: 1,
          label: 'Department Manager Approval',
          requiredRole: 'Approver',
          status: 'Approved',
          decidedBy: 'R&D Lead',
          decidedAt: '2026-12-02T14:00:00Z',
          comment: 'EVT lab capacity confirmed.',
        },
        {
          level: 2,
          label: 'Procurement Manager Review',
          requiredRole: 'Buyer',
          status: 'Pending',
        },
        {
          level: 3,
          label: 'Finance Controller Sign-Off',
          requiredRole: 'Finance',
          status: 'Pending',
        },
      ],
      currentApprovalLevel: 2,
      totalAmount: 1615000,
    },
    {
      id: 'pr-1004',
      prNumber: 'PR-2026-0836',
      title: 'ESD-Safe Corrugated Shipping Cartons (Q4 Restock)',
      department: 'Facilities & Logistics',
      costCenter: 'CC-1400',
      requesterName: 'Kavita Nair',
      requesterEmail: 'k.nair@meridian.in',
      preferredVendorId: 'vnd-103',
      preferredVendorName: 'Alder & Finch Packaging',
      priority: 'Standard',
      status: 'Converted to PO',
      neededBy: '2026-12-10',
      createdAt: '2026-11-24T08:45:00Z',
      updatedAt: '2026-11-26T15:30:00Z',
      justification:
        'Replenishing warehouse static-dissipative transit cartons ahead of year-end dispatches.',
      items: [
        {
          id: 'li-7',
          sku: 'AFP-ESD-1812',
          description: 'Conductive Corrugated Mailer 18x12x8 in (Pack of 50)',
          category: 'Logistics & Freight',
          quantity: 40,
          unit: 'Pack',
          unitPrice: 18000,
          requiredDate: '2026-12-10',
        },
      ],
      attachments: [],
      approvalSteps: [
        {
          level: 1,
          label: 'Department Manager Approval',
          requiredRole: 'Approver',
          status: 'Approved',
          decidedBy: 'Facilities Lead',
          decidedAt: '2026-11-24T12:00:00Z',
        },
      ],
      currentApprovalLevel: 1,
      totalAmount: 720000,
      linkedPoId: 'po-2001',
      linkedPoNumber: 'PO-2026-0418',
    },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po-2001',
      poNumber: 'PO-2026-0418',
      requisitionId: 'pr-1004',
      requisitionNumber: 'PR-2026-0836',
      vendorId: 'vnd-103',
      vendorName: 'Alder & Finch Packaging',
      department: 'Facilities & Logistics',
      costCenter: 'CC-1400',
      paymentTerms: 'Net 30',
      deliveryTerms: 'FOR Chakan Dock 4',
      currency: 'INR',
      status: 'Partially Received',
      matchStatus: 'Partial Match',
      issuedDate: '2026-11-26',
      expectedDelivery: '2026-12-07',
      shippingAddress: 'Dock 4, Plot 42 Chakan Industrial Area Phase II, Pune 410501',
      items: [
        {
          id: 'po-li-1',
          sku: 'AFP-ESD-1812',
          description: 'Conductive Corrugated Mailer 18x12x8 in (Pack of 50)',
          category: 'Logistics & Freight',
          quantity: 40,
          unit: 'Pack',
          unitPrice: 18000,
          receivedQuantity: 25,
        },
      ],
      subtotal: 720000,
      discountAmount: 0,
      taxAmount: 129600,
      totalAmount: 849600,
      invoicedAmount: 531000,
      invoiceReference: 'INV-AF-8831',
      sentToVendorAt: '2026-11-26T16:00:00Z',
      sentToVendorEmail: 'supply@alderfinch.in',
      notes: 'Pallet 1 of 2 received; remaining 15 packs in transit via surface freight.',
    },
    {
      id: 'po-2002',
      poNumber: 'PO-2026-0415',
      vendorId: 'vnd-101',
      vendorName: 'Kestrel Precision Hardware',
      department: 'Manufacturing Ops',
      costCenter: 'CC-2200',
      paymentTerms: 'Net 30',
      deliveryTerms: 'FOR Pune Bay B',
      currency: 'INR',
      status: 'Completed',
      matchStatus: '3-Way Matched',
      issuedDate: '2026-11-18',
      expectedDelivery: '2026-11-25',
      shippingAddress: 'Receiving Bay B, Plot 42 Chakan Industrial Area Phase II, Pune 410501',
      items: [
        {
          id: 'po-li-2',
          sku: 'KPH-TORQ-50',
          description: 'Digital Torque Wrench 5-100 Nm',
          category: 'Industrial & MRO',
          quantity: 10,
          unit: 'Unit',
          unitPrice: 54000,
          receivedQuantity: 10,
        },
        {
          id: 'po-li-3',
          sku: 'KPH-FAST-316',
          description: 'A4-80 Stainless Socket Cap Kit (500 pc)',
          category: 'Industrial & MRO',
          quantity: 20,
          unit: 'Box',
          unitPrice: 12200,
          receivedQuantity: 20,
        },
      ],
      subtotal: 784000,
      discountAmount: 0,
      taxAmount: 141120,
      totalAmount: 925120,
      invoicedAmount: 925120,
      invoiceReference: 'INV-KPH-19042',
      sentToVendorAt: '2026-11-18T11:30:00Z',
      sentToVendorEmail: 'orders@kestrelprecision.in',
      acknowledgedAt: '2026-11-18T15:00:00Z',
      completedAt: '2026-11-30T14:00:00Z',
      notes: '3-way match verified against GRN-2026-0415 and GST tax invoice.',
    },
    {
      id: 'po-2003',
      poNumber: 'PO-2026-0419',
      vendorId: 'vnd-102',
      vendorName: 'Northstar Cloud Systems',
      department: 'IT & Security',
      costCenter: 'CC-3100',
      paymentTerms: 'Net 45',
      deliveryTerms: 'Insured Air Courier',
      currency: 'INR',
      status: 'Sent to Vendor',
      matchStatus: 'Pending Receipt',
      issuedDate: '2026-12-01',
      expectedDelivery: '2026-12-06',
      shippingAddress: 'Meridian Tech Park Tower B, Outer Ring Road, Bengaluru 560103',
      items: [
        {
          id: 'po-li-4',
          sku: 'NSC-KVM-16',
          description: 'IP-KVM Enterprise Rack Console 16-Port',
          category: 'IT & Infrastructure',
          quantity: 3,
          unit: 'Unit',
          unitPrice: 182000,
          receivedQuantity: 0,
        },
      ],
      subtotal: 546000,
      discountAmount: 0,
      taxAmount: 98280,
      totalAmount: 644280,
      invoicedAmount: 0,
      sentToVendorAt: '2026-12-01T17:00:00Z',
      sentToVendorEmail: 'enterprise@northstarcloud.in',
      notes: 'Dispatched to vendor portal; awaiting courier docket confirmation.',
    },
    {
      id: 'po-2004',
      poNumber: 'PO-2026-0412',
      vendorId: 'vnd-105',
      vendorName: 'Halcyon Workplace Supply',
      department: 'Facilities & Logistics',
      costCenter: 'CC-1400',
      paymentTerms: 'Net 15',
      deliveryTerms: 'Standard Dock Delivery',
      currency: 'INR',
      status: 'Received',
      matchStatus: 'Discrepancy',
      issuedDate: '2026-11-12',
      expectedDelivery: '2026-11-19',
      shippingAddress: 'Meridian Tech Park Tower B, Outer Ring Road, Bengaluru 560103',
      items: [
        {
          id: 'po-li-5',
          sku: 'HAL-ERG-88',
          description: 'Dual-Motor Sit-Stand Lab Workstation Frame',
          category: 'Facilities & Office',
          quantity: 12,
          unit: 'Unit',
          unitPrice: 48500,
          receivedQuantity: 12,
        },
      ],
      subtotal: 582000,
      discountAmount: 0,
      taxAmount: 104760,
      totalAmount: 686760,
      invoicedAmount: 724760,
      invoiceReference: 'INV-HAL-4410',
      notes: 'Invoice includes ₹38,000 unapproved white-glove freight surcharge; held for AP review.',
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'ntf-1',
      timestamp: '2026-12-03T10:12:00Z',
      title: 'Invoice Discrepancy Held',
      message: 'PO-2026-0412 (Halcyon Workplace Supply) flagged for ₹38,000 freight variance.',
      category: 'invoice',
      targetRoles: ['Admin', 'Finance'],
      readByUserIds: [],
      relatedCode: 'PO-2026-0412',
    },
    {
      id: 'ntf-2',
      timestamp: '2026-12-02T14:00:00Z',
      title: 'Level 2 Approval Required',
      message: 'PR-2026-0843 (₹16,15,000) cleared Level 1 and awaits Procurement Manager review.',
      category: 'approval',
      targetRoles: ['Admin', 'Buyer'],
      readByUserIds: [],
      relatedCode: 'PR-2026-0843',
    },
    {
      id: 'ntf-3',
      timestamp: '2026-12-01T09:15:00Z',
      title: 'Critical Requisition Pending',
      message: 'PR-2026-0841 (CNC Spindle Calibration Kit) awaits Department Manager sign-off.',
      category: 'approval',
      targetRoles: ['Admin', 'Approver'],
      readByUserIds: [],
      relatedCode: 'PR-2026-0841',
    },
    {
      id: 'ntf-4',
      timestamp: '2026-12-01T08:00:00Z',
      title: 'Contract Expiry Reminder',
      message: 'MSA-2026-014 with Kestrel Precision Hardware expires on 31 Dec 2026.',
      category: 'contract',
      targetRoles: ['Admin', 'Buyer'],
      readByUserIds: [],
      relatedCode: 'MSA-2026-014',
    },
    {
      id: 'ntf-5',
      timestamp: '2026-12-01T08:30:00Z',
      title: 'Low Inventory Reorder Alert',
      message: 'SKU KPH-904-S (4 remaining) & NSC-KVM-16 (1 remaining) are below minimum reorder levels.',
      category: 'inventory',
      targetRoles: ['Admin', 'Inventory', 'Buyer'],
      readByUserIds: [],
      relatedCode: 'KPH-904-S',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      timestamp: '2026-12-02T14:00:00Z',
      actorId: 'usr-seed-l1',
      actorName: 'R&D Lead',
      actorRole: 'Approver',
      entityType: 'Requisition',
      entityId: 'PR-2026-0843',
      action: 'Level 1 Approved',
      previousValue: 'Level 1 Pending',
      newValue: 'Level 2 Pending (Buyer)',
    },
    {
      id: 'aud-2',
      timestamp: '2026-12-02T10:05:00Z',
      actorId: 'usr-seed-fin',
      actorName: 'Finance Controller',
      actorRole: 'Finance',
      entityType: 'Requisition',
      entityId: 'PR-2026-0842',
      action: 'Final Approval Granted',
      previousValue: 'Pending Approval',
      newValue: 'Approved',
    },
  ];

  const activities: ActivityEvent[] = [
    {
      id: 'act-1',
      timestamp: '2026-12-03T10:12:00Z',
      actor: 'Procurement Finance',
      action: 'Flagged ₹38,000 freight variance on invoice',
      target: 'PO-2026-0412',
      category: 'invoice',
    },
    {
      id: 'act-2',
      timestamp: '2026-12-02T14:00:00Z',
      actor: 'R&D Lead',
      action: 'Completed Level 1 approval on lab equipment request',
      target: 'PR-2026-0843',
      category: 'approval',
    },
    {
      id: 'act-3',
      timestamp: '2026-12-02T10:05:00Z',
      actor: 'Finance Controller',
      action: 'Completed Level 3 approval for edge security appliances',
      target: 'PR-2026-0842',
      category: 'approval',
    },
    {
      id: 'act-4',
      timestamp: '2026-12-01T16:40:00Z',
      actor: 'Arjun Verma',
      action: 'Dispatched purchase order to Northstar Cloud Systems',
      target: 'PO-2026-0419',
      category: 'po',
    },
  ];

  return {
    version: CURRENT_SCHEMA_VERSION,
    currency: 'INR',
    requisitions,
    purchaseOrders,
    vendors,
    quotations: createSeedQuotations(),
    contracts,
    budgets,
    inventory: createSeedInventory(),
    goodsReceipts: createSeedGoodsReceipts(),
    invoices: createSeedInvoices(),
    approvalRules,
    delegations: [],
    notifications,
    auditLogs,
    activities,
  };
}

function ensureStore(): ProcurementSnapshot {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialData();
    writeStore(initial);
    return initial;
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<ProcurementSnapshot>;

  if (parsed.version === CURRENT_SCHEMA_VERSION && parsed.currency === 'INR') {
    return parsed as ProcurementSnapshot;
  }

  // Graceful v3 -> v4 migration preserving existing user-entered requisitions, POs, rules, and audits
  if (parsed.version === 3 && parsed.currency === 'INR') {
    const defaults = createInitialData();
    const migrated: ProcurementSnapshot = {
      ...defaults,
      ...parsed,
      version: CURRENT_SCHEMA_VERSION,
      currency: 'INR',
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : defaults.quotations,
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : defaults.inventory,
      goodsReceipts: Array.isArray(parsed.goodsReceipts) ? parsed.goodsReceipts : defaults.goodsReceipts,
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : defaults.invoices,
      vendors: (parsed.vendors ?? defaults.vendors).map((v) => {
        const seedMatch = defaults.vendors.find((d) => d.id === v.id);
        return {
          ...seedMatch,
          ...v,
          documents: v.documents ?? [],
        };
      }),
      contracts: (parsed.contracts ?? defaults.contracts).map((c) => {
        const seedMatch = defaults.contracts.find((d) => d.id === c.id);
        return {
          ...seedMatch,
          ...c,
          documents: c.documents ?? [],
        };
      }),
      budgets: (parsed.budgets ?? defaults.budgets).map((b) => ({
        ...b,
        monthlyBudget: b.monthlyBudget ?? Math.round(b.allocatedAnnual / 12),
      })),
    };
    writeStore(migrated);
    return migrated;
  }

  const upgraded = createInitialData();
  writeStore(upgraded);
  return upgraded;
}

export function readStore(): ProcurementSnapshot {
  return ensureStore();
}

export function writeStore(snapshot: ProcurementSnapshot): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

export function computeItemsSubtotal(items: LineItem[]): number {
  return roundCurrency(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
}

export function nextSequenceNumber(existingNumbers: string[], prefix: string, startAt: number): string {
  let maxSeq = startAt;
  for (const code of existingNumbers) {
    const parts = code.split('-');
    const tail = Number.parseInt(parts[parts.length - 1] ?? '', 10);
    if (Number.isFinite(tail) && tail > maxSeq) {
      maxSeq = tail;
    }
  }
  return `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`;
}
