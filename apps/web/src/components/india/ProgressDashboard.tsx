'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, RotateCcw } from 'lucide-react';
import type {
  CandidateProgressSummary,
  CompetitiveAttempt,
  CtetPaperCode,
  MistakeTag,
  ScoreTrendPoint,
} from '@paperforge/competitive';

interface ProgressApiResponse {
  success?: boolean;
  data?: CandidateProgressSummary & {
    accuracy?: number;
    attempts?: CompetitiveAttempt[];
  };
  error?: string;
}

type PaperFilter = 'ALL' | CtetPaperCode;

const SUBJECT_PAPERS: Record<string, CtetPaperCode[]> = {
  cdp: ['PAPER_1', 'PAPER_2'],
  lang1_en: ['PAPER_1', 'PAPER_2'],
  lang2_en: ['PAPER_1', 'PAPER_2'],
  math_p1: ['PAPER_1'],
  evs: ['PAPER_1'],
  math_sci_p2: ['PAPER_2'],
  social_studies: ['PAPER_2'],
};

const MISTAKE_TAG_META: Array<{ key: MistakeTag; label: string; tone: 'negative' | 'positive' }> = [
  { key: 'CONCEPT_GAP', label: 'Concept Gap', tone: 'negative' },
  { key: 'SILLY_MISTAKE', label: 'Silly Mistake', tone: 'negative' },
  { key: 'MISREAD_QUESTION', label: 'Misread Question', tone: 'negative' },
  { key: 'TIME_PRESSURE', label: 'Time Pressure', tone: 'negative' },
  { key: 'GUESSED_RIGHT', label: 'Guessed Right', tone: 'positive' },
  { key: 'SURE_SHOT', label: 'Sure Shot', tone: 'positive' },
];

const MODE_LABELS: Record<CompetitiveAttempt['mode'], string> = {
  CBT_FULL: 'Full CBT',
  CBT_SECTIONAL: 'Timed Sectional',
  TOPICAL_PRACTICE: 'Topical Drill',
  MISTAKE_RETRY: 'Mistake Retry',
};

function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function resolvePracticePaper(subjectId: string, paperFilter: PaperFilter): CtetPaperCode {
  const allowed = SUBJECT_PAPERS[subjectId];
  if (allowed && allowed.length === 1) {
    return allowed[0];
  }
  return paperFilter === 'PAPER_2' ? 'PAPER_2' : 'PAPER_1';
}

function ScoreTrendSvg({ points }: { points: ScoreTrendPoint[] }) {
  const width = 720;
  const height = 210;
  const padLeft = 40;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (index: number) => {
    if (points.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (points.length - 1)) * plotW;
  };

  const getY = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  const scorePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.percentage).toFixed(1)}`)
    .join(' ');

  const accuracyPath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.accuracyPct).toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 25, 50, 75, 100];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[480px] h-auto"
        role="img"
        aria-label="Score and accuracy trend across attempts"
      >
        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e5e7eb"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#6b7280"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <>
            <path
              d={accuracyPath}
              fill="none"
              stroke="#047857"
              strokeWidth="1.75"
              strokeDasharray="4 3"
            />
            <path
              d={scorePath}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="2.25"
            />
          </>
        )}

        {points.map((pt, idx) => {
          const cx = getX(idx);
          const cyScore = getY(pt.percentage);
          const cyAcc = getY(pt.accuracyPct);
          const showLabel =
            points.length <= 8 ||
            idx === 0 ||
            idx === points.length - 1 ||
            idx % Math.ceil(points.length / 6) === 0;

          return (
            <g key={pt.attemptId}>
              <circle cx={cx} cy={cyAcc} r="3.5" fill="#047857">
                <title>{`${pt.title}: ${pt.accuracyPct}% accuracy`}</title>
              </circle>
              <circle cx={cx} cy={cyScore} r="4" fill="#1d4ed8" stroke="#ffffff" strokeWidth="1.5">
                <title>{`${pt.title}: ${pt.score}/${pt.maxScore} (${pt.percentage}%)`}</title>
              </circle>
              {showLabel && (
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#6b7280"
                >
                  {formatDateCompact(pt.submittedAt)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex items-center justify-end gap-5 text-xs text-[#4b5563]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-[#1d4ed8]" />
          Score %
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#047857]" />
          Accuracy %
        </span>
      </div>
    </div>
  );
}

export function ProgressDashboard() {
  const router = useRouter();

  const [paperFilter, setPaperFilter] = useState<PaperFilter>('ALL');
  const [includeTopical, setIncludeTopical] = useState(false);

  const [progress, setProgress] = useState<CandidateProgressSummary | null>(null);
  const [attempts, setAttempts] = useState<CompetitiveAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchProgress() {
      setLoading(true);
      setLoadError(null);
      try {
        const params = new URLSearchParams({
          examId: 'ctet',
          includeTopical: includeTopical ? 'true' : 'false',
        });
        if (paperFilter !== 'ALL') {
          params.set('paperCode', paperFilter);
        }
        const res = await fetch(`/api/competitive/progress?${params.toString()}`, {
          cache: 'no-store',
        });
        const json = (await res.json()) as ProgressApiResponse;
        if (!res.ok || !json.data) {
          throw new Error(json.error || 'Failed to load CTET progress.');
        }
        if (!active) return;
        setProgress(json.data);
        setAttempts(json.data.attempts ?? []);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load progress data.');
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchProgress();
    return () => {
      active = false;
    };
  }, [includeTopical, paperFilter]);

  const filteredTrend = useMemo(() => {
    if (!progress) return [];
    if (paperFilter === 'ALL') return progress.scoreTrend;
    return progress.scoreTrend.filter((pt) => pt.paperCode === paperFilter);
  }, [progress, paperFilter]);

  const filteredAttempts = useMemo(() => {
    if (paperFilter === 'ALL') return attempts;
    return attempts.filter((a) => a.paperCode === paperFilter);
  }, [attempts, paperFilter]);

  const filteredSubjectMastery = useMemo(() => {
    if (!progress) return [];
    if (paperFilter === 'ALL') return progress.subjectMastery;
    return progress.subjectMastery.filter((subj) => {
      const papers = SUBJECT_PAPERS[subj.subjectId];
      return !papers || papers.includes(paperFilter);
    });
  }, [progress, paperFilter]);

  const mistakeBreakdown = useMemo(() => {
    if (!progress) return { rows: [], totalTagged: 0 };
    const totalTagged = MISTAKE_TAG_META.reduce(
      (sum, meta) => sum + (progress.mistakeDistribution[meta.key] ?? 0),
      0,
    );
    const rows = MISTAKE_TAG_META.map((meta) => {
      const count = progress.mistakeDistribution[meta.key] ?? 0;
      const pct = totalTagged > 0 ? Math.round((count / totalTagged) * 100) : 0;
      return { ...meta, count, pct };
    });
    return { rows, totalTagged };
  }, [progress]);

  const mistakeCount = progress?.mistakeQuestionIds.length ?? 0;

  const handleRetryMistakes = async () => {
    if (mistakeCount === 0 || retrying) return;
    setRetrying(true);
    setRetryError(null);

    try {
      const targetPaper: CtetPaperCode =
        paperFilter !== 'ALL'
          ? paperFilter
          : attempts.find((a) => a.status === 'SUBMITTED')?.paperCode ?? 'PAPER_1';

      const res = await fetch('/api/competitive/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: 'ctet',
          mode: 'MISTAKE_RETRY',
          paperCode: targetPaper,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { attempt: CompetitiveAttempt };
        error?: string;
      };
      if (!res.ok || !json.data?.attempt?.id) {
        throw new Error(json.error || 'Could not start Mistake Retry drill.');
      }
      router.push(`/india/ctet/practice?attemptId=${json.data.attempt.id}`);
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Unable to launch Mistake Retry.');
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <section className="space-y-5 pb-6 border-b border-[#e5e7eb]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[65ch]">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827]">
              CTET Progress Tracker
            </h1>
            <p className="text-sm text-[#4b5563] leading-relaxed">
              Track CBT mock score progression, pinpoint chapters below 60% accuracy, and drill
              unresolved mistakes.
            </p>
          </div>

          <div className="flex flex-col items-start md:items-end gap-1.5">
            <button
              type="button"
              disabled={loading || retrying || mistakeCount === 0}
              onClick={handleRetryMistakes}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-sm font-medium text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw size={15} />
              <span>
                {retrying
                  ? 'Creating Retry Drill...'
                  : mistakeCount > 0
                  ? `Retry My Mistakes (${mistakeCount})`
                  : 'Retry My Mistakes'}
              </span>
            </button>
            {!loading && mistakeCount === 0 && (
              <span className="text-xs text-[#6b7280]">
                No unresolved mistakes to retry yet.
              </span>
            )}
          </div>
        </div>

        {/* Paper Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div
            role="tablist"
            aria-label="Filter progress by CTET Paper"
            className="inline-flex rounded-md border border-[#e5e7eb] bg-[#ffffff] p-1"
          >
            {(
              [
                { key: 'ALL', label: 'All Papers' },
                { key: 'PAPER_1', label: 'Paper 1 (I–V)' },
                { key: 'PAPER_2', label: 'Paper 2 (VI–VIII)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={paperFilter === tab.key}
                onClick={() => setPaperFilter(tab.key)}
                className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium transition-colors ${
                  paperFilter === tab.key
                    ? 'bg-[#111827] text-white'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            href="/india/ctet/practice"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
          >
            <span>Open Topical Practice</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      </section>

      {(loadError || retryError) && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2.5"
        >
          <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
          <span>{retryError || loadError}</span>
        </div>
      )}

      {/* Overall Summary Strip */}
      <section aria-label="Overall CTET metrics">
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y sm:divide-y-0 sm:divide-x divide-[#e5e7eb]">
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Completed Attempts</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : progress?.totalAttempts ?? 0}
            </p>
            {!loading && progress && (
              <p className="text-xs text-[#6b7280] tabular-nums">
                {progress.cbtAttempts} CBT · {progress.topicalAttempts} topical
              </p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Overall Accuracy</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : `${progress?.overallAccuracyPct ?? 0}%`}
            </p>
            {!loading && progress && (
              <p className="text-xs text-[#6b7280] tabular-nums">
                {progress.totalQuestionsAnswered} answered
              </p>
            )}
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Average Score</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : `${progress?.averageScorePct ?? 0}%`}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Total Practice Time</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : formatDurationMs(progress?.totalTimeSpentMs ?? 0)}
            </p>
          </div>
        </div>
      </section>

      {/* Score & Accuracy Trend */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
              Score &amp; Accuracy Trend
            </h2>
            <p className="text-xs text-[#6b7280]">
              {includeTopical
                ? 'Showing full CBT mocks, timed sectionals, and topical drills.'
                : 'Showing full and sectional CBT mocks only.'}
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#374151] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTopical}
              onChange={(e) => setIncludeTopical(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#d1d5db] text-[#1d4ed8] focus:ring-[#1d4ed8]"
            />
            <span>Include topical drills</span>
          </label>
        </div>

        <div className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] p-4 sm:p-5">
          {loading ? (
            <div className="py-10 text-center text-sm text-[#6b7280]">Loading trend data...</div>
          ) : filteredTrend.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#4b5563]">
              No submitted {includeTopical ? 'attempts' : 'CBT mocks'} recorded yet
              {paperFilter !== 'ALL'
                ? ` for ${paperFilter === 'PAPER_1' ? 'Paper 1' : 'Paper 2'}`
                : ''}
              .{' '}
              {!includeTopical && (progress?.topicalAttempts ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setIncludeTopical(true)}
                  className="text-[#1d4ed8] underline underline-offset-2"
                >
                  Include topical drills
                </button>
              )}
            </div>
          ) : (
            <ScoreTrendSvg points={filteredTrend} />
          )}
        </div>

        {/* Attempt History Table */}
        <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg bg-[#ffffff]">
          {loading ? (
            <div className="p-6 text-sm text-[#6b7280]">Loading attempt history...</div>
          ) : filteredAttempts.length === 0 ? (
            <div className="p-6 text-sm text-[#4b5563]">
              No attempts found for this filter. Start a mock paper from the{' '}
              <Link href="/india/ctet" className="text-[#1d4ed8] underline underline-offset-2">
                CTET Hub
              </Link>
              .
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                  <th className="py-2.5 px-4">Attempt</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Score</th>
                  <th className="py-2.5 px-4 text-right">Time</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] text-sm">
                {filteredAttempts.map((attempt) => {
                  const isSubmitted = attempt.status === 'SUBMITTED';
                  const isCbt =
                    attempt.mode === 'CBT_FULL' || attempt.mode === 'CBT_SECTIONAL';
                  const href = isSubmitted
                    ? `/india/ctet/analysis/${attempt.id}`
                    : isCbt
                    ? `/india/ctet/cbt/${attempt.id}`
                    : `/india/ctet/practice?attemptId=${attempt.id}`;

                  return (
                    <tr key={attempt.id} className="hover:bg-[#fafaf8] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111827] max-w-[260px] truncate">
                          {attempt.title}
                        </div>
                        <div className="text-xs text-[#6b7280]">
                          {attempt.paperCode === 'PAPER_1' ? 'Paper 1' : 'Paper 2'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4b5563] whitespace-nowrap">
                        {MODE_LABELS[attempt.mode]}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4b5563] tabular-nums whitespace-nowrap">
                        {formatDateShort(attempt.submittedAt || attempt.startedAt)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap text-[#111827]">
                        {isSubmitted && attempt.score !== null
                          ? `${attempt.score} / ${attempt.maxScore}`
                          : 'In Progress'}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-[#4b5563] tabular-nums whitespace-nowrap">
                        {formatDurationMs(attempt.totalTimeMs)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Link
                          href={href}
                          className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
                        >
                          {isSubmitted ? '1-to-1 Analysis' : 'Resume'}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Subject & Chapter Mastery + Mistake Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
              Subject &amp; Chapter Mastery
            </h2>
            <span className="text-xs text-[#6b7280]">Chapters below 60% flagged</span>
          </div>

          <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg bg-[#ffffff]">
            {loading ? (
              <div className="p-6 text-sm text-[#6b7280]">Loading chapter mastery...</div>
            ) : filteredSubjectMastery.length === 0 ? (
              <div className="p-6 text-sm text-[#4b5563]">
                Complete a CBT mock or topical drill to build your subject and chapter mastery
                profile.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                    <th className="py-2.5 px-4">Subject / Chapter</th>
                    <th className="py-2.5 px-4 text-right">Attempted</th>
                    <th className="py-2.5 px-4 text-right">Accuracy</th>
                    <th className="py-2.5 px-4 text-right">Avg Time</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb] text-sm">
                  {filteredSubjectMastery.map((subject) => (
                    <React.Fragment key={subject.subjectId}>
                      <tr className="bg-[#fafaf8]/80">
                        <td className="py-2.5 px-4 font-semibold text-[#111827]">
                          {subject.subjectName}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs text-[#4b5563] tabular-nums">
                          {subject.attempted} / {subject.total}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-[#111827] tabular-nums">
                          {subject.accuracyPct}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs text-[#4b5563] tabular-nums">
                          {formatDurationMs(subject.avgTimeMs)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <Link
                            href={`/india/ctet/practice?paper=${resolvePracticePaper(
                              subject.subjectId,
                              paperFilter,
                            )}&subject=${subject.subjectId}`}
                            className="text-xs font-medium text-[#4b5563] hover:text-[#111827]"
                          >
                            Practice Subject
                          </Link>
                        </td>
                      </tr>

                      {subject.chapters.map((chapter) => {
                        const isWeak = chapter.attempted > 0 && chapter.accuracyPct < 60;
                        const practicePaper = resolvePracticePaper(
                          subject.subjectId,
                          paperFilter,
                        );
                        return (
                          <tr
                            key={chapter.chapterId}
                            className={`hover:bg-[#fafaf8] transition-colors ${
                              isWeak ? 'bg-[#fff1f2]/40' : ''
                            }`}
                          >
                            <td className="py-2.5 pl-7 pr-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[#374151]">{chapter.chapterName}</span>
                                {isWeak && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]">
                                    Weak
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-right text-xs text-[#6b7280] tabular-nums">
                              {chapter.correct}/{chapter.attempted}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right tabular-nums ${
                                isWeak
                                  ? 'text-[#be123c] font-semibold'
                                  : chapter.accuracyPct >= 75 && chapter.attempted > 0
                                  ? 'text-[#047857] font-medium'
                                  : 'text-[#111827]'
                              }`}
                            >
                              {chapter.accuracyPct}%
                            </td>
                            <td className="py-2.5 px-4 text-right text-xs text-[#6b7280] tabular-nums">
                              {formatDurationMs(chapter.avgTimeMs)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <Link
                                href={`/india/ctet/practice?paper=${practicePaper}&subject=${subject.subjectId}&chapter=${chapter.chapterId}`}
                                className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
                              >
                                Practice Chapter
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Mistake Pattern Breakdown */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
              Mistake Patterns
            </h2>
            <span className="text-xs text-[#6b7280] tabular-nums">
              {mistakeBreakdown.totalTagged} tagged
            </span>
          </div>

          <div className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] p-4 space-y-4">
            {loading ? (
              <div className="py-4 text-sm text-[#6b7280]">Loading mistake patterns...</div>
            ) : mistakeBreakdown.totalTagged === 0 ? (
              <p className="text-sm text-[#4b5563] leading-relaxed">
                Tag your responses during 1-to-1 analysis or topical practice to see whether errors
                come from concept gaps, misreading, or time pressure.
              </p>
            ) : (
              <div className="space-y-3.5">
                {mistakeBreakdown.rows.map((row) => (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#111827]">{row.label}</span>
                      <span className="text-[#4b5563] tabular-nums">
                        {row.count} ({row.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#f3f4f6] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.tone === 'negative' ? 'bg-[#be123c]' : 'bg-[#047857]'
                        }`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
