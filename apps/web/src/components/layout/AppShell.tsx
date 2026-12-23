'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Layers,
  CheckSquare,
  FileArchive,
  BookOpen,
  BarChart3,
  ChevronDown,
  UserCheck,
  Shield,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { SubjectId, SUBJECT_METADATA } from '@paperforge/shared';
import { useAuth } from '../auth/AuthProvider';

export interface AppShellProps {
  children: React.ReactNode;
  activeSubject: SubjectId;
  onSubjectChange: (subject: SubjectId) => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  activeSubject,
  onSubjectChange,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const { user, role, isAdmin, signOut, isLoading } = useAuth();
  const [subjectMenuOpen, setSubjectMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingReviewCount, setPendingReviewCount] = useState<number>(0);

  // Enforce authentication redirect
  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/login');
    }
  }, [isLoading, user, router]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  // Dynamically fetch pending review queue count
  useEffect(() => {
    if (!isAdmin) return;
    const fetchPendingReviews = async () => {
      try {
        const res = await fetch('/api/review?status=PENDING');
        const data = await res.json();
        if (data.success && typeof data.count === 'number') {
          setPendingReviewCount(data.count);
        }
      } catch {
        // ignore network error
      }
    };
    const timer = setTimeout(() => {
      fetchPendingReviews();
    }, 300);
    return () => clearTimeout(timer);
  }, [pathname, isAdmin]);

  // Global Keyboard Shortcuts (Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSubjectMenuOpen(false);
        setUserMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const navItems = [
    { label: 'Teacher Resource Hub', href: '/sg', icon: FileSpreadsheet },
    { label: 'SG Dashboard', href: '/sg/dashboard', icon: LayoutDashboard },
    { label: 'Question Bank', href: '/sg/questions', icon: Layers },
    { label: 'Syllabus Analytics', href: '/sg/analytics', icon: BarChart3 },
    ...(isAdmin
      ? [
          {
            label: 'Review Queue',
            href: '/sg/review',
            icon: CheckSquare,
            badge: pendingReviewCount > 0 ? String(pendingReviewCount) : undefined,
          },
          { label: 'Sources & Ingestion', href: '/sg/sources', icon: FileArchive },
        ]
      : []),
    { label: 'Syllabus Explorer', href: '/sg/syllabus', icon: BookOpen },
    ...(isAdmin
      ? [{ label: 'Admin Console', href: '/dashboard', icon: Shield }]
      : []),
  ];

  const currentMeta = SUBJECT_METADATA[activeSubject];

  if (isLoading) {
    return (
      <div className="flex h-screen w-full bg-chassis text-[#dee2f1] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-primary-cyan border-t-transparent animate-spin" />
          <p className="text-xs text-[#94a3b8]">Verifying authentication session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const sidebarContent = (
    <>
      <div>
        {/* Brand Header with PaperForge Mark SVG */}
        <div className="h-14 flex items-center justify-between px-4 border-b border-border-subdued">
          <div className="flex items-center gap-2.5">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="28" height="28" className="flex-shrink-0" aria-hidden="true">
              <rect width="40" height="40" rx="6" fill="#111827"/>
              <path d="M11 9H23L29 15V31H11V9Z" stroke="#00E5FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="#0c131d"/>
              <path d="M23 9V15H29" stroke="#00E5FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M16 19H24" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round"/>
              <path d="M16 23H24" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round"/>
              <path d="M16 27H21" stroke="#00E5FF" strokeWidth="1.8" strokeLinecap="round"/>
              <circle cx="28" cy="28" r="3" fill="#00E5FF"/>
            </svg>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm text-[#f1f5f9] tracking-tight">PaperForge</span>
                <span className="text-[10px] font-mono px-1 py-0.5 rounded bg-surface-2 text-primary-cyan border border-primary-cyan/30">H2</span>
              </div>
              <p className="text-[11px] text-[#94a3b8]">GCE A-Level</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden p-1 rounded text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-surface-2"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center justify-between px-3 py-2 rounded text-xs transition-colors ${
                  isActive
                    ? 'bg-surface-2 text-primary-cyan font-medium border-l-2 border-primary-cyan'
                    : 'text-[#94a3b8] hover:bg-surface-2 hover:text-[#f1f5f9]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon size={15} className={isActive ? 'text-primary-cyan' : 'text-[#94a3b8]'} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    aria-label={`${item.badge} pending review items`}
                    className="text-[10px] font-mono tabular-nums bg-status-warning/20 text-status-warning border border-status-warning/40 px-1.5 py-0.5 rounded-full"
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Restrained Hairline Footer */}
      <div className="px-4 py-3 border-t border-border-subdued text-[11px] text-[#64748b]">
        <div className="text-[#94a3b8] font-medium">Singapore GCE A-Level</div>
        <div>SEAB Syllabi</div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen w-full bg-chassis text-[#dee2f1] overflow-hidden">
      {/* Desktop Persistent Left Sidebar */}
      <aside className="no-print hidden md:flex w-60 flex-shrink-0 bg-surface-1 border-r border-border-subdued flex-col justify-between z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-surface-1 border-r border-border-subdued flex flex-col justify-between z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Sticky Top Header */}
        <header className="no-print h-14 bg-surface-1 border-b border-border-subdued flex items-center justify-between px-4 sm:px-6 z-10">
          <div className="flex items-center gap-3">
            {/* Mobile Drawer Toggle */}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="md:hidden p-1.5 rounded border border-border-subdued bg-surface-2 text-[#cbd5e1] hover:text-[#f1f5f9]"
            >
              <Menu size={16} />
            </button>

            {/* Subject Switcher */}
            <div className="relative">
              <button
                onClick={() => setSubjectMenuOpen(!subjectMenuOpen)}
                aria-haspopup="listbox"
                aria-expanded={subjectMenuOpen}
                aria-label="Select A-Level Subject"
                className="flex items-center gap-2 px-3 py-1.5 rounded bg-surface-2 border border-border-active hover:border-primary-cyan text-xs font-medium text-[#f1f5f9] transition-colors"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: currentMeta.themeColor }}
                />
                <span>{currentMeta.name}</span>
                <span className="font-mono text-[#94a3b8]">[{currentMeta.syllabusCode}]</span>
                <ChevronDown size={14} className="text-[#94a3b8]" />
              </button>

              {subjectMenuOpen && (
                <div
                  role="listbox"
                  aria-label="A-Level Subjects"
                  className="absolute left-0 mt-1 w-56 bg-surface-2 border border-border-active rounded shadow-xl py-1 z-50"
                >
                  {(Object.keys(SUBJECT_METADATA) as SubjectId[]).map((subjId) => {
                    const meta = SUBJECT_METADATA[subjId];
                    const isSelected = subjId === activeSubject;
                    return (
                      <button
                        key={subjId}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSubjectChange(subjId);
                          setSubjectMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-surface-3 transition-colors ${
                          isSelected ? 'text-primary-cyan font-semibold' : 'text-[#dee2f1]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: meta.themeColor }}
                          />
                          <span>{meta.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-[#94a3b8]">[{meta.syllabusCode}]</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Header Account Menu */}
          <div className="flex items-center gap-4">
            <div className="relative pl-2">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                aria-haspopup="true"
                aria-expanded={userMenuOpen}
                aria-label="User profile and account settings"
                className="flex items-center gap-2.5 p-1 rounded hover:bg-surface-2 transition-colors text-left"
              >
                <div className="w-8 h-8 rounded-full bg-surface-2 border border-primary-cyan/40 flex items-center justify-center text-primary-cyan">
                  <UserCheck size={16} />
                </div>
                <div className="hidden sm:block text-right">
                  <div className="flex items-center gap-1.5 justify-end">
                    <span className="text-xs font-medium text-[#f1f5f9]">{user.name}</span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                        role === 'ADMIN'
                          ? 'bg-status-approved/20 text-status-approved border border-status-approved/30 font-bold'
                          : 'bg-azure/20 text-azure border border-azure/30 font-bold'
                      }`}
                    >
                      {role}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#94a3b8]">{user.email}</div>
                </div>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-surface-2 border border-border-active rounded-lg shadow-xl p-2 z-50 space-y-2">
                  <div className="p-2 border-b border-border-subdued">
                    <div className="text-xs font-semibold text-[#f1f5f9]">{user.name}</div>
                    <div className="text-[11px] font-mono text-[#94a3b8]">{user.email}</div>
                    <div className="mt-1 inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-surface-1 border border-border-subdued text-primary-cyan">
                      Role: {role}
                    </div>
                  </div>

                  <div className="pt-1 flex flex-col gap-1">
                    <button
                      onClick={async () => {
                        await signOut();
                        setUserMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-status-error/10 text-xs text-status-error transition-colors text-left"
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dynamic Content Viewport */}
        <main className="flex-1 overflow-y-auto bg-chassis">
          {children}
        </main>
      </div>
    </div>
  );
};
