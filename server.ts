import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  chatProcurementAssistant,
  evaluateVendorQuotes,
  generateDemandForecast,
  generateRequisitionDraft,
  generateSpendInsights,
} from './server/ai.ts';
import {
  adminResetUserPassword,
  adminUpdateUser,
  authenticateUser,
  changeUserPassword,
  findUserById,
  hasAnyUsers,
  listPublicUsers,
  listUserSessions,
  registerUser,
  revokeSession,
  updateUserProfile,
  verifyJwtToken,
} from './server/auth.ts';
import {
  UPLOADS_DIR,
  buildApprovalStepsForAmount,
  computeItemsSubtotal,
  nextSequenceNumber,
  readStore,
  scoreQuoteBids,
  writeStore,
} from './server/store.ts';
import type {
  AiChatMessage,
  AppNotification,
  ApprovalRule,
  AttachmentMeta,
  AuditLogEntry,
  AuthUser,
  GoodsReceipt,
  InventoryItem,
  LineItem,
  PaymentRecord,
  PriorityLevel,
  ProcurementSnapshot,
  PurchaseOrder,
  PurchaseOrderStatus,
  QuotationComparison,
  Requisition,
  UserRole,
  Vendor,
  VendorContract,
  VendorInvoice,
  VendorStatus,
} from './src/types/procurement.ts';

const PORT = 3000;
const GST_RATE = 0.18;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Map<string, string>([
  ['application/pdf', '.pdf'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['text/csv', '.csv'],
  ['text/plain', '.txt'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
]);

const VALID_PRIORITIES = new Set<PriorityLevel>(['Standard', 'Urgent', 'Critical']);
const VALID_VENDOR_STATUSES = new Set<VendorStatus>([
  'Preferred',
  'Approved',
  'Active',
  'Pending',
  'Under Review',
  'Suspended',
  'Blacklisted',
]);
const BLOCKED_VENDOR_STATUSES = new Set<VendorStatus>(['Suspended', 'Blacklisted']);
const VALID_ROLES = new Set<UserRole>([
  'Admin',
  'Buyer',
  'Approver',
  'Finance',
  'Inventory',
  'Requester',
]);

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  authJti?: string;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function pushAudit(
  store: ProcurementSnapshot,
  actor: AuthUser,
  entityType: AuditLogEntry['entityType'],
  entityId: string,
  action: string,
  previousValue?: string,
  newValue?: string,
): void {
  store.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    entityType,
    entityId,
    action,
    previousValue,
    newValue,
  });
  store.auditLogs = store.auditLogs.slice(0, 100);
}

function pushNotification(
  store: ProcurementSnapshot,
  input: Omit<AppNotification, 'id' | 'timestamp' | 'readByUserIds'>,
): void {
  store.notifications.unshift({
    ...input,
    id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    readByUserIds: [],
  });
  store.notifications = store.notifications.slice(0, 60);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const verified = verifyJwtToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
    return;
  }
  req.authUser = verified.user;
  req.authJti = verified.jti;
  next();
}

function requireRoles(...allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !allowed.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access restricted. Required role: ${allowed.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function sanitizeLineItems(rawItems: unknown): LineItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('At least one valid line item is required.');
  }
  return rawItems.map((entry, idx) => {
    const item = entry as Record<string, unknown>;
    const description = typeof item.description === 'string' ? item.description.trim() : '';
    const sku =
      typeof item.sku === 'string' && item.sku.trim() ? item.sku.trim() : `SKU-${100 + idx}`;
    const category =
      typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'General';
    const unit = typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'Unit';
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const requiredDate =
      typeof item.requiredDate === 'string' && item.requiredDate.trim()
        ? item.requiredDate.trim()
        : undefined;

    if (!description) {
      throw new Error(`Line item ${idx + 1} requires a product name or description.`);
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`Line item ${idx + 1} quantity must be a positive number.`);
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Line item ${idx + 1} unit price must be zero or greater.`);
    }

    return {
      id: `li-${Date.now()}-${idx}`,
      sku,
      description,
      category,
      quantity,
      unit,
      unitPrice: roundCurrency(unitPrice),
      requiredDate,
      receivedQuantity: 0,
    };
  });
}

function sanitizeAttachments(raw: unknown): AttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a === 'object')
    .map((a) => {
      const entry = a as Record<string, unknown>;
      return {
        id: String(entry.id ?? ''),
        fileName: String(entry.fileName ?? 'document'),
        mimeType: String(entry.mimeType ?? 'application/octet-stream'),
        sizeBytes: Number(entry.sizeBytes) || 0,
        uploadedAt: String(entry.uploadedAt ?? new Date().toISOString()),
        uploadedBy: String(entry.uploadedBy ?? 'User'),
      };
    })
    .filter((a) => Boolean(a.id));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'meridian-procure', currency: 'INR' });
  });

  // Public Auth Routes
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({ hasUsers: hasAnyUsers() });
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const role = VALID_ROLES.has(body.role as UserRole)
        ? (body.role as UserRole)
        : 'Requester';
      const result = registerUser({
        fullName: String(body.fullName ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        department: String(body.department ?? 'Engineering & R&D'),
        role,
        userAgent: req.headers['user-agent'] ?? 'Web Browser',
      });

      const store = readStore();
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: result.user.fullName,
        action: `Registered workspace account (${result.user.role})`,
        target: result.user.department,
        category: 'auth',
      });
      pushAudit(
        store,
        result.user,
        'User',
        result.user.email,
        'Account Registered',
        undefined,
        `Role: ${result.user.role}`,
      );
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create account.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const result = authenticateUser(
        String(body.email ?? ''),
        String(body.password ?? ''),
        req.headers['user-agent'] ?? 'Web Browser',
      );
      const store = readStore();
      pushAudit(store, result.user, 'Session', result.user.email, 'User Signed In');
      writeStore(store);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sign in failed.';
      res.status(401).json({ error: message });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser, currentJti: req.authJti });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const updated = updateUserProfile(req.authUser!.id, {
        fullName: typeof body.fullName === 'string' ? body.fullName : undefined,
        department: typeof body.department === 'string' ? body.department : undefined,
      });
      const store = readStore();
      pushAudit(
        store,
        updated,
        'User',
        updated.email,
        'Updated Profile',
        `${req.authUser!.fullName} · ${req.authUser!.department}`,
        `${updated.fullName} · ${updated.department}`,
      );
      writeStore(store);
      res.json({ user: updated });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Update failed.' });
    }
  });

  app.patch('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      changeUserPassword(
        req.authUser!.id,
        String(body.currentPassword ?? ''),
        String(body.newPassword ?? ''),
      );
      const store = readStore();
      pushAudit(store, req.authUser!, 'User', req.authUser!.email, 'Changed Account Password');
      writeStore(store);
      res.json({ message: 'Password updated successfully.' });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Password change failed.' });
    }
  });

  app.get('/api/auth/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const isAdmin = req.authUser!.role === 'Admin';
    const sessions = listUserSessions(isAdmin ? undefined : req.authUser!.id);
    res.json({ sessions, currentJti: req.authJti });
  });

  app.delete('/api/auth/sessions/:jti', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const ok = revokeSession(
        String(req.params.jti),
        req.authUser!.id,
        req.authUser!.role === 'Admin',
      );
      if (!ok) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const store = readStore();
      pushAudit(store, req.authUser!, 'Session', String(req.params.jti), 'Revoked Session Token');
      writeStore(store);
      res.json({ revoked: true });
    } catch (error) {
      res.status(403).json({ error: error instanceof Error ? error.message : 'Forbidden.' });
    }
  });

  // User Management (Admin + directory lookup for delegation)
  app.get('/api/users', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const users = listPublicUsers();
    if (req.authUser!.role === 'Admin') {
      res.json({ users });
      return;
    }
    // Non-admins get active directory summary for delegation/assignment without full permissions matrix
    res.json({
      users: users
        .filter((u) => u.active)
        .map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          department: u.department,
          role: u.role,
          active: u.active,
          permissions: [],
          createdAt: u.createdAt,
        })),
    });
  });

  app.post('/api/users', requireAuth, requireRoles('Admin'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const role = VALID_ROLES.has(body.role as UserRole)
        ? (body.role as UserRole)
        : 'Requester';
      const created = registerUser({
        fullName: String(body.fullName ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        department: String(body.department ?? 'Engineering & R&D'),
        role,
        adminCreated: true,
      });
      const store = readStore();
      pushAudit(
        store,
        req.authUser!,
        'User',
        created.user.email,
        'Admin Created User',
        undefined,
        `${created.user.role} · ${created.user.department}`,
      );
      writeStore(store);
      res.status(201).json({ user: created.user });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create user.' });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireRoles('Admin'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const targetId = String(req.params.id);
      if (targetId === req.authUser!.id && body.active === false) {
        res.status(400).json({ error: 'You cannot deactivate your own active Admin account.' });
        return;
      }
      const nextRole =
        body.role !== undefined && VALID_ROLES.has(body.role as UserRole)
          ? (body.role as UserRole)
          : undefined;
      const { previous, updated } = adminUpdateUser(targetId, {
        role: nextRole,
        department: typeof body.department === 'string' ? body.department : undefined,
        active: typeof body.active === 'boolean' ? body.active : undefined,
        permissions: Array.isArray(body.permissions)
          ? body.permissions.map(String)
          : undefined,
      });

      const store = readStore();
      pushAudit(
        store,
        req.authUser!,
        'User',
        updated.email,
        'Updated User Access',
        `${previous.role} (${previous.active ? 'Active' : 'Inactive'})`,
        `${updated.role} (${updated.active ? 'Active' : 'Inactive'})`,
      );
      writeStore(store);
      res.json({ user: updated });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to update user.' });
    }
  });

  app.post(
    '/api/users/:id/reset-password',
    requireAuth,
    requireRoles('Admin'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const target = adminResetUserPassword(
          String(req.params.id),
          String(body.newPassword ?? ''),
        );
        const store = readStore();
        pushAudit(store, req.authUser!, 'User', target.email, 'Admin Reset Password');
        writeStore(store);
        res.json({ message: `Password reset for ${target.email}.` });
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'Reset failed.' });
      }
    },
  );

  // Attachment Upload & Confined Download
  app.post('/api/attachments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const fileName = path.basename(String(body.fileName ?? 'document')).replace(/[^a-zA-Z0-9._-]/g, '_');
      const mimeType = String(body.mimeType ?? '');
      const base64Data = String(body.base64Data ?? '');

      const ext = ALLOWED_ATTACHMENT_TYPES.get(mimeType);
      if (!ext) {
        res.status(400).json({
          error: 'Unsupported file type. Allowed: PDF, PNG, JPG, CSV, TXT, DOCX.',
        });
        return;
      }
      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: 'File size must be between 1 byte and 2 MB.' });
        return;
      }

      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      const id = `att-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const diskName = `${id}${ext}`;
      const resolved = path.resolve(UPLOADS_DIR, diskName);
      if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(resolved, buffer);

      const meta: AttachmentMeta = {
        id: diskName,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
        uploadedAt: new Date().toISOString(),
        uploadedBy: req.authUser!.fullName,
      };
      res.status(201).json(meta);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Upload failed.' });
    }
  });

  app.get('/api/attachments/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const safeId = path.basename(String(req.params.id ?? ''));
    const resolved = path.resolve(UPLOADS_DIR, safeId);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(resolved, safeId);
  });

  // Main Procurement Snapshot (with contract expiry sweep & role-restricted bank masking)
  app.get('/api/snapshot', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const nowMs = Date.now();
    let changed = false;

    for (const contract of store.contracts) {
      if (contract.status === 'Terminated') continue;
      const endMs = new Date(contract.endDate).getTime();
      if (Number.isNaN(endMs)) continue;
      const daysLeft = Math.ceil((endMs - nowMs) / 86400000);
      if (daysLeft < 0 && contract.status !== 'Expired') {
        contract.status = 'Expired';
        changed = true;
      } else if (daysLeft >= 0 && daysLeft <= 30 && contract.status !== 'Expiring Soon') {
        contract.status = 'Expiring Soon';
        changed = true;
        const alreadyNotified = store.notifications.some(
          (n) => n.category === 'contract' && n.relatedCode === contract.contractNumber,
        );
        if (!alreadyNotified) {
          pushNotification(store, {
            title: `Contract Expiring in ${daysLeft}d: ${contract.contractNumber}`,
            message: `${contract.title} (${contract.vendorName}) expires on ${contract.endDate}. Review for renewal.`,
            category: 'contract',
            targetRoles: ['Admin', 'Buyer'],
            relatedCode: contract.contractNumber,
          });
        }
      }
    }

    if (changed) {
      writeStore(store);
    }

    const canViewBankDetails = ['Admin', 'Finance', 'Buyer'].includes(req.authUser!.role);
    const maskedVendors = canViewBankDetails
      ? store.vendors
      : store.vendors.map((v) => ({
          ...v,
          bankName: v.bankName ? 'Restricted' : undefined,
          accountNumber: v.accountNumber ? `••••${v.accountNumber.slice(-4)}` : undefined,
          ifscCode: v.ifscCode ? 'Restricted' : undefined,
          bankMasked: true,
        }));

    res.json({
      ...store,
      vendors: maskedVendors,
    });
  });

  // Duplicate PR Check
  app.post('/api/requisitions/check-duplicate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const department = String(body.department ?? '');
    const items = Array.isArray(body.items) ? (body.items as Array<{ description?: string; sku?: string }>) : [];
    const store = readStore();

    const keywords = items
      .flatMap((i) => [String(i.sku ?? ''), ...String(i.description ?? '').split(/\s+/)])
      .map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter((w) => w.length >= 4);

    const matches = store.requisitions
      .filter(
        (r) =>
          r.department === department &&
          r.status !== 'Rejected' &&
          r.status !== 'Cancelled',
      )
      .filter((r) => {
        const haystack = `${r.title} ${r.items.map((i) => `${i.sku} ${i.description}`).join(' ')}`.toLowerCase();
        return keywords.some((kw) => haystack.includes(kw));
      })
      .map((r) => ({
        id: r.id,
        prNumber: r.prNumber,
        title: r.title,
        status: r.status,
        totalAmount: r.totalAmount,
        createdAt: r.createdAt,
      }));

    res.json({ duplicates: matches });
  });

  // Create Requisition
  app.post('/api/requisitions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const department = typeof body.department === 'string' ? body.department.trim() : '';
      const requesterName = req.authUser!.fullName;
      const requesterEmail = req.authUser!.email;
      const justification = typeof body.justification === 'string' ? body.justification.trim() : '';
      const neededBy =
        typeof body.neededBy === 'string' && body.neededBy.trim()
          ? body.neededBy.trim()
          : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      const priority = (
        VALID_PRIORITIES.has(body.priority as PriorityLevel) ? body.priority : 'Standard'
      ) as PriorityLevel;

      if (!title || !department) {
        res.status(400).json({ error: 'Title and department are required.' });
        return;
      }

      const store = readStore();
      const budget = store.budgets.find((b) => b.department === department);
      const vendor = store.vendors.find(
        (v) => v.id === body.preferredVendorId || v.name === body.preferredVendorName,
      );

      const items = sanitizeLineItems(body.items);
      const attachments = sanitizeAttachments(body.attachments);
      const totalAmount = computeItemsSubtotal(items);
      const now = new Date().toISOString();

      const prNumber = nextSequenceNumber(
        store.requisitions.map((r) => r.prNumber),
        'PR-2026',
        840,
      );

      const submitImmediately = body.submitImmediately !== false;
      const approvalSteps = buildApprovalStepsForAmount(
        totalAmount,
        store.approvalRules,
        store.delegations,
      );

      const requisition: Requisition = {
        id: `pr-${Date.now()}`,
        prNumber,
        title,
        department,
        costCenter: budget?.costCenter ?? 'CC-4100',
        requesterId: req.authUser!.id,
        requesterName,
        requesterEmail,
        preferredVendorId: vendor?.id ?? store.vendors[0]?.id ?? 'vnd-101',
        preferredVendorName:
          vendor?.name ??
          (typeof body.preferredVendorName === 'string' && body.preferredVendorName.trim()
            ? body.preferredVendorName.trim()
            : 'Kestrel Precision Hardware'),
        priority,
        status: submitImmediately ? 'Pending Approval' : 'Draft',
        neededBy,
        createdAt: now,
        updatedAt: now,
        justification: justification || 'Operational procurement requirement.',
        items,
        attachments,
        approvalSteps,
        currentApprovalLevel: 1,
        totalAmount,
      };

      store.requisitions.unshift(requisition);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor: requesterName,
        action: `Created requisition (${requisition.status})`,
        target: requisition.prNumber,
        category: 'requisition',
      });
      pushAudit(
        store,
        req.authUser!,
        'Requisition',
        requisition.prNumber,
        'Created Requisition',
        undefined,
        `${requisition.status} · ₹${requisition.totalAmount}`,
      );

      if (submitImmediately && approvalSteps[0]) {
        pushNotification(store, {
          title: `Approval Required: ${requisition.prNumber}`,
          message: `${requesterName} submitted "${requisition.title}" (₹${requisition.totalAmount.toLocaleString('en-IN')}) for Level 1 (${approvalSteps[0].requiredRole}) review.`,
          category: 'approval',
          targetRoles: ['Admin', approvalSteps[0].requiredRole],
          targetEmail: approvalSteps[0].delegatedToEmail,
          relatedCode: requisition.prNumber,
        });
      }

      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json(requisition);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create requisition.';
      res.status(400).json({ error: message });
    }
  });

  // Edit Draft / Submitted Requisition
  app.put('/api/requisitions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = readStore();
      const requisition = store.requisitions.find((r) => r.id === req.params.id);
      if (!requisition) {
        res.status(404).json({ error: 'Purchase requisition not found.' });
        return;
      }
      if (requisition.status !== 'Draft' && requisition.status !== 'Submitted') {
        res.status(400).json({ error: 'Only Draft or Submitted requisitions can be edited.' });
        return;
      }
      if (
        req.authUser!.role !== 'Admin' &&
        requisition.requesterEmail !== req.authUser!.email
      ) {
        res.status(403).json({ error: 'Only the requester or Admin can edit this requisition.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const prevSummary = `${requisition.title} (₹${requisition.totalAmount})`;

      if (typeof body.title === 'string' && body.title.trim()) {
        requisition.title = body.title.trim();
      }
      if (typeof body.department === 'string' && body.department.trim()) {
        requisition.department = body.department.trim();
        const budget = store.budgets.find((b) => b.department === requisition.department);
        if (budget) requisition.costCenter = budget.costCenter;
      }
      if (typeof body.justification === 'string') {
        requisition.justification = body.justification.trim();
      }
      if (typeof body.neededBy === 'string' && body.neededBy.trim()) {
        requisition.neededBy = body.neededBy.trim();
      }
      if (VALID_PRIORITIES.has(body.priority as PriorityLevel)) {
        requisition.priority = body.priority as PriorityLevel;
      }
      if (body.items) {
        requisition.items = sanitizeLineItems(body.items);
        requisition.totalAmount = computeItemsSubtotal(requisition.items);
        requisition.approvalSteps = buildApprovalStepsForAmount(
          requisition.totalAmount,
          store.approvalRules,
          store.delegations,
        );
        requisition.currentApprovalLevel = 1;
      }
      if (body.attachments) {
        requisition.attachments = sanitizeAttachments(body.attachments);
      }
      requisition.updatedAt = new Date().toISOString();

      pushAudit(
        store,
        req.authUser!,
        'Requisition',
        requisition.prNumber,
        'Edited Requisition',
        prevSummary,
        `${requisition.title} (₹${requisition.totalAmount})`,
      );
      writeStore(store);
      res.json(requisition);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to edit requisition.' });
    }
  });

  // Multi-Level Approval, Submit, Cancel & Convert to PO
  app.patch('/api/requisitions/:id/action', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const reqIndex = store.requisitions.findIndex((r) => r.id === req.params.id);
    if (reqIndex === -1) {
      res.status(404).json({ error: 'Purchase requisition not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const actorUser = req.authUser!;
    const actor = actorUser.fullName;
    const note = typeof body.note === 'string' ? body.note.trim() : '';

    const requisition = store.requisitions[reqIndex];
    const now = new Date().toISOString();

    if (action === 'submit') {
      if (requisition.status !== 'Draft' && requisition.status !== 'Submitted') {
        res.status(400).json({ error: 'Only Draft or Submitted requisitions can be sent for approval.' });
        return;
      }
      requisition.approvalSteps = buildApprovalStepsForAmount(
        requisition.totalAmount,
        store.approvalRules,
        store.delegations,
      );
      requisition.currentApprovalLevel = 1;
      requisition.status = 'Pending Approval';
      requisition.updatedAt = now;

      const firstStep = requisition.approvalSteps[0];
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor,
        action: 'Submitted requisition for multi-level approval',
        target: requisition.prNumber,
        category: 'requisition',
      });
      pushAudit(
        store,
        actorUser,
        'Requisition',
        requisition.prNumber,
        'Submitted for Approval',
        'Draft',
        `Pending Level 1 (${firstStep?.requiredRole ?? 'Approver'})`,
      );
      if (firstStep) {
        pushNotification(store, {
          title: `Approval Required: ${requisition.prNumber}`,
          message: `${actor} submitted "${requisition.title}" for Level 1 (${firstStep.requiredRole}) review.`,
          category: 'approval',
          targetRoles: ['Admin', firstStep.requiredRole],
          targetEmail: firstStep.delegatedToEmail,
          relatedCode: requisition.prNumber,
        });
      }
      writeStore(store);
      res.json({ requisition });
      return;
    }

    if (action === 'cancel') {
      if (!['Draft', 'Submitted', 'Pending Approval'].includes(requisition.status)) {
        res.status(400).json({
          error: 'Approved, Rejected, or PO-converted requisitions cannot be cancelled.',
        });
        return;
      }
      if (actorUser.role !== 'Admin' && requisition.requesterEmail !== actorUser.email) {
        res.status(403).json({ error: 'Only the requester or Admin can cancel this requisition.' });
        return;
      }
      const prevStatus = requisition.status;
      requisition.status = 'Cancelled';
      requisition.approverNote = note || `Cancelled by ${actor}.`;
      requisition.updatedAt = now;
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor,
        action: 'Cancelled purchase requisition',
        target: requisition.prNumber,
        category: 'requisition',
      });
      pushAudit(store, actorUser, 'Requisition', requisition.prNumber, 'Cancelled Requisition', prevStatus, 'Cancelled');
      writeStore(store);
      res.json({ requisition });
      return;
    }

    if (action === 'approve' || action === 'reject') {
      if (requisition.status !== 'Pending Approval') {
        res.status(400).json({
          error: `Only Pending Approval requisitions can be ${action === 'approve' ? 'approved' : 'rejected'}.`,
        });
        return;
      }

      const currentStep = requisition.approvalSteps.find(
        (s) => s.level === requisition.currentApprovalLevel,
      );
      if (!currentStep) {
        res.status(400).json({ error: 'Approval workflow step not found.' });
        return;
      }

      const hasDelegation = store.delegations.some(
        (d) =>
          d.active &&
          d.fromRole === currentStep.requiredRole &&
          d.toUserEmail.toLowerCase() === actorUser.email.toLowerCase() &&
          new Date(d.validUntil).getTime() >= Date.now(),
      );

      const canAct =
        actorUser.role === 'Admin' ||
        actorUser.role === currentStep.requiredRole ||
        hasDelegation;

      if (!canAct) {
        res.status(403).json({
          error: `Level ${currentStep.level} requires ${currentStep.requiredRole} (or Admin / active delegate). Your role is ${actorUser.role}.`,
        });
        return;
      }

      if (action === 'reject') {
        if (!note) {
          res.status(400).json({ error: 'Please provide a rejection reason or comment.' });
          return;
        }
        currentStep.status = 'Rejected';
        currentStep.decidedBy = `${actor} (${actorUser.role})`;
        currentStep.decidedAt = now;
        currentStep.comment = note;
        requisition.status = 'Rejected';
        requisition.approverNote = note;
        requisition.updatedAt = now;

        store.activities.unshift({
          id: `act-${Date.now()}`,
          timestamp: now,
          actor,
          action: `Rejected Level ${currentStep.level} (${currentStep.requiredRole})`,
          target: requisition.prNumber,
          category: 'approval',
        });
        pushAudit(
          store,
          actorUser,
          'Requisition',
          requisition.prNumber,
          `Rejected at Level ${currentStep.level}`,
          'Pending Approval',
          `Rejected: ${note}`,
        );
        pushNotification(store, {
          title: `Requisition Rejected: ${requisition.prNumber}`,
          message: `${actor} rejected "${requisition.title}" at Level ${currentStep.level}: ${note}`,
          category: 'requisition',
          targetRoles: ['Admin', 'Requester', 'Buyer'],
          targetEmail: requisition.requesterEmail,
          relatedCode: requisition.prNumber,
        });

        writeStore(store);
        res.json({ requisition });
        return;
      }

      // Approve current level
      currentStep.status = 'Approved';
      currentStep.decidedBy = hasDelegation && actorUser.role !== currentStep.requiredRole
        ? `${actor} (Delegate for ${currentStep.requiredRole})`
        : `${actor} (${actorUser.role})`;
      currentStep.decidedAt = now;
      currentStep.comment = note || 'Approved';

      const nextStep = requisition.approvalSteps.find(
        (s) => s.level === requisition.currentApprovalLevel + 1,
      );

      if (nextStep) {
        requisition.currentApprovalLevel = nextStep.level;
        requisition.updatedAt = now;
        store.activities.unshift({
          id: `act-${Date.now()}`,
          timestamp: now,
          actor,
          action: `Approved Level ${currentStep.level}; routed to Level ${nextStep.level} (${nextStep.requiredRole})`,
          target: requisition.prNumber,
          category: 'approval',
        });
        pushAudit(
          store,
          actorUser,
          'Requisition',
          requisition.prNumber,
          `Approved Level ${currentStep.level}`,
          `Level ${currentStep.level} Pending`,
          `Level ${nextStep.level} Pending (${nextStep.requiredRole})`,
        );
        pushNotification(store, {
          title: `Level ${nextStep.level} Approval Required: ${requisition.prNumber}`,
          message: `${requisition.prNumber} cleared Level ${currentStep.level} and now requires ${nextStep.requiredRole} sign-off.`,
          category: 'approval',
          targetRoles: ['Admin', nextStep.requiredRole],
          targetEmail: nextStep.delegatedToEmail,
          relatedCode: requisition.prNumber,
        });
      } else {
        requisition.status = 'Approved';
        requisition.approverNote = note || 'All approval levels completed.';
        requisition.updatedAt = now;
        store.activities.unshift({
          id: `act-${Date.now()}`,
          timestamp: now,
          actor,
          action: `Completed final Level ${currentStep.level} approval`,
          target: requisition.prNumber,
          category: 'approval',
        });
        pushAudit(
          store,
          actorUser,
          'Requisition',
          requisition.prNumber,
          'Final Approval Granted',
          'Pending Approval',
          'Approved',
        );
        pushNotification(store, {
          title: `Requisition Approved: ${requisition.prNumber}`,
          message: `All approval tiers completed for "${requisition.title}". Ready for Purchase Order generation.`,
          category: 'approval',
          targetRoles: ['Admin', 'Buyer'],
          targetEmail: requisition.requesterEmail,
          relatedCode: requisition.prNumber,
        });
      }

      store.activities = store.activities.slice(0, 25);
      writeStore(store);
      res.json({ requisition });
      return;
    }

    if (action === 'convert_to_po') {
      if (!['Admin', 'Buyer'].includes(actorUser.role)) {
        res.status(403).json({ error: 'Only Buyer or Admin can convert approved PRs to Purchase Orders.' });
        return;
      }
      if (requisition.status !== 'Approved') {
        res.status(400).json({ error: 'Only Approved requisitions can be converted to a PO.' });
        return;
      }

      const vendor = store.vendors.find((v) => v.id === requisition.preferredVendorId);
      if (vendor && BLOCKED_VENDOR_STATUSES.has(vendor.status)) {
        res.status(400).json({
          error: `Cannot issue PO to ${vendor.name}: supplier status is ${vendor.status}. Select an active/approved vendor.`,
        });
        return;
      }
      const poNumber = nextSequenceNumber(
        store.purchaseOrders.map((p) => p.poNumber),
        'PO-2026',
        419,
      );
      const subtotal = computeItemsSubtotal(requisition.items);
      const taxAmount = roundCurrency(subtotal * GST_RATE);
      const totalAmount = roundCurrency(subtotal + taxAmount);

      const budget = store.budgets.find((b) => b.department === requisition.department);
      if (budget) {
        const remaining = budget.allocatedAnnual - budget.committedSpend;
        const allowOverride = Boolean(body.budgetExceptionApproved) && actorUser.role === 'Admin';
        if (totalAmount > remaining && !allowOverride) {
          res.status(400).json({
            error: `Budget overrun blocked: PO total ₹${totalAmount.toLocaleString('en-IN')} exceeds ${budget.department} remaining budget of ₹${remaining.toLocaleString('en-IN')}.`,
          });
          return;
        }
      }

      const newPo: PurchaseOrder = {
        id: `po-${Date.now()}`,
        poNumber,
        requisitionId: requisition.id,
        requisitionNumber: requisition.prNumber,
        vendorId: vendor?.id ?? requisition.preferredVendorId,
        vendorName: vendor?.name ?? requisition.preferredVendorName,
        department: requisition.department,
        costCenter: requisition.costCenter,
        paymentTerms: vendor?.paymentTerms ?? 'Net 30',
        currency: 'INR',
        status: 'Issued',
        matchStatus: 'Pending Receipt',
        issuedDate: now.slice(0, 10),
        expectedDelivery: requisition.neededBy,
        shippingAddress: 'Receiving Bay B, Plot 42 Chakan Industrial Area Phase II, Pune 410501',
        items: requisition.items.map((item) => ({ ...item, receivedQuantity: 0 })),
        subtotal,
        taxAmount,
        totalAmount,
        invoicedAmount: 0,
        notes: `Generated from ${requisition.prNumber}.`,
      };

      requisition.status = 'Converted to PO';
      requisition.linkedPoId = newPo.id;
      requisition.linkedPoNumber = newPo.poNumber;
      requisition.updatedAt = now;

      if (budget) {
        budget.committedSpend = roundCurrency(budget.committedSpend + totalAmount);
        const utilPct = (budget.committedSpend / Math.max(1, budget.allocatedAnnual)) * 100;
        if (utilPct >= 85) {
          pushNotification(store, {
            title: `Budget Threshold Alert: ${budget.costCenter}`,
            message: `${budget.department} committed spend reached ${Math.round(utilPct)}% of annual budget.`,
            category: 'budget',
            targetRoles: ['Admin', 'Finance', 'Approver'],
            relatedCode: budget.costCenter,
          });
        }
      }

      if (vendor) {
        vendor.ytdSpend = roundCurrency(vendor.ytdSpend + totalAmount);
      }

      store.purchaseOrders.unshift(newPo);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor,
        action: `Converted ${requisition.prNumber} into purchase order`,
        target: newPo.poNumber,
        category: 'po',
      });
      pushAudit(
        store,
        actorUser,
        'PurchaseOrder',
        newPo.poNumber,
        'Converted Requisition to PO',
        requisition.prNumber,
        `PO Total ₹${totalAmount}`,
      );
      pushNotification(store, {
        title: `New Purchase Order: ${newPo.poNumber}`,
        message: `Issued to ${newPo.vendorName} for ₹${totalAmount.toLocaleString('en-IN')} (${newPo.department}).`,
        category: 'po',
        targetRoles: ['Admin', 'Inventory', 'Finance'],
        relatedCode: newPo.poNumber,
      });

      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.json({ requisition, purchaseOrder: newPo });
      return;
    }

    res.status(400).json({ error: 'Unsupported requisition action.' });
  });

  // Approval Rules & Delegation
  app.get('/api/approval-rules', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    res.json({ rules: store.approvalRules, delegations: store.delegations });
  });

  app.put(
    '/api/approval-rules',
    requireAuth,
    requireRoles('Admin'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const rawRules = body.rules;
        if (!Array.isArray(rawRules) || rawRules.length === 0) {
          res.status(400).json({ error: 'Provide at least one approval threshold rule.' });
          return;
        }
        const rules: ApprovalRule[] = rawRules.map((r, idx) => {
          const entry = r as Record<string, unknown>;
          const minAmount = Number(entry.minAmount);
          const maxAmount =
            entry.maxAmount === null || entry.maxAmount === '' || entry.maxAmount === undefined
              ? null
              : Number(entry.maxAmount);
          const requiredRoles = Array.isArray(entry.requiredRoles)
            ? entry.requiredRoles.filter((role): role is UserRole => VALID_ROLES.has(role as UserRole))
            : [];
          if (!Number.isFinite(minAmount) || minAmount < 0 || requiredRoles.length === 0) {
            throw new Error(`Rule ${idx + 1} needs a valid minimum amount and at least one role.`);
          }
          return {
            id: String(entry.id || `rule-${Date.now()}-${idx}`),
            name: String(entry.name || `Tier ${idx + 1}`).trim(),
            minAmount,
            maxAmount,
            requiredRoles,
          };
        });

        const store = readStore();
        const prevCount = store.approvalRules.length;
        store.approvalRules = rules;
        pushAudit(
          store,
          req.authUser!,
          'ApprovalRule',
          'GLOBAL',
          'Updated Approval Thresholds',
          `${prevCount} rules`,
          `${rules.length} rules configured`,
        );
        writeStore(store);
        res.json({ rules });
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid rules.' });
      }
    },
  );

  app.post(
    '/api/delegations',
    requireAuth,
    requireRoles('Admin', 'Approver', 'Buyer', 'Finance'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Record<string, unknown>;
      const toUserId = String(body.toUserId ?? '');
      const validUntil = String(body.validUntil ?? '');
      const targetUser = findUserById(toUserId);
      if (!targetUser || !targetUser.active) {
        res.status(400).json({ error: 'Select an active user to delegate approvals to.' });
        return;
      }
      if (!validUntil || Number.isNaN(new Date(validUntil).getTime())) {
        res.status(400).json({ error: 'Provide a valid delegation expiry date.' });
        return;
      }

      const store = readStore();
      const delegation = {
        id: `del-${Date.now()}`,
        fromUserId: req.authUser!.id,
        fromUserName: req.authUser!.fullName,
        fromRole: req.authUser!.role,
        toUserId: targetUser.id,
        toUserName: targetUser.fullName,
        toUserEmail: targetUser.email,
        validUntil,
        active: true,
      };
      store.delegations.unshift(delegation);
      pushAudit(
        store,
        req.authUser!,
        'ApprovalRule',
        delegation.id,
        'Created Approval Delegation',
        undefined,
        `${req.authUser!.role} → ${targetUser.email} until ${validUntil}`,
      );
      pushNotification(store, {
        title: 'Approval Authority Delegated',
        message: `${req.authUser!.fullName} delegated ${req.authUser!.role} approvals to ${targetUser.fullName} until ${validUntil}.`,
        category: 'approval',
        targetRoles: ['Admin', targetUser.role],
        targetEmail: targetUser.email,
      });
      writeStore(store);
      res.status(201).json(delegation);
    },
  );

  app.delete('/api/delegations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const del = store.delegations.find((d) => d.id === req.params.id);
    if (!del) {
      res.status(404).json({ error: 'Delegation not found.' });
      return;
    }
    if (req.authUser!.role !== 'Admin' && del.fromUserId !== req.authUser!.id) {
      res.status(403).json({ error: 'Not authorized to revoke this delegation.' });
      return;
    }
    del.active = false;
    pushAudit(store, req.authUser!, 'ApprovalRule', del.id, 'Revoked Approval Delegation');
    writeStore(store);
    res.json({ revoked: true });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const user = req.authUser!;
    const visible = store.notifications.filter(
      (n) =>
        user.role === 'Admin' ||
        n.targetRoles.includes(user.role) ||
        (n.targetEmail && n.targetEmail.toLowerCase() === user.email.toLowerCase()),
    );
    res.json({ notifications: visible });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const ntf = store.notifications.find((n) => n.id === req.params.id);
    if (ntf && !ntf.readByUserIds.includes(req.authUser!.id)) {
      ntf.readByUserIds.push(req.authUser!.id);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.patch('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    for (const ntf of store.notifications) {
      if (!ntf.readByUserIds.includes(req.authUser!.id)) {
        ntf.readByUserIds.push(req.authUser!.id);
      }
    }
    writeStore(store);
    res.json({ ok: true });
  });

  // Purchase Orders
  app.post(
    '/api/purchase-orders',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const vendorId = typeof body.vendorId === 'string' ? body.vendorId : '';
        const department = typeof body.department === 'string' ? body.department.trim() : '';
        const expectedDelivery =
          typeof body.expectedDelivery === 'string' && body.expectedDelivery.trim()
            ? body.expectedDelivery.trim()
            : new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
        const shippingAddress =
          typeof body.shippingAddress === 'string' && body.shippingAddress.trim()
            ? body.shippingAddress.trim()
            : 'Receiving Bay B, Plot 42 Chakan Industrial Area Phase II, Pune 410501';
        const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

        const store = readStore();
        const vendor = store.vendors.find((v) => v.id === vendorId);
        if (!vendor) {
          res.status(400).json({ error: 'Please select a valid vendor.' });
          return;
        }
        if (BLOCKED_VENDOR_STATUSES.has(vendor.status)) {
          res.status(400).json({
            error: `Vendor ${vendor.name} is ${vendor.status} and blocked from new Purchase Orders.`,
          });
          return;
        }
        if (!department) {
          res.status(400).json({ error: 'Department is required.' });
          return;
        }

        const items = sanitizeLineItems(body.items);
        const subtotal = computeItemsSubtotal(items);
        const discountAmount = Math.max(0, Math.min(subtotal, Number(body.discountAmount) || 0));
        const taxableBase = roundCurrency(subtotal - discountAmount);
        const taxAmount = roundCurrency(taxableBase * GST_RATE);
        const totalAmount = roundCurrency(taxableBase + taxAmount);
        const deliveryTerms =
          typeof body.deliveryTerms === 'string' && body.deliveryTerms.trim()
            ? body.deliveryTerms.trim()
            : 'Standard Dock Delivery';

        const budget = store.budgets.find((b) => b.department === department);
        if (budget) {
          const remaining = budget.allocatedAnnual - budget.committedSpend;
          if (totalAmount > remaining && req.authUser!.role !== 'Admin') {
            res.status(400).json({
              error: `PO total ₹${totalAmount.toLocaleString('en-IN')} exceeds ${department} remaining budget (₹${remaining.toLocaleString('en-IN')}).`,
            });
            return;
          }
        }

        const poNumber = nextSequenceNumber(
          store.purchaseOrders.map((p) => p.poNumber),
          'PO-2026',
          419,
        );
        const now = new Date().toISOString();

        const po: PurchaseOrder = {
          id: `po-${Date.now()}`,
          poNumber,
          vendorId: vendor.id,
          vendorName: vendor.name,
          department,
          costCenter: budget?.costCenter ?? 'CC-4100',
          paymentTerms: vendor.paymentTerms,
          deliveryTerms,
          currency: 'INR',
          status: 'Issued',
          matchStatus: 'Pending Receipt',
          issuedDate: now.slice(0, 10),
          expectedDelivery,
          shippingAddress,
          items,
          subtotal,
          discountAmount: roundCurrency(discountAmount),
          taxAmount,
          totalAmount,
          invoicedAmount: 0,
          notes,
        };

        if (budget) {
          budget.committedSpend = roundCurrency(budget.committedSpend + totalAmount);
        }
        vendor.ytdSpend = roundCurrency(vendor.ytdSpend + totalAmount);

        store.purchaseOrders.unshift(po);
        store.activities.unshift({
          id: `act-${Date.now()}`,
          timestamp: now,
          actor: req.authUser!.fullName,
          action: `Issued direct PO to ${vendor.name}`,
          target: po.poNumber,
          category: 'po',
        });
        pushAudit(store, req.authUser!, 'PurchaseOrder', po.poNumber, 'Issued Direct PO', undefined, `₹${totalAmount}`);
        store.activities = store.activities.slice(0, 25);
        writeStore(store);

        res.status(201).json(po);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to issue purchase order.';
        res.status(400).json({ error: message });
      }
    },
  );

  app.patch(
    '/api/purchase-orders/:id/receive',
    requireAuth,
    requireRoles('Admin', 'Inventory', 'Finance', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const po = store.purchaseOrders.find((p) => p.id === req.params.id);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      if (po.status === 'Cancelled') {
        res.status(400).json({ error: 'Cancelled purchase orders cannot be received.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const actor = req.authUser!.fullName;
      const receivedQuantities = body.receivedQuantities as Record<string, number> | undefined;
      const invoicedAmountInput =
        body.invoicedAmount !== undefined ? Number(body.invoicedAmount) : undefined;
      const invoiceReference =
        typeof body.invoiceReference === 'string'
          ? body.invoiceReference.trim()
          : po.invoiceReference;

      if (receivedQuantities && typeof receivedQuantities === 'object') {
        for (const item of po.items) {
          if (receivedQuantities[item.id] !== undefined) {
            const qty = Number(receivedQuantities[item.id]);
            if (!Number.isFinite(qty) || qty < 0 || qty > item.quantity) {
              res.status(400).json({
                error: `Received quantity for ${item.sku} must be between 0 and ${item.quantity}.`,
              });
              return;
            }
            item.receivedQuantity = qty;
          }
        }
      } else {
        for (const item of po.items) {
          item.receivedQuantity = item.quantity;
        }
      }

      const totalOrdered = po.items.reduce((sum, i) => sum + i.quantity, 0);
      const totalReceived = po.items.reduce((sum, i) => sum + (i.receivedQuantity ?? 0), 0);

      const prevInvoiced = po.invoicedAmount;
      const prevMatch = po.matchStatus;
      if (invoicedAmountInput !== undefined) {
        if (!Number.isFinite(invoicedAmountInput) || invoicedAmountInput < 0) {
          res.status(400).json({ error: 'Invoiced amount must be zero or greater.' });
          return;
        }
        po.invoicedAmount = roundCurrency(invoicedAmountInput);
      }

      if (invoiceReference) {
        po.invoiceReference = invoiceReference;
      }

      if (totalReceived === 0) {
        po.status = 'Issued';
        po.matchStatus = 'Pending Receipt';
      } else if (totalReceived < totalOrdered) {
        po.status = 'Partially Received';
        po.matchStatus = 'Partial Match';
      } else if (po.invoicedAmount > 0) {
        const diff = Math.abs(po.invoicedAmount - po.totalAmount);
        if (diff <= 50) {
          po.status = 'Invoiced';
          po.matchStatus = '3-Way Matched';
        } else {
          po.status = 'Received';
          po.matchStatus = 'Discrepancy';
        }
      } else {
        po.status = 'Received';
        po.matchStatus = 'Partial Match';
      }

      const budget = store.budgets.find((b) => b.department === po.department);
      if (budget && po.invoicedAmount !== prevInvoiced) {
        budget.invoicedSpend = roundCurrency(
          Math.max(0, budget.invoicedSpend + (po.invoicedAmount - prevInvoiced)),
        );
      }

      const now = new Date().toISOString();
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor,
        action: `Updated receipt & match (${po.matchStatus})`,
        target: po.poNumber,
        category: 'invoice',
      });
      pushAudit(store, req.authUser!, 'PurchaseOrder', po.poNumber, 'Goods Receipt & Match', prevMatch, po.matchStatus);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.json(po);
    },
  );

  app.patch(
    '/api/purchase-orders/:id/cancel',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const po = store.purchaseOrders.find((p) => p.id === req.params.id);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      const totalReceivedQty = po.items.reduce((s, i) => s + (i.receivedQuantity ?? 0), 0);
      if (
        totalReceivedQty > 0 ||
        ['Partially Received', 'Partially Delivered', 'Received', 'Completed', 'Invoiced', 'Cancelled'].includes(
          po.status,
        )
      ) {
        res.status(400).json({ error: 'Only unreceived open POs can be cancelled.' });
        return;
      }

      const prevStatus = po.status;
      po.status = 'Cancelled';
      po.notes = `${po.notes ? `${po.notes} · ` : ''}Cancelled by ${req.authUser!.fullName}.`;

      const budget = store.budgets.find((b) => b.department === po.department);
      if (budget) {
        budget.committedSpend = roundCurrency(Math.max(0, budget.committedSpend - po.totalAmount));
      }
      const vendor = store.vendors.find((v) => v.id === po.vendorId);
      if (vendor) {
        vendor.ytdSpend = roundCurrency(Math.max(0, vendor.ytdSpend - po.totalAmount));
      }

      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: 'Cancelled PO and released budget encumbrance',
        target: po.poNumber,
        category: 'po',
      });
      pushAudit(store, req.authUser!, 'PurchaseOrder', po.poNumber, 'Cancelled PO', prevStatus, 'Cancelled');
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.json(po);
    },
  );

  app.post(
    '/api/purchase-orders/:id/send',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const po = store.purchaseOrders.find((p) => p.id === req.params.id);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      if (po.status === 'Cancelled' || po.status === 'Completed') {
        res.status(400).json({ error: `Cannot send a ${po.status} purchase order.` });
        return;
      }
      const vendor = store.vendors.find((v) => v.id === po.vendorId);
      const body = req.body as Record<string, unknown>;
      const sentTo =
        (typeof body.email === 'string' && body.email.trim()) ||
        vendor?.contactEmail ||
        'vendor@supplier.in';
      const subject =
        (typeof body.subject === 'string' && body.subject.trim()) ||
        `Purchase Order ${po.poNumber} from Meridian Enterprises Pvt. Ltd.`;

      const now = new Date().toISOString();
      const prevStatus = po.status;
      po.status = 'Sent to Vendor';
      po.sentToVendorAt = now;
      po.sentToVendorEmail = sentTo;
      po.dispatchLog = [
        {
          id: `disp-${Date.now()}`,
          sentTo,
          sentAt: now,
          sentBy: req.authUser!.fullName,
          subject,
        },
        ...(po.dispatchLog ?? []),
      ];

      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor: req.authUser!.fullName,
        action: `Dispatched PO to ${sentTo}`,
        target: po.poNumber,
        category: 'po',
      });
      pushAudit(store, req.authUser!, 'PurchaseOrder', po.poNumber, 'Sent PO to Vendor', prevStatus, `Sent to ${sentTo}`);
      pushNotification(store, {
        title: `PO Dispatched: ${po.poNumber}`,
        message: `${po.poNumber} emailed to ${po.vendorName} (${sentTo}).`,
        category: 'po',
        targetRoles: ['Admin', 'Buyer', 'Inventory'],
        relatedCode: po.poNumber,
      });
      store.activities = store.activities.slice(0, 25);
      writeStore(store);
      res.json(po);
    },
  );

  app.patch(
    '/api/purchase-orders/:id/status',
    requireAuth,
    requireRoles('Admin', 'Buyer', 'Inventory', 'Finance'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const po = store.purchaseOrders.find((p) => p.id === req.params.id);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      const nextStatus = String((req.body as Record<string, unknown>).status ?? '') as PurchaseOrderStatus;
      const allowedStatuses = new Set<PurchaseOrderStatus>([
        'Draft',
        'Pending Approval',
        'Approved',
        'Issued',
        'Sent to Vendor',
        'Acknowledged',
        'Partially Delivered',
        'Completed',
      ]);
      if (!allowedStatuses.has(nextStatus) || po.status === 'Cancelled') {
        res.status(400).json({ error: 'Invalid status transition for this purchase order.' });
        return;
      }
      const prevStatus = po.status;
      po.status = nextStatus;
      const now = new Date().toISOString();
      if (nextStatus === 'Acknowledged') po.acknowledgedAt = now;
      if (nextStatus === 'Completed') po.completedAt = now;

      pushAudit(store, req.authUser!, 'PurchaseOrder', po.poNumber, 'Updated PO Status', prevStatus, nextStatus);
      writeStore(store);
      res.json(po);
    },
  );

  // Vendors & KYC Management
  app.post(
    '/api/vendors',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const category = typeof body.category === 'string' ? body.category.trim() : '';
      const contactName = typeof body.contactName === 'string' ? body.contactName.trim() : '';
      const contactEmail = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';
      const paymentTerms =
        typeof body.paymentTerms === 'string' && body.paymentTerms.trim()
          ? body.paymentTerms.trim()
          : 'Net 30';
      const country =
        typeof body.country === 'string' && body.country.trim() ? body.country.trim() : 'India';
      const leadTimeDays = Number(body.leadTimeDays ?? 7);
      const status = (
        VALID_VENDOR_STATUSES.has(body.status as VendorStatus) ? body.status : 'Active'
      ) as VendorStatus;

      if (!name || !category || !contactEmail) {
        res.status(400).json({ error: 'Vendor name, category, and contact email are required.' });
        return;
      }
      if (!Number.isFinite(leadTimeDays) || leadTimeDays <= 0) {
        res.status(400).json({ error: 'Lead time must be a positive number of days.' });
        return;
      }

      const store = readStore();
      const code = nextSequenceNumber(
        store.vendors.map((v) => v.code),
        'VND',
        1190,
      );
      const vendor: Vendor = {
        id: `vnd-${Date.now()}`,
        code,
        name,
        category,
        specialization: typeof body.specialization === 'string' ? body.specialization.trim() : undefined,
        contactName: contactName || 'Account Desk',
        contactEmail,
        phone: typeof body.phone === 'string' ? body.phone.trim() : undefined,
        gstin: typeof body.gstin === 'string' ? body.gstin.trim().toUpperCase() : undefined,
        pan: typeof body.pan === 'string' ? body.pan.trim().toUpperCase() : undefined,
        address: typeof body.address === 'string' ? body.address.trim() : undefined,
        paymentTerms,
        leadTimeDays,
        onTimeRate: 95.0,
        qualityScore: 95.0,
        activeContracts: 0,
        ytdSpend: 0,
        status,
        country,
        bankName: typeof body.bankName === 'string' ? body.bankName.trim() : undefined,
        accountNumber: typeof body.accountNumber === 'string' ? body.accountNumber.trim() : undefined,
        ifscCode: typeof body.ifscCode === 'string' ? body.ifscCode.trim().toUpperCase() : undefined,
        documents: sanitizeAttachments(body.documents),
      };

      store.vendors.unshift(vendor);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: `Onboarded supplier ${vendor.name}`,
        target: vendor.code,
        category: 'vendor',
      });
      pushAudit(store, req.authUser!, 'Vendor', vendor.code, 'Onboarded Vendor', undefined, `${vendor.name} (${vendor.status})`);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json(vendor);
    },
  );

  app.put(
    '/api/vendors/:id',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const vendor = store.vendors.find((v) => v.id === req.params.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      if (typeof body.name === 'string' && body.name.trim()) vendor.name = body.name.trim();
      if (typeof body.category === 'string' && body.category.trim()) vendor.category = body.category.trim();
      if (typeof body.specialization === 'string') vendor.specialization = body.specialization.trim();
      if (typeof body.contactName === 'string') vendor.contactName = body.contactName.trim();
      if (typeof body.contactEmail === 'string' && body.contactEmail.trim()) vendor.contactEmail = body.contactEmail.trim();
      if (typeof body.phone === 'string') vendor.phone = body.phone.trim();
      if (typeof body.gstin === 'string') vendor.gstin = body.gstin.trim().toUpperCase();
      if (typeof body.pan === 'string') vendor.pan = body.pan.trim().toUpperCase();
      if (typeof body.address === 'string') vendor.address = body.address.trim();
      if (typeof body.paymentTerms === 'string' && body.paymentTerms.trim()) vendor.paymentTerms = body.paymentTerms.trim();
      if (typeof body.country === 'string' && body.country.trim()) vendor.country = body.country.trim();
      if (body.leadTimeDays !== undefined && Number(body.leadTimeDays) > 0) {
        vendor.leadTimeDays = Number(body.leadTimeDays);
      }
      if (VALID_VENDOR_STATUSES.has(body.status as VendorStatus)) {
        vendor.status = body.status as VendorStatus;
      }
      if (typeof body.bankName === 'string') vendor.bankName = body.bankName.trim();
      if (typeof body.accountNumber === 'string' && !body.accountNumber.includes('••••')) {
        vendor.accountNumber = body.accountNumber.trim();
      }
      if (typeof body.ifscCode === 'string') vendor.ifscCode = body.ifscCode.trim().toUpperCase();
      if (Array.isArray(body.documents)) vendor.documents = sanitizeAttachments(body.documents);

      pushAudit(store, req.authUser!, 'Vendor', vendor.code, 'Updated Vendor Profile', undefined, vendor.name);
      writeStore(store);
      res.json(vendor);
    },
  );

  app.patch(
    '/api/vendors/:id/status',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const vendor = store.vendors.find((v) => v.id === req.params.id);
      if (!vendor) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      const nextStatus = (req.body as Record<string, unknown>).status as VendorStatus;
      if (!VALID_VENDOR_STATUSES.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid vendor status.' });
        return;
      }
      const prev = vendor.status;
      vendor.status = nextStatus;
      pushAudit(store, req.authUser!, 'Vendor', vendor.code, 'Changed Vendor Status', prev, nextStatus);
      writeStore(store);
      res.json(vendor);
    },
  );

  app.delete(
    '/api/vendors/:id',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const idx = store.vendors.findIndex((v) => v.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      const vendor = store.vendors[idx];
      const hasOrders = store.purchaseOrders.some((p) => p.vendorId === vendor.id && p.status !== 'Cancelled');
      const hasContracts = store.contracts.some((c) => c.vendorId === vendor.id && c.status !== 'Terminated');
      if (hasOrders || hasContracts) {
        res.status(400).json({
          error: `Cannot delete ${vendor.name} while open POs or active contracts exist. Suspend or blacklist instead.`,
        });
        return;
      }
      store.vendors.splice(idx, 1);
      pushAudit(store, req.authUser!, 'Vendor', vendor.code, 'Deleted Vendor', vendor.name, 'Removed');
      writeStore(store);
      res.json({ deleted: true });
    },
  );

  // Smart Quotation Comparison Persistence & Awarding
  app.post(
    '/api/quotations',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        const rawQuotes = Array.isArray(body.quotes) ? body.quotes : [];
        if (!title || rawQuotes.length < 2) {
          res.status(400).json({ error: 'Provide an RFQ title and at least two vendor bids.' });
          return;
        }
        const store = readStore();
        const scoredBids = scoreQuoteBids(
          rawQuotes.map((entry, idx) => {
            const q = entry as Record<string, unknown>;
            return {
              id: String(q.id || `qbid-${Date.now()}-${idx}`),
              vendorId: typeof q.vendorId === 'string' ? q.vendorId : undefined,
              vendorName: String(q.vendorName ?? '').trim() || `Supplier ${idx + 1}`,
              unitPrice: Number(q.unitPrice) || 0,
              quantity: Math.max(1, Number(q.quantity) || 1),
              discountAmount: Math.max(0, Number(q.discountAmount) || 0),
              gstRate: Number(q.gstRate ?? 18),
              shippingCost: Math.max(0, Number(q.shippingCost) || 0),
              deliveryDays: Math.max(1, Number(q.deliveryDays) || 7),
              warranty: String(q.warranty ?? '12 Months Standard').trim(),
              qualityScore: Math.min(100, Math.max(1, Number(q.qualityScore ?? 90))),
              paymentTerms: String(q.paymentTerms ?? 'Net 30').trim(),
              notes: String(q.notes ?? '').trim(),
              attachment: q.attachment ? sanitizeAttachments([q.attachment])[0] : undefined,
            };
          }),
        );

        const rfqNumber = nextSequenceNumber(
          store.quotations.map((q) => q.rfqNumber),
          'RFQ-2026',
          119,
        );
        const linkedReq =
          typeof body.requisitionId === 'string'
            ? store.requisitions.find((r) => r.id === body.requisitionId)
            : undefined;

        const comparison: QuotationComparison = {
          id: `rfq-${Date.now()}`,
          rfqNumber,
          title,
          requisitionId: linkedReq?.id,
          requisitionNumber: linkedReq?.prNumber,
          createdAt: new Date().toISOString(),
          createdBy: req.authUser!.fullName,
          status: 'Evaluated',
          quotes: scoredBids,
        };

        store.quotations.unshift(comparison);
        pushAudit(
          store,
          req.authUser!,
          'Quotation',
          comparison.rfqNumber,
          'Created Quote Comparison',
          undefined,
          `${scoredBids.length} vendor bids scored`,
        );
        writeStore(store);
        res.status(201).json(comparison);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save quote comparison.' });
      }
    },
  );

  app.patch(
    '/api/quotations/:id/select',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const rfq = store.quotations.find((q) => q.id === req.params.id);
      if (!rfq) {
        res.status(404).json({ error: 'Quotation comparison not found.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const selectedVendorName = String(body.selectedVendorName ?? '').trim();
      const selectionReason = String(body.selectionReason ?? '').trim();
      if (!selectedVendorName || !selectionReason) {
        res.status(400).json({ error: 'Select the winning vendor and enter a selection justification.' });
        return;
      }
      rfq.selectedVendorName = selectedVendorName;
      rfq.selectionReason = selectionReason;
      rfq.status = 'Awarded';
      rfq.awardedAt = new Date().toISOString();
      rfq.awardedBy = req.authUser!.fullName;

      pushAudit(
        store,
        req.authUser!,
        'Quotation',
        rfq.rfqNumber,
        'Awarded Vendor Quotation',
        undefined,
        `${selectedVendorName}: ${selectionReason}`,
      );
      pushNotification(store, {
        title: `Vendor Selected: ${rfq.rfqNumber}`,
        message: `${selectedVendorName} selected for "${rfq.title}" (${selectionReason}).`,
        category: 'requisition',
        targetRoles: ['Admin', 'Buyer', 'Approver'],
        relatedCode: rfq.rfqNumber,
      });
      writeStore(store);
      res.json(rfq);
    },
  );

  // Contracts & SLA Management
  app.post(
    '/api/contracts',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const vendorId = typeof body.vendorId === 'string' ? body.vendorId : '';
      const annualValue = Number(body.annualValue);
      const startDate =
        typeof body.startDate === 'string' && body.startDate.trim()
          ? body.startDate.trim()
          : new Date().toISOString().slice(0, 10);
      const endDate =
        typeof body.endDate === 'string' && body.endDate.trim()
          ? body.endDate.trim()
          : new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      const sla =
        typeof body.slaUptimeOrDelivery === 'string' && body.slaUptimeOrDelivery.trim()
          ? body.slaUptimeOrDelivery.trim()
          : '95% on-time delivery SLA';
      const deliveryConditions =
        typeof body.deliveryConditions === 'string' && body.deliveryConditions.trim()
          ? body.deliveryConditions.trim()
          : 'Standard FOR delivery with inspection sign-off';

      const store = readStore();
      const vendor = store.vendors.find((v) => v.id === vendorId);
      if (!title || !vendor) {
        res.status(400).json({ error: 'Contract title and valid vendor are required.' });
        return;
      }
      if (!Number.isFinite(annualValue) || annualValue <= 0) {
        res.status(400).json({ error: 'Annual contract value must be positive.' });
        return;
      }

      const contractNumber = nextSequenceNumber(
        store.contracts.map((c) => c.contractNumber),
        'MSA-2026',
        21,
      );

      const contract: VendorContract = {
        id: `cnt-${Date.now()}`,
        contractNumber,
        title,
        vendorId: vendor.id,
        vendorName: vendor.name,
        category: vendor.category,
        annualValue: roundCurrency(annualValue),
        startDate,
        endDate,
        autoRenew: Boolean(body.autoRenew),
        slaUptimeOrDelivery: sla,
        deliveryConditions,
        paymentTerms: vendor.paymentTerms,
        status: 'Active',
        documents: sanitizeAttachments(body.documents),
      };

      vendor.activeContracts += 1;
      store.contracts.unshift(contract);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: `Executed rate contract with ${vendor.name}`,
        target: contract.contractNumber,
        category: 'contract',
      });
      pushAudit(store, req.authUser!, 'Contract', contract.contractNumber, 'Created Contract', undefined, `₹${contract.annualValue}`);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json(contract);
    },
  );

  app.patch(
    '/api/contracts/:id/action',
    requireAuth,
    requireRoles('Admin', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const contract = store.contracts.find((c) => c.id === req.params.id);
      if (!contract) {
        res.status(404).json({ error: 'Contract not found.' });
        return;
      }
      const action = String((req.body as Record<string, unknown>).action ?? '');
      const prevStatus = contract.status;
      if (action === 'renew') {
        const nextEnd = new Date(contract.endDate);
        if (Number.isNaN(nextEnd.getTime())) {
          contract.endDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
        } else {
          nextEnd.setFullYear(nextEnd.getFullYear() + 1);
          contract.endDate = nextEnd.toISOString().slice(0, 10);
        }
        contract.status = 'Active';
      } else if (action === 'terminate') {
        contract.status = 'Terminated';
        contract.autoRenew = false;
      } else {
        res.status(400).json({ error: 'Unsupported contract action.' });
        return;
      }

      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: action === 'renew' ? 'Renewed vendor contract (+12m)' : 'Terminated vendor contract',
        target: contract.contractNumber,
        category: 'contract',
      });
      pushAudit(store, req.authUser!, 'Contract', contract.contractNumber, `Contract ${action}`, prevStatus, contract.status);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);
      res.json(contract);
    },
  );

  // Finance Budget Adjustment
  app.patch(
    '/api/budgets/:id',
    requireAuth,
    requireRoles('Admin', 'Finance', 'Approver'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const budget = store.budgets.find((b) => b.id === req.params.id);
      if (!budget) {
        res.status(404).json({ error: 'Department budget not found.' });
        return;
      }
      const allocatedAnnual = Number((req.body as Record<string, unknown>).allocatedAnnual);
      if (!Number.isFinite(allocatedAnnual) || allocatedAnnual <= 0) {
        res.status(400).json({ error: 'Allocated budget must be a positive amount in INR.' });
        return;
      }
      const prevCap = budget.allocatedAnnual;
      budget.allocatedAnnual = roundCurrency(allocatedAnnual);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: `Updated annual budget allocation for ${budget.department}`,
        target: budget.costCenter,
        category: 'po',
      });
      pushAudit(
        store,
        req.authUser!,
        'Budget',
        budget.costCenter,
        'Adjusted Annual Budget',
        `₹${prevCap}`,
        `₹${budget.allocatedAnnual}`,
      );
      store.activities = store.activities.slice(0, 25);
      writeStore(store);
      res.json(budget);
    },
  );

  // Inventory & Goods Receipt (GRN) Management
  app.post(
    '/api/inventory',
    requireAuth,
    requireRoles('Admin', 'Inventory', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Record<string, unknown>;
      const sku = String(body.sku ?? '').trim().toUpperCase();
      const name = String(body.name ?? '').trim();
      const category = String(body.category ?? 'General').trim();
      const unit = String(body.unit ?? 'Unit').trim();
      const stockQuantity = Math.max(0, Number(body.stockQuantity ?? 0));
      const reorderLevel = Math.max(0, Number(body.reorderLevel ?? 5));
      const unitPrice = Math.max(0, Number(body.unitPrice ?? 0));
      const warehouseLocation = String(body.warehouseLocation ?? 'Pune Main Store').trim();

      if (!sku || !name) {
        res.status(400).json({ error: 'SKU code and item name are required.' });
        return;
      }

      const store = readStore();
      if (store.inventory.some((i) => i.sku.toLowerCase() === sku.toLowerCase())) {
        res.status(400).json({ error: `Inventory SKU ${sku} already exists.` });
        return;
      }

      const item: InventoryItem = {
        id: `inv-${Date.now()}`,
        sku,
        name,
        category,
        unit,
        stockQuantity,
        reorderLevel,
        unitPrice: roundCurrency(unitPrice),
        warehouseLocation,
        lastUpdatedAt: new Date().toISOString(),
      };

      store.inventory.unshift(item);
      pushAudit(store, req.authUser!, 'Inventory', item.sku, 'Added Inventory SKU', undefined, `${item.stockQuantity} ${item.unit}`);
      writeStore(store);
      res.status(201).json(item);
    },
  );

  app.patch(
    '/api/inventory/:id',
    requireAuth,
    requireRoles('Admin', 'Inventory'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const item = store.inventory.find((i) => i.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Inventory item not found.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const prevQty = item.stockQuantity;
      if (body.stockQuantity !== undefined) {
        const qty = Number(body.stockQuantity);
        if (!Number.isFinite(qty) || qty < 0) {
          res.status(400).json({ error: 'Stock quantity cannot be negative.' });
          return;
        }
        item.stockQuantity = qty;
      }
      if (body.reorderLevel !== undefined) {
        item.reorderLevel = Math.max(0, Number(body.reorderLevel) || 0);
      }
      if (typeof body.warehouseLocation === 'string' && body.warehouseLocation.trim()) {
        item.warehouseLocation = body.warehouseLocation.trim();
      }
      item.lastUpdatedAt = new Date().toISOString();

      if (item.stockQuantity <= item.reorderLevel) {
        pushNotification(store, {
          title: `Low Stock Alert: ${item.sku}`,
          message: `${item.name} stock (${item.stockQuantity} ${item.unit}) is at or below reorder level (${item.reorderLevel}).`,
          category: 'inventory',
          targetRoles: ['Admin', 'Inventory', 'Buyer'],
          relatedCode: item.sku,
        });
      }

      pushAudit(store, req.authUser!, 'Inventory', item.sku, 'Adjusted Stock Level', String(prevQty), String(item.stockQuantity));
      writeStore(store);
      res.json(item);
    },
  );

  app.post(
    '/api/goods-receipts',
    requireAuth,
    requireRoles('Admin', 'Inventory', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const body = req.body as Record<string, unknown>;
      const poId = String(body.poId ?? '');
      const po = store.purchaseOrders.find((p) => p.id === poId);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      if (po.status === 'Cancelled') {
        res.status(400).json({ error: 'Cannot record GRN for a cancelled PO.' });
        return;
      }

      const inspectionStatus = (['Passed', 'Partial', 'Failed'].includes(String(body.inspectionStatus))
        ? String(body.inspectionStatus)
        : 'Passed') as GoodsReceipt['inspectionStatus'];
      const notes = String(body.notes ?? '').trim();
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'Provide received quantities for at least one PO line item.' });
        return;
      }

      const grnItems = rawItems
        .map((entry) => {
          const item = entry as Record<string, unknown>;
          const poItem = po.items.find((li) => li.id === String(item.lineItemId ?? ''));
          if (!poItem) return null;
          const receivedQty = Math.max(0, Number(item.receivedQuantity ?? 0));
          const rejectedQty = Math.max(0, Math.min(receivedQty, Number(item.rejectedQuantity ?? 0)));
          const acceptedQty = Math.max(0, receivedQty - rejectedQty);
          return { poItem, receivedQty, acceptedQty, rejectedQty };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (grnItems.length === 0 || grnItems.every((g) => g.receivedQty === 0)) {
        res.status(400).json({ error: 'Enter received quantity greater than 0 for at least one line item.' });
        return;
      }

      for (const entry of grnItems) {
        const currentRec = entry.poItem.receivedQuantity ?? 0;
        const nextRec = Math.min(entry.poItem.quantity, currentRec + entry.acceptedQty);
        entry.poItem.receivedQuantity = nextRec;

        // Auto-increment Inventory stock for accepted quantity
        if (entry.acceptedQty > 0) {
          const inv = store.inventory.find(
            (i) => i.sku.toLowerCase() === entry.poItem.sku.toLowerCase(),
          );
          if (inv) {
            inv.stockQuantity += entry.acceptedQty;
            inv.lastUpdatedAt = new Date().toISOString();
          } else {
            store.inventory.unshift({
              id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              sku: entry.poItem.sku,
              name: entry.poItem.description,
              category: entry.poItem.category,
              unit: entry.poItem.unit,
              stockQuantity: entry.acceptedQty,
              reorderLevel: 5,
              unitPrice: entry.poItem.unitPrice,
              warehouseLocation: 'Receiving Bay B',
              lastUpdatedAt: new Date().toISOString(),
            });
          }
        }
      }

      const totalOrdered = po.items.reduce((s, i) => s + i.quantity, 0);
      const totalReceived = po.items.reduce((s, i) => s + (i.receivedQuantity ?? 0), 0);
      po.status = totalReceived >= totalOrdered ? 'Received' : 'Partially Received';
      if (po.matchStatus === 'Pending Receipt') {
        po.matchStatus = totalReceived >= totalOrdered ? 'Partial Match' : 'Partial Match';
      }

      const grnNumber = nextSequenceNumber(
        store.goodsReceipts.map((g) => g.grnNumber),
        'GRN-2026',
        418,
      );
      const now = new Date().toISOString();
      const grn: GoodsReceipt = {
        id: `grn-${Date.now()}`,
        grnNumber,
        poId: po.id,
        poNumber: po.poNumber,
        vendorId: po.vendorId,
        vendorName: po.vendorName,
        receivedDate: now.slice(0, 10),
        receivedBy: `${req.authUser!.fullName} (${req.authUser!.role})`,
        inspectionStatus,
        notes: notes || `Inspection ${inspectionStatus}`,
        items: grnItems.map((g) => ({
          lineItemId: g.poItem.id,
          sku: g.poItem.sku,
          description: g.poItem.description,
          orderedQuantity: g.poItem.quantity,
          receivedQuantity: g.receivedQty,
          acceptedQuantity: g.acceptedQty,
          rejectedQuantity: g.rejectedQty,
        })),
      };

      store.goodsReceipts.unshift(grn);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: now,
        actor: req.authUser!.fullName,
        action: `Recorded ${grn.grnNumber} (${inspectionStatus}) & updated stock`,
        target: po.poNumber,
        category: 'inventory',
      });
      pushAudit(store, req.authUser!, 'GoodsReceipt', grn.grnNumber, 'Recorded Goods Receipt', po.poNumber, inspectionStatus);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json({ grn, po });
    },
  );

  // Invoices & Payments Management
  app.post(
    '/api/invoices',
    requireAuth,
    requireRoles('Admin', 'Finance', 'Buyer'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const body = req.body as Record<string, unknown>;
      const invoiceNumber = String(body.invoiceNumber ?? '').trim();
      const poId = String(body.poId ?? '');
      const grnNumber = typeof body.grnNumber === 'string' && body.grnNumber.trim() ? body.grnNumber.trim() : undefined;
      const subtotalAmount = Number(body.subtotalAmount);
      const gstAmount = Number(body.gstAmount ?? roundCurrency(subtotalAmount * GST_RATE));
      const dueDate =
        typeof body.dueDate === 'string' && body.dueDate.trim()
          ? body.dueDate.trim()
          : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

      const po = store.purchaseOrders.find((p) => p.id === poId);
      if (!po) {
        res.status(404).json({ error: 'Select a valid Purchase Order.' });
        return;
      }
      if (po.status === 'Cancelled') {
        res.status(400).json({ error: 'Cannot record an invoice against a cancelled PO.' });
        return;
      }
      if (!invoiceNumber || !Number.isFinite(subtotalAmount) || subtotalAmount <= 0) {
        res.status(400).json({ error: 'Valid invoice number and positive taxable amount are required.' });
        return;
      }

      const totalAmount = roundCurrency(subtotalAmount + (Number.isFinite(gstAmount) ? gstAmount : 0));
      const totalOrdered = po.items.reduce((s, i) => s + i.quantity, 0);
      const totalReceived = po.items.reduce((s, i) => s + (i.receivedQuantity ?? 0), 0);
      const variance = Math.abs(totalAmount - po.totalAmount);

      let matchStatus: VendorInvoice['matchStatus'] = 'Partial Match';
      let discrepancyNote: string | undefined;

      if (variance > 50) {
        matchStatus = 'Discrepancy';
        discrepancyNote = `Invoice ₹${totalAmount.toLocaleString('en-IN')} differs from PO ₹${po.totalAmount.toLocaleString('en-IN')} by ₹${variance.toLocaleString('en-IN')}.`;
      } else if (totalReceived >= totalOrdered && totalOrdered > 0) {
        matchStatus = '3-Way Matched';
      } else if (totalReceived === 0) {
        matchStatus = 'Pending Receipt';
        discrepancyNote = 'Goods Receipt (GRN) not yet recorded.';
      }

      const prevInvoiced = po.invoicedAmount;
      po.invoicedAmount = totalAmount;
      po.invoiceReference = invoiceNumber;
      po.matchStatus = matchStatus;
      if (matchStatus === '3-Way Matched') {
        po.status = 'Invoiced';
      }

      const budget = store.budgets.find((b) => b.department === po.department);
      if (budget) {
        budget.invoicedSpend = roundCurrency(Math.max(0, budget.invoicedSpend + (totalAmount - prevInvoiced)));
      }

      const invoice: VendorInvoice = {
        id: `inv-doc-${Date.now()}`,
        invoiceNumber,
        poId: po.id,
        poNumber: po.poNumber,
        grnNumber,
        vendorId: po.vendorId,
        vendorName: po.vendorName,
        department: po.department,
        invoiceDate: new Date().toISOString().slice(0, 10),
        dueDate,
        subtotalAmount: roundCurrency(subtotalAmount),
        gstAmount: roundCurrency(gstAmount),
        totalAmount,
        paidAmount: 0,
        matchStatus,
        discrepancyNote,
        paymentStatus: 'Unpaid',
        attachment: body.attachment ? sanitizeAttachments([body.attachment])[0] : undefined,
        payments: [],
      };

      store.invoices.unshift(invoice);
      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: `Logged invoice ${invoiceNumber} (${matchStatus})`,
        target: po.poNumber,
        category: 'invoice',
      });
      pushAudit(store, req.authUser!, 'Invoice', invoice.invoiceNumber, 'Recorded Vendor Invoice', po.poNumber, `${matchStatus} · ₹${totalAmount}`);

      if (matchStatus === 'Discrepancy') {
        pushNotification(store, {
          title: `Invoice Discrepancy Flagged: ${invoice.invoiceNumber}`,
          message: discrepancyNote ?? `Variance detected on ${po.poNumber}.`,
          category: 'invoice',
          targetRoles: ['Admin', 'Finance'],
          relatedCode: invoice.invoiceNumber,
        });
      }

      store.activities = store.activities.slice(0, 25);
      writeStore(store);
      res.status(201).json(invoice);
    },
  );

  app.post(
    '/api/invoices/:id/payments',
    requireAuth,
    requireRoles('Admin', 'Finance'),
    (req: AuthenticatedRequest, res: Response) => {
      const store = readStore();
      const invoice = store.invoices.find((i) => i.id === req.params.id);
      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const amount = Number(body.amount);
      const method = (['NEFT', 'RTGS', 'IMPS', 'Cheque', 'UPI Corporate'].includes(String(body.method))
        ? String(body.method)
        : 'NEFT') as PaymentRecord['method'];
      const reference = String(body.reference ?? '').trim();
      const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;

      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'Payment amount must be greater than zero.' });
        return;
      }
      if (!reference) {
        res.status(400).json({ error: 'UTR / payment reference number is required.' });
        return;
      }
      const remaining = roundCurrency(invoice.totalAmount - invoice.paidAmount);
      if (amount > remaining + 1) {
        res.status(400).json({
          error: `Payment ₹${amount.toLocaleString('en-IN')} exceeds remaining invoice balance of ₹${remaining.toLocaleString('en-IN')}.`,
        });
        return;
      }

      const payment: PaymentRecord = {
        id: `pay-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        amount: roundCurrency(amount),
        method,
        reference,
        recordedBy: req.authUser!.fullName,
        notes,
      };

      invoice.payments.unshift(payment);
      invoice.paidAmount = roundCurrency(Math.min(invoice.totalAmount, invoice.paidAmount + amount));
      invoice.paymentStatus =
        invoice.paidAmount >= invoice.totalAmount - 1 ? 'Paid' : 'Partially Paid';

      if (invoice.paymentStatus === 'Paid' && invoice.matchStatus === 'Discrepancy') {
        invoice.matchStatus = '3-Way Matched';
      }

      store.activities.unshift({
        id: `act-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        action: `Recorded ${method} payment ₹${amount.toLocaleString('en-IN')}`,
        target: invoice.invoiceNumber,
        category: 'invoice',
      });
      pushAudit(store, req.authUser!, 'Payment', reference, 'Recorded Vendor Payment', invoice.invoiceNumber, `₹${amount} (${invoice.paymentStatus})`);
      store.activities = store.activities.slice(0, 25);
      writeStore(store);

      res.status(201).json(invoice);
    },
  );

  // Gemini AI Endpoints
  app.post('/api/ai/draft-requisition', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length < 8) {
        res.status(400).json({ error: 'Describe what you need to purchase (at least 8 characters).' });
        return;
      }
      const store = readStore();
      const draft = await generateRequisitionDraft(
        prompt,
        store.vendors.map((v) => v.name),
        store.budgets.map((b) => b.department),
      );
      res.json(draft);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to draft requisition.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/compare-quotes', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const rfqSummary = typeof body.rfqSummary === 'string' ? body.rfqSummary.trim() : '';
      const rawQuotes = body.quotes;
      if (!rfqSummary) {
        res.status(400).json({ error: 'Provide an RFQ scope summary.' });
        return;
      }
      if (!Array.isArray(rawQuotes) || rawQuotes.length < 2) {
        res.status(400).json({ error: 'Provide at least two vendor quotes to compare.' });
        return;
      }

      const quotes = rawQuotes.map((q) => {
        const entry = q as Record<string, unknown>;
        return {
          vendorName: String(entry.vendorName ?? '').trim() || 'Supplier',
          quotedSubtotal: Number(entry.quotedSubtotal) || 0,
          shippingCost: Number(entry.shippingCost) || 0,
          leadTimeDays: Number(entry.leadTimeDays) || 1,
          paymentTerms: String(entry.paymentTerms ?? 'Net 30'),
          notes: String(entry.notes ?? ''),
        };
      });

      const evaluation = await evaluateVendorQuotes(rfqSummary, quotes);
      res.json(evaluation);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to evaluate quotes.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/spend-insights', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const store = readStore();
      const insights = await generateSpendInsights(store);
      res.json(insights);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate spend insights.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/forecast', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const store = readStore();
      const forecast = await generateDemandForecast(store);
      res.json(forecast);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate procurement forecast.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Enter a question for the procurement assistant.' });
        return;
      }
      const history = Array.isArray(body.history) ? (body.history as AiChatMessage[]) : [];
      const store = readStore();
      const reply = await chatProcurementAssistant(message, history, store);
      res.json({ reply });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reach AI assistant.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Procure running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
