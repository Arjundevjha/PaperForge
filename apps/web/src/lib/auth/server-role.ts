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
    matchesPrefix(normalized, '/ingestion') ||
    matchesPrefix(normalized, '/sources') ||
    matchesPrefix(normalized, '/india')
  ) {
    return { allowed: false, redirectTo: '/sg' };
  }

  return { allowed: true };
}

export function parseDevRoleCookie(rawValue: string | null | undefined): UserRole | null {
  if (process.env.NODE_ENV !== 'development' || !rawValue) {
    return null;
  }
  const normalized = rawValue.trim().toUpperCase() as UserRole;
  return VALID_DEV_ROLES.has(normalized) ? normalized : null;
}

export function buildDevSession(role: UserRole): AuthenticatedSession {
  if (role === 'ADMIN') {
    return {
      userId: 'dev-admin-01',
      email: getAdminEmail(),
      name: 'Local Admin (Dev)',
      role: 'ADMIN',
    };
  }
  if (role === 'TEACHER') {
    return {
      userId: 'dev-teacher-01',
      email: 'teacher@paperforge.local',
      name: 'Local Teacher (Dev)',
      role: 'TEACHER',
    };
  }
  return {
    userId: 'dev-candidate-01',
    email: 'candidate@paperforge.in',
    name: 'Local Candidate (Dev)',
    role: 'CANDIDATE',
  };
}

export async function lookupDbUserRole(
  userId: string,
  email?: string | null,
): Promise<string | null> {
  try {
    const admin = getSupabaseAdmin();
    if (!admin) return null;

    const { data: byId } = await admin
      .from('users')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    if (byId && typeof byId.role === 'string') {
      return byId.role;
    }

    if (email) {
      const { data: byEmail } = await admin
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

async function readDevRoleFromRequestOrCookies(request?: CookieLikeRequest): Promise<UserRole | null> {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  let rawCookie: string | undefined;
  if (request?.cookies?.get) {
    rawCookie = request.cookies.get('paperforge_dev_role')?.value;
  } else if (request?.headers?.get) {
    rawCookie = readCookieFromHeader(request.headers.get('cookie'), 'paperforge_dev_role');
  } else {
    try {
      const { cookies } = await import('next/headers');
      const store = await cookies();
      rawCookie = store.get('paperforge_dev_role')?.value;
    } catch {
      rawCookie = undefined;
    }
  }

  return parseDevRoleCookie(rawCookie);
}

/**
 * Resolves the authenticated session for Server Components and Route Handlers.
 * Supports `paperforge_dev_role` in `NODE_ENV === 'development'`, and otherwise
 * validates the Supabase Auth session + server-side `users` table role.
 */
export async function getAuthenticatedSession(
  request?: CookieLikeRequest,
): Promise<AuthenticatedSession | null> {
  const devRole = await readDevRoleFromRequestOrCookies(request);
  if (devRole) {
    return buildDevSession(devRole);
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

    const dbRole = await lookupDbUserRole(user.id, user.email);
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
