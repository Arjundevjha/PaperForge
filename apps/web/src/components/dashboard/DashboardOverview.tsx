'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, ArrowRight } from 'lucide-react';
import {
  SourceDocument,
  ReviewItem,
  Worksheet,
  Question,
  SubjectId,
  SUBJECT_METADATA,
  SINGAPORE_SCHOOLS,
  SingaporeSchoolCode,
} from '@paperforge/shared';

export interface DashboardOverviewProps {
  sources: SourceDocument[];
  questions: Question[];
  worksheets: Worksheet[];
  reviewItems: ReviewItem[];
  onRefresh?: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  READY: 'text-status-approved border-status-approved/30 bg-status-approved/10',
  REVIEW_REQUIRED: 'text-status-warning border-status-warning/30 bg-status-warning/10',
  FAILED: 'text-status-error border-status-error/30 bg-status-error/10',
};

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  sources,
  questions,
  worksheets,
  reviewItems,
  onRefresh,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const pendingReview = useMemo(
    () => reviewItems.filter((r) => r.status === 'PENDING').length,
    [reviewItems]
  );

  const subjectDistribution = useMemo(() => {
    const counts = new Map<SubjectId, { total: number; ready: number; flagged: number }>();
    for (const key of Object.keys(SUBJECT_METADATA) as SubjectId[]) {
      counts.set(key, { total: 0, ready: 0, flagged: 0 });
    }
    for (const q of questions) {
      const entry = counts.get(q.subject);
      if (!entry) continue;
      entry.total += 1;
      if (q.status === 'READY' || q.status === 'PUBLISHED') entry.ready += 1;
      if (q.status === 'FLAGGED') entry.flagged += 1;
    }
    return (Object.keys(SUBJECT_METADATA) as SubjectId[]).map((id) => ({
      meta: SUBJECT_METADATA[id],
      ...(counts.get(id) ?? { total: 0, ready: 0, flagged: 0 }),
    }));
  }, [questions]);

  const schoolDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of questions) {
      const code = q.provenance?.school;
      if (!code) continue;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([code, count]) => ({
        code,
        name: SINGAPORE_SCHOOLS[code as SingaporeSchoolCode]?.name ?? code,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [questions]);

  const sourceStatusSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sources) {
      counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [sources]);

  const readyQuestionCount = useMemo(
    () => questions.filter((q) => q.status === 'READY' || q.status === 'PUBLISHED').length,
    [questions]
  );

  const flaggedQuestionCount = useMemo(
    () => questions.filter((q) => q.status === 'FLAGGED').length,
    [questions]
  );

  const handleTriggerSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSyncNotice({ type: 'error', text: data.error || 'Failed to synchronize sources.' });
      } else {
        setSyncNotice({
          type: 'ok',
          text: `Synchronized ${data.count ?? sources.length} sources and ${data.totalQuestions ?? questions.length} questions.`,
        });
        if (onRefresh) onRefresh();
      }
    } catch {
      setSyncNotice({ type: 'error', text: 'Network error while synchronizing sources.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border-subdued pb-5">
        <div>
          <h1 className="text-xl font-semibold text-[#f1f5f9] tracking-tight">
            Singapore GCE A-Level Overview
          </h1>
          <p className="text-xs text-[#94a3b8] mt-1">
            Live inventory of ingested Junior College papers, classified questions, and review items.
          </p>
        </div>

        <button
          onClick={handleTriggerSync}
          disabled={syncing}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-primary-cyan hover:bg-primary-hover text-[#090e18] text-xs font-semibold transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
          <span>{syncing ? 'Syncing Sources...' : 'Trigger Reprocess'}</span>
        </button>
      </div>

      {syncNotice && (
        <div
          className={`px-3.5 py-2.5 rounded border text-xs ${
            syncNotice.type === 'ok'
              ? 'bg-status-approved/10 border-status-approved/30 text-status-approved'
              : 'bg-status-error/10 border-status-error/30 text-status-error'
          }`}
        >
          {syncNotice.text}
        </div>
      )}

      {/* 4-Cell Hairline Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-border-subdued border border-border-subdued rounded-lg overflow-hidden">
        <div className="p-4 bg-surface-1">
          <div className="text-xs text-[#94a3b8]">Sources</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#f1f5f9]">
            {sources.length.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#64748b]">
            {sources.length === 1 ? '1 paper ingested' : `${sources.length.toLocaleString()} papers ingested`}
          </div>
        </div>

        <div className="p-4 bg-surface-1">
          <div className="text-xs text-[#94a3b8]">Questions</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#f1f5f9]">
            {questions.length.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#64748b] tabular-nums">
            {readyQuestionCount.toLocaleString()} ready{flaggedQuestionCount > 0 ? ` · ${flaggedQuestionCount.toLocaleString()} flagged` : ''}
          </div>
        </div>

        <div className="p-4 bg-surface-1">
          <div className="text-xs text-[#94a3b8]">Worksheets</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#f1f5f9]">
            {worksheets.length.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#64748b]">
            Compiled practice sets
          </div>
        </div>

        <div className="p-4 bg-surface-1">
          <div className="text-xs text-[#94a3b8]">Pending Review</div>
          <div
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              pendingReview > 0 ? 'text-status-warning' : 'text-[#f1f5f9]'
            }`}
          >
            {pendingReview.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#64748b]">
            {pendingReview > 0 ? 'Awaiting tutor verification' : 'Queue clear'}
          </div>
        </div>
      </div>

      {/* Main Content Grid: Subject & School Distribution + Source Processing Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Subject & School Distribution */}
        <section className="lg:col-span-7 rounded-lg bg-surface-1 border border-border-subdued overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-subdued flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#f1f5f9]">
              Subject &amp; School Distribution
            </h2>
            <Link
              href="/sg/analytics"
              className="inline-flex items-center gap-1 text-xs text-primary-cyan hover:underline underline-offset-4"
            >
              <span>Syllabus Analytics</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {/* Subject Breakdown Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2/60 border-b border-border-subdued text-[#94a3b8]">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Syllabus</th>
                  <th className="py-2.5 px-4 font-medium text-right">Questions</th>
                  <th className="py-2.5 px-5 font-medium text-right">Ready</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subdued">
                {subjectDistribution.map(({ meta, total, ready }) => (
                  <tr key={meta.id} className="hover:bg-surface-2/40 transition-colors">
                    <td className="py-2.5 px-5 text-[#f1f5f9] font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ backgroundColor: meta.themeColor }}
                        />
                        {meta.name}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#94a3b8]">
                      {meta.syllabusCode}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#f1f5f9]">
                      {total.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-right text-[#94a3b8]">
                      {ready.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Top Schools Breakdown */}
          <div className="px-5 py-4 border-t border-border-subdued">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-[#cbd5e1]">
                Top Contributing Schools
              </h3>
              <span className="text-[11px] text-[#64748b] tabular-nums">
                {schoolDistribution.length > 0
                  ? `Showing top ${schoolDistribution.length}`
                  : 'No school provenance yet'}
              </span>
            </div>

            {schoolDistribution.length === 0 ? (
              <p className="text-xs text-[#64748b]">
                Ingest source papers to populate school-level question counts.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {schoolDistribution.map((school) => (
                  <div
                    key={school.code}
                    className="px-3 py-2 rounded bg-surface-2/50 border border-border-subdued flex items-baseline justify-between gap-2"
                  >
                    <span className="text-xs text-[#dee2f1] truncate" title={school.name}>
                      {school.code}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-primary-cyan">
                      {school.count.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Source Processing Status */}
        <section className="lg:col-span-5 rounded-lg bg-surface-1 border border-border-subdued flex flex-col justify-between">
          <div>
            <div className="px-5 py-3.5 border-b border-border-subdued flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#f1f5f9]">
                Source Processing Status
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#94a3b8]">
                {sources.length.toLocaleString()} total
              </span>
            </div>

            {sourceStatusSummary.length === 0 ? (
              <div className="p-5 text-xs text-[#64748b]">
                No source documents ingested yet. Upload question papers and marking schemes in Sources &amp; Ingestion.
              </div>
            ) : (
              <div className="divide-y divide-border-subdued">
                {sourceStatusSummary.map(([status, count]) => {
                  const badgeClass =
                    STATUS_STYLE[status] ||
                    'text-[#cbd5e1] border-border-subdued bg-surface-2';
                  return (
                    <div
                      key={status}
                      className="px-5 py-3 flex items-center justify-between text-xs"
                    >
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] ${badgeClass}`}
                      >
                        {status}
                      </span>
                      <span className="font-mono tabular-nums text-[#f1f5f9]">
                        {count.toLocaleString()} {count === 1 ? 'paper' : 'papers'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direct Navigation Links */}
          <div className="px-5 py-3.5 border-t border-border-subdued bg-surface-2/30 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <Link
              href="/sg/sources"
              className="text-primary-cyan hover:underline underline-offset-4"
            >
              Manage Sources →
            </Link>
            <Link
              href="/sg/review"
              className="text-[#cbd5e1] hover:text-[#f1f5f9] hover:underline underline-offset-4"
            >
              Review Queue →
            </Link>
            <Link
              href="/sg/analytics"
              className="text-[#cbd5e1] hover:text-[#f1f5f9] hover:underline underline-offset-4"
            >
              Coverage Analytics →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
