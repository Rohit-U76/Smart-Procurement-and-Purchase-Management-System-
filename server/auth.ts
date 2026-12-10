import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUser, UserRole, UserSessionInfo } from '../src/types/procurement.ts';

interface StoredUserRecord extends AuthUser {
  passwordHash: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, string[]> = {
  Admin: [
    'users.manage',
    'rules.manage',
    'requisitions.create',
    'requisitions.approve',
    'po.issue',
    'po.cancel',
    'vendors.manage',
    'contracts.manage',
    'budgets.manage',
    'inventory.manage',
    'audit.view',
  ],
  Buyer: [
    'requisitions.create',
    'requisitions.approve.l2',
    'po.issue',
    'po.cancel',
    'vendors.manage',
    'contracts.manage',
  ],
  Approver: [
    'requisitions.create',
    'requisitions.approve.l1',
    'approvals.delegate',
    'budgets.view',
  ],
  Finance: [
    'requisitions.approve.l3',
    'po.match',
    'invoices.verify',
    'budgets.manage',
    'audit.view',
  ],
  Inventory: [
    'requisitions.create',
    'po.receive',
    'inventory.manage',
  ],
  Requester: [
    'requisitions.create',
    'requisitions.view_own',
  ],
};

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readUsers(): StoredUserRecord[] {
  ensureDir();
  if (!fs.existsSync(USERS_FILE)) {
    return [];
  }
  const raw = fs.readFileSync(USERS_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as StoredUserRecord[];
  return parsed.map((u) => ({
    ...u,
    active: u.active !== false,
    permissions: Array.isArray(u.permissions)
      ? u.permissions
      : ROLE_DEFAULT_PERMISSIONS[u.role] ?? [],
  }));
}

function writeUsers(users: StoredUserRecord[]): void {
  ensureDir();
  const tmpFile = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(users, null, 2), 'utf-8');
  fs.renameSync(tmpFile, USERS_FILE);
}

function readSessions(): UserSessionInfo[] {
  ensureDir();
  if (!fs.existsSync(SESSIONS_FILE)) {
    return [];
  }
  const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
  return JSON.parse(raw) as UserSessionInfo[];
}

function writeSessions(sessions: UserSessionInfo[]): void {
  ensureDir();
  const tmpFile = `${SESSIONS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(sessions.slice(0, 100), null, 2), 'utf-8');
  fs.renameSync(tmpFile, SESSIONS_FILE);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function toPublicUser(record: StoredUserRecord): AuthUser {
  return {
    id: record.id,
    fullName: record.fullName,
    email: record.email,
    department: record.department,
    role: record.role,
    active: record.active !== false,
    permissions: record.permissions ?? ROLE_DEFAULT_PERMISSIONS[record.role] ?? [],
    createdAt: record.createdAt,
    lastLoginAt: record.lastLoginAt,
  };
}

export function hasAnyUsers(): boolean {
  return readUsers().length > 0;
}

export function listPublicUsers(): AuthUser[] {
  return readUsers().map(toPublicUser);
}

export function findUserById(userId: string): AuthUser | null {
  const found = readUsers().find((u) => u.id === userId);
  return found ? toPublicUser(found) : null;
}

export function createJwtToken(user: AuthUser, userAgent = 'Web Browser'): string {
  const jti = crypto.randomUUID();
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = Math.floor((Date.now() + SESSION_TTL_MS) / 1000);

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      jti,
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: nowSec,
      exp: expSec,
    }),
  ).toString('base64url');

  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(signingInput)
    .digest('base64url');

  const sessions = readSessions().filter((s) => new Date(s.expiresAt).getTime() > Date.now());
  sessions.unshift({
    jti,
    userId: user.id,
    email: user.email,
    role: user.role,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(expSec * 1000).toISOString(),
    userAgent: userAgent.slice(0, 120),
    revoked: false,
  });
  writeSessions(sessions);

  return `${signingInput}.${sig}`;
}

export function verifyJwtToken(token: string): { user: AuthUser; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const signingInput = `${header}.${payload}`;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      jti?: string;
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || !parsed.jti || parsed.exp * 1000 < Date.now()) {
      return null;
    }

    const sessions = readSessions();
    const session = sessions.find((s) => s.jti === parsed.jti);
    if (session && session.revoked) {
      return null;
    }

    const users = readUsers();
    const found = users.find((u) => u.id === parsed.sub);
    if (!found || found.active === false) {
      return null;
    }
    return { user: toPublicUser(found), jti: parsed.jti };
  } catch {
    return null;
  }
}

export function listUserSessions(userId?: string): UserSessionInfo[] {
  const sessions = readSessions();
  return userId ? sessions.filter((s) => s.userId === userId) : sessions;
}

export function revokeSession(jti: string, actorUserId: string, isAdmin: boolean): boolean {
  const sessions = readSessions();
  const target = sessions.find((s) => s.jti === jti);
  if (!target) return false;
  if (!isAdmin && target.userId !== actorUserId) {
    throw new Error('Not authorized to revoke another user session.');
  }
  target.revoked = true;
  writeSessions(sessions);
  return true;
}

export function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
  department: string;
  role: UserRole;
  userAgent?: string;
  adminCreated?: boolean;
}): { user: AuthUser; token: string } {
  const normalizedEmail = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const department = input.department.trim() || 'Engineering & R&D';

  if (!fullName || fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Enter a valid work email address.');
  }
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An account with this email already exists.');
  }

  const isFirstAccount = users.length === 0;
  // First account created becomes Admin; subsequent self-signups can pick standard non-Admin roles or Admin creates privileged accounts
  const assignedRole: UserRole = isFirstAccount
    ? 'Admin'
    : input.adminCreated
      ? input.role
      : input.role === 'Admin'
        ? 'Requester'
        : input.role;

  const now = new Date().toISOString();
  const record: StoredUserRecord = {
    id: `usr-${Date.now()}`,
    fullName,
    email: normalizedEmail,
    department,
    role: assignedRole,
    active: true,
    permissions: ROLE_DEFAULT_PERMISSIONS[assignedRole] ?? [],
    createdAt: now,
    lastLoginAt: now,
    passwordHash: hashPassword(input.password),
  };

  users.push(record);
  writeUsers(users);

  const user = toPublicUser(record);
  return { user, token: createJwtToken(user, input.userAgent) };
}

export function authenticateUser(
  email: string,
  password: string,
  userAgent?: string,
): { user: AuthUser; token: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!found || !verifyPassword(password, found.passwordHash)) {
    throw new Error('Invalid email or password.');
  }
  if (found.active === false) {
    throw new Error('This account has been deactivated. Contact an administrator.');
  }
  found.lastLoginAt = new Date().toISOString();
  writeUsers(users);

  const user = toPublicUser(found);
  return { user, token: createJwtToken(user, userAgent) };
}

export function updateUserProfile(
  userId: string,
  updates: { fullName?: string; department?: string },
): AuthUser {
  const users = readUsers();
  const found = users.find((u) => u.id === userId);
  if (!found) throw new Error('User account not found.');
  if (updates.fullName && updates.fullName.trim().length >= 2) {
    found.fullName = updates.fullName.trim();
  }
  if (updates.department && updates.department.trim()) {
    found.department = updates.department.trim();
  }
  writeUsers(users);
  return toPublicUser(found);
}

export function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): void {
  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long.');
  }
  const users = readUsers();
  const found = users.find((u) => u.id === userId);
  if (!found) throw new Error('User account not found.');
  if (!verifyPassword(currentPassword, found.passwordHash)) {
    throw new Error('Current password is incorrect.');
  }
  found.passwordHash = hashPassword(newPassword);
  writeUsers(users);
}

export function adminUpdateUser(
  targetUserId: string,
  updates: {
    role?: UserRole;
    department?: string;
    active?: boolean;
    permissions?: string[];
  },
): { previous: AuthUser; updated: AuthUser } {
  const users = readUsers();
  const found = users.find((u) => u.id === targetUserId);
  if (!found) throw new Error('User account not found.');

  const previous = toPublicUser(found);
  if (updates.role) {
    found.role = updates.role;
    found.permissions = updates.permissions ?? ROLE_DEFAULT_PERMISSIONS[updates.role] ?? [];
  } else if (updates.permissions) {
    found.permissions = updates.permissions;
  }
  if (updates.department && updates.department.trim()) {
    found.department = updates.department.trim();
  }
  if (typeof updates.active === 'boolean') {
    found.active = updates.active;
    if (!updates.active) {
      const sessions = readSessions();
      for (const s of sessions) {
        if (s.userId === targetUserId) s.revoked = true;
      }
      writeSessions(sessions);
    }
  }
  writeUsers(users);
  return { previous, updated: toPublicUser(found) };
}

export function adminResetUserPassword(targetUserId: string, newPassword: string): AuthUser {
  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long.');
  }
  const users = readUsers();
  const found = users.find((u) => u.id === targetUserId);
  if (!found) throw new Error('User account not found.');
  found.passwordHash = hashPassword(newPassword);
  writeUsers(users);

  const sessions = readSessions();
  for (const s of sessions) {
    if (s.userId === targetUserId) s.revoked = true;
  }
  writeSessions(sessions);

  return toPublicUser(found);
}
