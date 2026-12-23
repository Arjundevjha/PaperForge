'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, BookOpen, ChevronDown, LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { PaperForgeMark } from '../brand/PaperForgeMark';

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
    <div className="min-h-screen flex flex-col bg-[#F7F6F2] text-[#18181B] selection:bg-[#CCFBF1] selection:text-[#115E59] overflow-x-clip">
      <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E5E2DA]">
        <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/india/ctet"
              className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#18181B] hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0"
            >
              <PaperForgeMark size={26} />
              <span>PaperForge</span>
              <span className="hidden sm:inline text-xs font-medium text-[#71717A] border-l border-[#E5E2DA] pl-2.5">
                CTET
              </span>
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
                        ? 'bg-[#F0FDFA] text-[#0F766E]'
                        : 'text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F3EE]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {isAdmin && (
                <Link
                  href="/dashboard/india"
                  className="ml-2 pl-3 border-l border-[#E5E2DA] py-1.5 pr-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#52525B] hover:text-[#18181B] transition-colors whitespace-nowrap"
                >
                  <ShieldCheck size={14} className="text-[#0F766E]" />
                  <span>CTET Admin</span>
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isLoading ? (
              <div className="h-8 w-20 rounded-md bg-[#F4F3EE] animate-pulse" aria-hidden="true" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-md border border-[#E5E2DA] bg-[#FFFFFF] hover:bg-[#F7F6F2] px-2.5 py-1.5 min-h-[38px] text-sm text-[#18181B] transition-colors focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-1"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[11px] font-semibold text-[#0F766E]">
                    {initials || 'C'}
                  </span>
                  <span className="hidden sm:inline max-w-[140px] truncate text-xs font-medium text-[#18181B]">
                    {displayName}
                  </span>
                  <ChevronDown size={14} className="text-[#71717A]" />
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
                className="px-3.5 py-2 rounded-md bg-[#0F766E] hover:bg-[#115E59] text-xs font-medium text-white transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className={`flex-1 w-full ${maxWidthClass} mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-24 md:pb-10`}>
        {children}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (Android / iOS thumb-friendly) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFFFF]/95 backdrop-blur border-t border-[#E5E2DA] px-2 py-1.5 grid grid-cols-3 gap-1"
      >
        {[
          { href: '/india/ctet', label: 'Dashboard', icon: LayoutDashboard, matchExact: true },
          { href: '/india/ctet/practice', label: 'Practice', icon: BookOpen },
          { href: '/india/ctet/progress', label: 'Progress', icon: BarChart3 },
        ].map((item) => {
          const active = isNavActive(pathname, item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`min-h-[48px] rounded-md flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-[#F0FDFA] text-[#0F766E]'
                  : 'text-[#52525B] active:bg-[#F4F3EE]'
              }`}
            >
              <Icon size={18} strokeWidth={active ? 2.25 : 1.75} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <footer className="hidden md:block border-t border-[#E5E2DA] bg-[#FFFFFF]">
        <div
          className={`${maxWidthClass} mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#71717A]`}
        >
          <span>CBSE CTET Paper I (Classes I–V) &amp; Paper II (Classes VI–VIII)</span>
          <div className="flex items-center gap-4">
            <Link href="/india" className="hover:text-[#18181B] transition-colors">
              Exam Directory
            </Link>
            <Link href="/india/ctet/practice" className="hover:text-[#18181B] transition-colors">
              Topical Practice
            </Link>
            <Link href="/india/ctet/progress" className="hover:text-[#18181B] transition-colors">
              Progress
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
