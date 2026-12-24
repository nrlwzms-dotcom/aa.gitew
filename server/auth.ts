import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import db from './db.ts';
import type { RoleCode } from '../src/types/apwts.ts';

const TOKEN_SECRET = process.env.SESSION_SECRET || 'apwts-firm-secret-key-2026-secure';

export interface AuthUser {
  id: number;
  staff_id: string;
  full_name: string;
  email: string;
  position: string;
  role_code: RoleCode;
  role_name: string;
  account_status: string;
  must_change_password: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signToken(userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now() }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof parsed.uid === 'number') return parsed.uid;
    return null;
  } catch {
    return null;
  }
}

export function getUserById(userId: number): AuthUser | null {
  const row = db
    .prepare(
      `
      SELECT u.id, u.staff_id, u.full_name, u.email, u.position, u.account_status,
             u.must_change_password,
             r.code as role_code, r.name as role_name
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
    `
    )
    .get(userId) as (Omit<AuthUser, 'must_change_password'> & { must_change_password: number }) | undefined;
  if (!row) return null;
  return {
    ...row,
    must_change_password: Boolean(row.must_change_password),
  };
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.apwts_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const queryToken = req.query?.token;
  if (typeof queryToken === 'string' && queryToken.length > 0) {
    return queryToken;
  }
  return null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const userId = verifyToken(token);
  if (!userId) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = getUserById(userId);
  if (!user || user.account_status !== 'Active') {
    res.status(403).json({ error: 'User account is inactive or unavailable.' });
    return;
  }
  const reqPath = req.originalUrl.split('?')[0];
  const allowedWhilePendingPasswordChange = [
    '/api/auth/me',
    '/api/auth/logout',
    '/api/auth/change-password',
  ];
  if (user.must_change_password && !allowedWhilePendingPasswordChange.includes(reqPath)) {
    res.status(403).json({
      error: 'You must change your initial password before entering the system.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(allowedRoles: RoleCode[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role_code)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
