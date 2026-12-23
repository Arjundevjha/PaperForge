import { ALLOWED_ADMIN_EMAIL, type UserRole } from '@paperforge/shared';
import { getSupabaseAdmin } from '../supabase/admin';

export interface AuthenticatedSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface RouteAccessDecision {
  allowed: boolean;
  redirectTo?: string;
}

type CookieLikeRequest = {
  cookies?: {
    get(name: string): { value: string } | undefined;
  };
  headers?: Headers;
};

const VALID_DEV_ROLES = new Set<UserRole>(['ADMIN', 'TEACHER', 'CANDIDATE']);

function getAdminEmail(): string {
  return (process.env.ADMIN_DEFAULT_EMAIL || ALLOWED_ADMIN_EMAIL).trim().toLowerCase();
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getDefaultHomeForRole(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return '/dashboard';
    case 'TEACHER':
      return '/sg';
    case 'CANDIDATE':
      return '/india/ctet';
  }
}

/**
 * Pure server-side role resolution.
 * Never trusts client-mutable user_metadata.role to grant ADMIN or TEACHER.
 * - ADMIN: only when email matches ADMIN_DEFAULT_EMAIL (or ALLOWED_ADMIN_EMAIL).
 * - TEACHER: only when the server-side `users` table row grants TEACHER (or ADMIN).
 * - Otherwise defaults to CANDIDATE.
 */
export function resolveTrustedRole(
  email: string | null | undefined,
  dbRole: string | null | undefined,
  _metadataRole?: string | null,
): UserRole {
  const normalizedEmail = email?.trim().toLowerCase() ?? '';
  if (normalizedEmail && normalizedEmail === getAdminEmail()) {
    return 'ADMIN';
  }

  const normalizedDbRole = dbRole?.trim().toUpperCase();
  if (normalizedDbRole === 'TEACHER' || normalizedDbRole === 'ADMIN') {
    return 'TEACHER';
  }

  return 'CANDIDATE';
}

/**
 * Pure route access policy used by middleware and route guards.
 */
export function canAccessRoute(role: UserRole, pathname: string): RouteAccessDecision {
  const normalized = normalizePathname(pathname);

  if (role === 'ADMIN') {
    return { allowed: true };
  }

  if (role === 'CANDIDATE') {
    if (
      matchesPrefix(normalized, '/india') ||
      matchesPrefix(normalized, '/auth') ||
      matchesPrefix(normalized, '/api/competitive')
    ) {
      return { allowed: true };
    }
    return { allowed: false, redirectTo: '/india/ctet' };
  }

  // TEACHER role
  if (
    matchesPrefix(normalized, '/dashboard') ||
    matchesPrefix(normalized, '/admin') ||
    matchesPrefix(normalized, '/review') ||
    matchesPrefix(normalized, '/sg/review') ||
    matchesPrefix(normalized, '/ingestion') ||
    matchesPrefix(normalized, '/sources') ||
    matchesPrefix(normalized, '/sg/sources') ||
    matchesPrefix(normalized, '/india') ||
    matchesPrefix(normalized, '/api/competitive') ||
    matchesPrefix(normalized, '/api/admin')
  ) {
    return { allowed: false, redirectTo: '/sg' };
  }

  return { allowed: true };
}

function isDevSessionEnv(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
}

export function parseDevRoleCookie(rawValue: string | null | undefined): UserRole | null {
  if (!isDevSessionEnv() || !rawValue) {
    return null;
  }
  const normalized = rawValue.trim().toUpperCase() as UserRole;
  return VALID_DEV_ROLES.has(normalized) ? normalized : null;
}

function buildDevSession(role: UserRole, customUserId?: string): AuthenticatedSession {
  const safeUserId = customUserId?.trim() || undefined;
  if (role === 'ADMIN') {
    return {
      userId: safeUserId ?? 'dev-admin-01',
      email: getAdminEmail(),
      name: 'Local Admin (Dev)',
      role: 'ADMIN',
    };
  }
  if (role === 'TEACHER') {
    return {
      userId: safeUserId ?? 'dev-teacher-01',
      email: 'teacher@paperforge.local',
      name: 'Local Teacher (Dev)',
      role: 'TEACHER',
    };
  }
  return {
    userId: safeUserId ?? 'dev-candidate-01',
    email: 'candidate@paperforge.in',
    name: 'Local Candidate (Dev)',
    role: 'CANDIDATE',
  };
}

type RoleLookupClient = {
  from(table: string): any;
};

export async function lookupDbUserRole(
  userId: string,
  email?: string | null,
  fallbackClient?: RoleLookupClient | null,
): Promise<string | null> {
  try {
    const client = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? (getSupabaseAdmin() ?? fallbackClient)
      : fallbackClient;
    if (!client) return null;

    const { data: byId } = await client
      .from('users')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    if (byId && typeof byId.role === 'string') {
      return byId.role;
    }

    if (email) {
      const { data: byEmail } = await client
        .from('users')
        .select('role')
        .ilike('email', email.trim())
        .maybeSingle();

      if (byEmail && typeof byEmail.role === 'string') {
        return byEmail.role;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function readCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return undefined;
}

async function readDevSessionFromRequestOrCookies(
  request?: CookieLikeRequest,
): Promise<AuthenticatedSession | null> {
  if (!isDevSessionEnv()) {
    return null;
  }

  let rawRole: string | undefined;
  let rawUserId: string | undefined;
  if (request?.cookies?.get) {
    rawRole = request.cookies.get('paperforge_dev_role')?.value;
    rawUserId = request.cookies.get('paperforge_dev_user_id')?.value;
  } else if (request?.headers?.get) {
    const cookieHeader = request.headers.get('cookie');
    rawRole = readCookieFromHeader(cookieHeader, 'paperforge_dev_role');
    rawUserId = readCookieFromHeader(cookieHeader, 'paperforge_dev_user_id');
  } else {
    try {
      const { cookies } = await import('next/headers');
      const store = await cookies();
      rawRole = store.get('paperforge_dev_role')?.value;
      rawUserId = store.get('paperforge_dev_user_id')?.value;
    } catch {
      rawRole = undefined;
      rawUserId = undefined;
    }
  }

  const devRole = parseDevRoleCookie(rawRole);
  return devRole ? buildDevSession(devRole, rawUserId) : null;
}

/**
 * Resolves the authenticated session for Server Components and Route Handlers.
 * Supports `paperforge_dev_role` (and optional `paperforge_dev_user_id`) in
 * `development`/`test` modes, and otherwise validates the Supabase Auth session
 * + server-side `users` table role.
 */
export async function getAuthenticatedSession(
  request?: CookieLikeRequest,
): Promise<AuthenticatedSession | null> {
  const devSession = await readDevSessionFromRequestOrCookies(request);
  if (devSession) {
    return devSession;
  }

  try {
    const { createServerSupabaseClient } = await import('../supabase/server');
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return null;
    }

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const dbRole = await lookupDbUserRole(user.id, user.email, supabase);
    const role = resolveTrustedRole(user.email, dbRole, user.user_metadata?.role);

    return {
      userId: user.id,
      email: user.email || '',
      name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
      role,
    };
  } catch {
    return null;
  }
}
