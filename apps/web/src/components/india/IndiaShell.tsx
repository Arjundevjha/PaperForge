'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LogOut } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

export interface IndiaShellProps {
  children: React.ReactNode;
  maxWidthClass?: string;
}

interface NavItem {
  href: string;
  label: string;
  matchExact?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { href: '/india/ctet', label: 'CTET Hub', matchExact: true },
  { href: '/india/ctet/practice', label: 'Topical Practice' },
  { href: '/india/ctet/progress', label: 'Progress' },
];

function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.matchExact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function IndiaShell({ children, maxWidthClass = 'max-w-5xl' }: IndiaShellProps) {
  const pathname = usePathname() || '/india';
  const { user, isAdmin, isLoading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setMenuOpen(false);
    }
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'Candidate';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen flex flex-col bg-[#fafaf8] text-[#111827] selection:bg-[#dbeafe] selection:text-[#1e3a8a]">
      <header className="sticky top-0 z-30 bg-[#ffffff] border-b border-[#e5e7eb]">
        <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4`}>
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/india"
              className="text-[15px] font-semibold tracking-tight text-[#111827] hover:text-[#1d4ed8] transition-colors whitespace-nowrap"
            >
              PaperForge India
            </Link>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
              {PRIMARY_NAV.map((item) => {
                const active = isNavActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#eff6ff] text-[#1d4ed8]'
                        : 'text-[#4b5563] hover:text-[#111827] hover:bg-[#f3f4f6]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {isAdmin && (
                <Link
                  href="/dashboard"
                  className="ml-1 pl-3 border-l border-[#e5e7eb] py-1.5 pr-2 text-sm font-medium text-[#4b5563] hover:text-[#111827] transition-colors whitespace-nowrap"
                >
                  Admin Dashboard
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isLoading ? (
              <div className="h-8 w-24 rounded-md bg-[#f3f4f6] animate-pulse" aria-hidden="true" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-md border border-[#e5e7eb] bg-[#ffffff] hover:bg-[#f9fafb] px-2.5 py-1.5 text-sm text-[#111827] transition-colors focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] focus:ring-offset-1"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#eff6ff] text-[11px] font-semibold text-[#1d4ed8]">
                    {initials || 'C'}
                  </span>
                  <span className="hidden sm:inline max-w-[140px] truncate text-xs font-medium text-[#111827]">
                    {displayName}
                  </span>
                  <ChevronDown size={14} className="text-[#6b7280]" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-56 rounded-lg border border-[#e5e7eb] bg-[#ffffff] shadow-sm py-1.5 z-40"
                  >
                    <div className="px-3.5 py-2 border-b border-[#e5e7eb]">
                      <p className="text-xs font-semibold text-[#111827] truncate">{displayName}</p>
                      <p className="text-[11px] text-[#6b7280] truncate">{user.email}</p>
                    </div>
                    {isAdmin && (
                      <Link
                        href="/dashboard"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block px-3.5 py-2 text-xs font-medium text-[#374151] hover:bg-[#f9fafb] hover:text-[#111827]"
                      >
                        Admin Dashboard
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={handleSignOut}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#b91c1c] hover:bg-[#fef2f2] flex items-center gap-2 disabled:opacity-50"
                    >
                      <LogOut size={13} />
                      <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/india/login"
                className="px-3 py-1.5 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#e5e7eb] bg-[#fafaf8] px-4 py-2 flex items-center gap-1 overflow-x-auto"
        >
          {PRIMARY_NAV.map((item) => {
            const active = isNavActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#eff6ff] text-[#1d4ed8]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/dashboard"
              className="px-3 py-1.5 rounded-md text-xs font-medium text-[#4b5563] hover:text-[#111827] whitespace-nowrap"
            >
              Admin Dashboard
            </Link>
          )}
        </nav>
      </header>

      <main className={`flex-1 w-full ${maxWidthClass} mx-auto px-4 sm:px-6 py-8`}>
        {children}
      </main>

      <footer className="border-t border-[#e5e7eb] bg-[#ffffff]">
        <div
          className={`${maxWidthClass} mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6b7280]`}
        >
          <span>CBSE CTET Paper I (Classes I–V) &amp; Paper II (Classes VI–VIII)</span>
          <div className="flex items-center gap-4">
            <Link href="/india" className="hover:text-[#111827] transition-colors">
              Exam Directory
            </Link>
            <Link href="/india/ctet/progress" className="hover:text-[#111827] transition-colors">
              Progress
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
