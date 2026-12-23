import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  canAccessRoute,
  getDefaultHomeForRole,
  lookupDbUserRole,
  parseDevRoleCookie,
  resolveTrustedRole,
} from '../auth/server-role';

function isIndiaPath(pathname: string): boolean {
  return pathname === '/india' || pathname.startsWith('/india/');
}

function getLoginPathFor(pathname: string): string {
  return isIndiaPath(pathname) ? '/india/login' : '/login';
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const isAuthRoute =
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/india/login' ||
    pathname.startsWith('/india/login/') ||
    pathname.startsWith('/auth');
  const isApiRoute = pathname.startsWith('/api');
  const isRootRoute = pathname === '/';

  const devRole = parseDevRoleCookie(request.cookies.get('paperforge_dev_role')?.value);

  // In development mode, allow offline testing with explicit dev role cookie
  if (devRole) {
    if (pathname === '/login' || pathname === '/india/login' || isRootRoute) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = getDefaultHomeForRole(devRole);
      redirectUrl.search = '';
      return NextResponse.redirect(redirectUrl);
    }

    if (!isApiRoute && !isAuthRoute) {
      const access = canAccessRoute(devRole, pathname);
      if (!access.allowed && access.redirectTo) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = access.redirectTo;
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }
    }

    return supabaseResponse;
  }

  // If Supabase is not configured, redirect protected/root pages to their respective login
  if (!url || !anonKey) {
    if (!isAuthRoute && !isApiRoute) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = isRootRoute ? '/india/login' : getLoginPathFor(pathname);
      redirectUrl.search = '';
      redirectUrl.searchParams.set('error', 'supabase_not_configured');
      if (!isRootRoute) {
        redirectUrl.searchParams.set('redirectTo', pathname);
      }
      return NextResponse.redirect(redirectUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (!isAuthRoute && !isApiRoute) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = isRootRoute ? '/india/login' : getLoginPathFor(pathname);
      redirectUrl.search = '';
      if (!isRootRoute) {
        redirectUrl.searchParams.set('redirectTo', pathname);
      }
      return NextResponse.redirect(redirectUrl);
    }
    return supabaseResponse;
  }

  const dbRole = await lookupDbUserRole(user.id, user.email, supabase);
  const role = resolveTrustedRole(user.email, dbRole, user.user_metadata?.role);

  if (pathname === '/login' || pathname === '/india/login' || isRootRoute) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = getDefaultHomeForRole(role);
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  if (!isApiRoute && !isAuthRoute) {
    const access = canAccessRoute(role, pathname);
    if (!access.allowed && access.redirectTo) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = access.redirectTo;
      redirectUrl.search = '';
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}
