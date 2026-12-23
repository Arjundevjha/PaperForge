'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, LogOut, RefreshCw } from 'lucide-react';
import type { CompetitiveOverviewStats } from '@paperforge/competitive';
import { useAuth } from '../../components/auth/AuthProvider';

interface AdminOverviewData {
  sg: {
    totalSources: number;
    totalQuestions: number;
    totalWorksheets: number;
    pendingReviews: number;
    subjectsCount: number;
  };
  india: CompetitiveOverviewStats;
}

export default function UnifiedAdminDashboardPage() {
  const router = useRouter();
  const { user, role, isLoading: authLoading, signOut } = useAuth();
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    } else if (!authLoading && user && role !== 'ADMIN') {
      router.replace(role === 'CANDIDATE' ? '/india/ctet' : '/sg');
    }
  }, [authLoading, user, role, router]);

  const fetchOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Unable to load platform overview.');
        return;
      }
      setOverview({ sg: json.sg, india: json.india });
    } catch {
      setError('Network error while loading platform overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user && role === 'ADMIN') {
      fetchOverview();
    }
  }, [authLoading, user, role, fetchOverview]);

  if (authLoading || !user || role !== 'ADMIN') {
    return (
      <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-[#4b5563]">
          <RefreshCw size={16} className="animate-spin" />
          <span>Verifying administrator session...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex flex-col">
      <header className="bg-[#ffffff] border-b border-[#e5e7eb]">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-base font-semibold tracking-tight text-[#111827]">
              PaperForge
            </span>
            <span className="text-[#d1d5db]">/</span>
            <span className="text-sm font-medium text-[#4b5563]">Admin Console</span>
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-xs text-[#6b7280] font-mono">
              {user.email}
            </span>
            <button
              type="button"
              onClick={fetchOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-[#ffffff] border border-[#d1d5db] rounded-md hover:bg-[#f9fafb] disabled:opacity-50 transition-colors"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push('/login');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] hover:text-[#111827] transition-colors"
            >
              <LogOut size={13} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 space-y-8">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
            Cross-Region Operations Overview
          </h1>
          <p className="text-sm text-[#4b5563]">
            Unified status across Singapore GCE A-Level educator archives and India CTET candidate practice.
          </p>
        </div>

        {error && (
          <div className="bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Singapore GCE A-Level Region */}
          <section className="bg-[#ffffff] border border-[#e5e7eb] rounded-lg p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#f3f4f6]">
                <div>
                  <h2 className="text-lg font-semibold text-[#111827]">
                    Singapore — GCE A-Level
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Junior College question bank, topical worksheets, and review queue
                  </p>
                </div>
                <span className="text-xs font-mono text-[#374151] bg-[#f3f4f6] px-2 py-0.5 rounded">
                  SG
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-4 tabular-nums">
                <div className="border-l-2 border-[#e5e7eb] pl-3">
                  <dt className="text-xs text-[#6b7280]">Questions Indexed</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.sg.totalQuestions.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#e5e7eb] pl-3">
                  <dt className="text-xs text-[#6b7280]">Source Papers</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.sg.totalSources.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#e5e7eb] pl-3">
                  <dt className="text-xs text-[#6b7280]">Compiled Worksheets</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.sg.totalWorksheets.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#e5e7eb] pl-3">
                  <dt className="text-xs text-[#6b7280]">Pending Reviews</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.sg.pendingReviews.toLocaleString() : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="pt-4 border-t border-[#f3f4f6] flex flex-wrap items-center gap-3">
              <Link
                href="/sg"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#ffffff] bg-[#111827] hover:bg-[#1f2937] rounded-md transition-colors"
              >
                <span>Teacher Resource Hub</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/sg/dashboard"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-[#ffffff] border border-[#d1d5db] hover:bg-[#f9fafb] rounded-md transition-colors"
              >
                <span>SG Dashboard</span>
              </Link>
              <Link
                href="/sg/review"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4b5563] hover:text-[#111827] transition-colors"
              >
                <span>Review Queue</span>
              </Link>
            </div>
          </section>

          {/* India Competitive Exams (CTET) Region */}
          <section className="bg-[#ffffff] border border-[#e5e7eb] rounded-lg p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#f3f4f6]">
                <div>
                  <h2 className="text-lg font-semibold text-[#111827]">
                    India — Competitive Exams (CTET)
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Paper I &amp; Paper II CBT mocks, topical PYQs, and mistake analytics
                  </p>
                </div>
                <span className="text-xs font-mono text-[#1d4ed8] bg-[#eff6ff] px-2 py-0.5 rounded">
                  IN
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-4 tabular-nums">
                <div className="border-l-2 border-[#dbeafe] pl-3">
                  <dt className="text-xs text-[#6b7280]">Published Questions</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.india.publishedQuestions.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#dbeafe] pl-3">
                  <dt className="text-xs text-[#6b7280]">Published Papers</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.india.publishedPapers.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#dbeafe] pl-3">
                  <dt className="text-xs text-[#6b7280]">Candidate Attempts</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview ? overview.india.totalAttempts.toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="border-l-2 border-[#dbeafe] pl-3">
                  <dt className="text-xs text-[#6b7280]">Paper 1 / Paper 2 Qs</dt>
                  <dd className="text-2xl font-semibold text-[#111827] mt-0.5">
                    {overview
                      ? `${overview.india.questionsByPaper.PAPER_1} / ${overview.india.questionsByPaper.PAPER_2}`
                      : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="pt-4 border-t border-[#f3f4f6] flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard/india"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#ffffff] bg-[#1d4ed8] hover:bg-[#1e40af] rounded-md transition-colors"
              >
                <span>CTET Admin Console</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/india/ctet"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-[#ffffff] border border-[#d1d5db] hover:bg-[#f9fafb] rounded-md transition-colors"
              >
                <span>Candidate Workspace</span>
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
