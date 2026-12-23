'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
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
  { href: '/india/ctet', label: 'CTET Dashboard', matchExact: true },
  { href: '/india/ctet/practice', label: 'Topical Practice' },
  { href: '/india/ctet/progress', label: 'Progress & Analytics' },
];

function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.matchExact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function IndiaShell({ children, maxWidthClass = 'max-w-6xl' }: IndiaShellProps) {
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
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] text-[#0f172a] selection:bg-[#dbeafe] selection:text-[#1e3a8a]">
      <header className="sticky top-0 z-30 bg-[#ffffff] border-b border-[#e2e8f0]">
        <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-15 py-2.5 flex items-center justify-between gap-4`}>
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/india/ctet"
              className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#0f172a] hover:text-[#1d4ed8] transition-colors whitespace-nowrap"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0f172a] text-xs font-bold text-white">
                PF
              </span>
              <span>PaperForge India</span>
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
                        : 'text-[#475569] hover:text-[#0f172a] hover:bg-[#f1f5f9]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {isAdmin && (
                <Link
                  href="/dashboard/india"
                  className="ml-2 pl-3 border-l border-[#e2e8f0] py-1.5 pr-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0f172a] transition-colors whitespace-nowrap"
                >
                  <ShieldCheck size={14} className="text-[#1d4ed8]" />
                  <span>CTET Admin</span>
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isLoading ? (
              <div className="h-8 w-24 rounded-md bg-[#f1f5f9] animate-pulse" aria-hidden="true" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-md border border-[#e2e8f0] bg-[#ffffff] hover:bg-[#f8fafc] px-2.5 py-1.5 text-sm text-[#0f172a] transition-colors focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] focus:ring-offset-1"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#eff6ff] text-[11px] font-semibold text-[#1d4ed8]">
                    {initials || 'C'}
                  </span>
                  <span className="hidden sm:inline max-w-[140px] truncate text-xs font-medium text-[#0f172a]">
                    {displayName}
                  </span>
                  <ChevronDown size={14} className="text-[#64748b]" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-56 rounded-lg border border-[#e2e8f0] bg-[#ffffff] shadow-md py-1.5 z-40"
                  >
                    <div className="px-3.5 py-2 border-b border-[#e2e8f0]">
                      <p className="text-xs font-semibold text-[#0f172a] truncate">{displayName}</p>
                      <p className="text-[11px] text-[#64748b] truncate">{user.email}</p>
                    </div>
                    {isAdmin && (
                      <>
                        <Link
                          href="/dashboard/india"
                          role="menuitem"
                          onClick={() => setMenuOpen(false)}
                          className="block px-3.5 py-2 text-xs font-medium text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                        >
                          CTET Admin Console
                        </Link>
                        <Link
                          href="/dashboard"
                          role="menuitem"
                          onClick={() => setMenuOpen(false)}
                          className="block px-3.5 py-2 text-xs font-medium text-[#334155] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                        >
                          Cross-Region Admin
                        </Link>
                      </>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={handleSignOut}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#be123c] hover:bg-[#fff1f2] flex items-center gap-2 disabled:opacity-50"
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
          className="md:hidden border-t border-[#e2e8f0] bg-[#f8fafc] px-4 py-2 flex items-center gap-1 overflow-x-auto"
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
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/dashboard/india"
              className="px-3 py-1.5 rounded-md text-xs font-medium text-[#1d4ed8] whitespace-nowrap"
            >
              CTET Admin
            </Link>
          )}
        </nav>
      </header>

      <main className={`flex-1 w-full ${maxWidthClass} mx-auto px-4 sm:px-6 py-7`}>
        {children}
      </main>

      <footer className="border-t border-[#e2e8f0] bg-[#ffffff]">
        <div
          className={`${maxWidthClass} mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#64748b]`}
        >
          <span>CBSE CTET Paper I (Classes I–V) &amp; Paper II (Classes VI–VIII)</span>
          <div className="flex items-center gap-4">
            <Link href="/india" className="hover:text-[#0f172a] transition-colors">
              Exam Directory
            </Link>
            <Link href="/india/ctet/practice" className="hover:text-[#0f172a] transition-colors">
              Topical Practice
            </Link>
            <Link href="/india/ctet/progress" className="hover:text-[#0f172a] transition-colors">
              Progress
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
