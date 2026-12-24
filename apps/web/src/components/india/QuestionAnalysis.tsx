'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import MathRenderer from '../ui/MathRenderer';
import type {
  AttemptAnalysisSummary,
  CompetitiveAttempt,
  MistakeTag,
  QuestionAnalysisItem,
} from '@paperforge/competitive';

interface StructuredAiExplanation {
  summary: string;
  steps: string[];
  whyOthersWrong: string[];
  takeaway: string;
}

const OPTION_KEY_TO_NUM: Record<string, string> = {
  A: '1',
  B: '2',
  C: '3',
  D: '4',
};

interface AttemptDetailApiResponse {
  success?: boolean;
  data?: {
    attempt: CompetitiveAttempt;
    analysis: AttemptAnalysisSummary | null;
  };
  error?: string;
}

type StatusFilter =
  | 'ALL'
  | 'INCORRECT'
  | 'UNATTEMPTED'
  | 'CORRECT'
  | 'MARKED'
  | 'SLOW';

type TagFilter = 'ALL' | 'UNTAGGED' | MistakeTag;

const NEGATIVE_TAGS: Array<{ key: MistakeTag; label: string }> = [
  { key: 'CONCEPT_GAP', label: 'Concept Gap' },
  { key: 'SILLY_MISTAKE', label: 'Silly Mistake' },
  { key: 'MISREAD_QUESTION', label: 'Misread Question' },
  { key: 'TIME_PRESSURE', label: 'Time Pressure' },
];

const POSITIVE_TAGS: Array<{ key: MistakeTag; label: string }> = [
  { key: 'SURE_SHOT', label: 'Sure Shot' },
  { key: 'GUESSED_RIGHT', label: 'Guessed Right' },
];

const MISTAKE_TAG_LABELS: Record<MistakeTag, string> = {
  CONCEPT_GAP: 'Concept Gap',
  SILLY_MISTAKE: 'Silly Mistake',
  MISREAD_QUESTION: 'Misread Question',
  TIME_PRESSURE: 'Time Pressure',
  SURE_SHOT: 'Sure Shot',
  GUESSED_RIGHT: 'Guessed Right',
};

const MODE_LABELS: Record<CompetitiveAttempt['mode'], string> = {
  CBT_FULL: 'Full CBT',
  CBT_SECTIONAL: 'Timed Sectional',
  TOPICAL_PRACTICE: 'Topical Drill',
  MISTAKE_RETRY: 'Mistake Retry',
};

const DIFFICULTY_LABELS: Record<QuestionAnalysisItem['difficulty'], string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function formatDateLong(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function isMarkedState(state: QuestionAnalysisItem['paletteState']): boolean {
  return state === 'MARKED_REVIEW' || state === 'ANSWERED_MARKED';
}

function isReviewed(item: QuestionAnalysisItem): boolean {
  return item.mistakeTag !== null || Boolean(item.userNote && item.userNote.trim().length > 0);
}

export interface QuestionAnalysisProps {
  attemptId: string;
}

export function QuestionAnalysis({ attemptId }: QuestionAnalysisProps) {
  const router = useRouter();

  const [analysis, setAnalysis] = useState<AttemptAnalysisSummary | null>(null);
  const [items, setItems] = useState<QuestionAnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [tagFilter, setTagFilter] = useState<TagFilter>('ALL');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');

  // Active question selection
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);

  // Tag & Note save state
  const [noteDraft, setNoteDraft] = useState('');
  const [savingTag, setSavingTag] = useState<MistakeTag | 'CLEAR' | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Per-question AI explanation cache
  const [aiExplanations, setAiExplanations] = useState<
    Record<
      string,
      { status: 'loading' | 'ready' | 'error'; data?: StructuredAiExplanation; error?: string }
    >
  >({});

  useEffect(() => {
    let active = true;

    async function fetchAttempt() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/competitive/attempts/${attemptId}`, {
          cache: 'no-store',
        });
        const json = (await res.json()) as AttemptDetailApiResponse;
        if (!res.ok || !json.data) {
          throw new Error(json.error || 'Failed to load attempt analysis.');
        }
        if (!active) return;

        const { attempt, analysis: fetchedAnalysis } = json.data;

        if (attempt.status === 'IN_PROGRESS') {
          setRedirecting(true);
          if (attempt.mode === 'CBT_FULL' || attempt.mode === 'CBT_SECTIONAL') {
            router.replace(`/india/ctet/cbt/${attempt.id}`);
          } else {
            router.replace(`/india/ctet/practice?attemptId=${attempt.id}`);
          }
          return;
        }

        if (!fetchedAnalysis) {
          throw new Error('Analysis data is not available for this attempt.');
        }

        setAnalysis(fetchedAnalysis);
        setItems(fetchedAnalysis.items);
        if (fetchedAnalysis.items.length > 0) {
          const firstWrong = fetchedAnalysis.items.find((i) => i.outcome === 'INCORRECT');
          setActiveQuestionId((firstWrong ?? fetchedAnalysis.items[0]).questionId);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load analysis.');
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchAttempt();
    return () => {
      active = false;
    };
  }, [attemptId, router]);

  const filterCounts = useMemo(() => {
    let incorrect = 0;
    let unattempted = 0;
    let correct = 0;
    let marked = 0;
    let slow = 0;
    let analyzed = 0;

    for (const item of items) {
      if (item.outcome === 'INCORRECT') incorrect += 1;
      else if (item.outcome === 'UNATTEMPTED') unattempted += 1;
      else correct += 1;
      if (isMarkedState(item.paletteState)) marked += 1;
      if (item.isSlow) slow += 1;
      if (isReviewed(item)) analyzed += 1;
    }

    return {
      all: items.length,
      incorrect,
      unattempted,
      correct,
      marked,
      slow,
      analyzed,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'INCORRECT' && item.outcome !== 'INCORRECT') return false;
      if (statusFilter === 'UNATTEMPTED' && item.outcome !== 'UNATTEMPTED') return false;
      if (statusFilter === 'CORRECT' && item.outcome !== 'CORRECT') return false;
      if (statusFilter === 'MARKED' && !isMarkedState(item.paletteState)) return false;
      if (statusFilter === 'SLOW' && !item.isSlow) return false;

      if (sectionFilter !== 'ALL' && item.subjectId !== sectionFilter) return false;

      if (tagFilter === 'UNTAGGED' && item.mistakeTag !== null) return false;
      if (tagFilter !== 'ALL' && tagFilter !== 'UNTAGGED' && item.mistakeTag !== tagFilter) {
        return false;
      }

      return true;
    });
  }, [items, statusFilter, sectionFilter, tagFilter]);

  const activeIndex = useMemo(() => {
    if (filteredItems.length === 0) return -1;
    const idx = filteredItems.findIndex((i) => i.questionId === activeQuestionId);
    return idx >= 0 ? idx : 0;
  }, [filteredItems, activeQuestionId]);

  const activeItem = activeIndex >= 0 ? filteredItems[activeIndex] : null;

  useEffect(() => {
    if (activeItem) {
      setNoteDraft(activeItem.userNote ?? '');
      setSaveFeedback(null);
      setSaveError(null);
    }
  }, [activeItem?.questionId]);

  useEffect(() => {
    if (!activeItem) return;
    const qid = activeItem.questionId;
    if (aiExplanations[qid]?.status === 'ready' || aiExplanations[qid]?.status === 'loading') {
      return;
    }

    let cancelled = false;
    setAiExplanations((prev) => ({ ...prev, [qid]: { status: 'loading' } }));

    fetch('/api/competitive/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionId: qid,
        stem: activeItem.stem,
        options: activeItem.options,
        correctOption: activeItem.correctOption,
        selectedOption: activeItem.selectedOption,
        subjectName: activeItem.subjectName,
        chapterName: activeItem.chapterName,
        sourceCitation: activeItem.sourceCitation,
      }),
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          data?: StructuredAiExplanation;
          error?: string;
        };
        if (!res.ok || !json.data) {
          throw new Error(json.error || 'Could not generate AI explanation.');
        }
        if (!cancelled) {
          setAiExplanations((prev) => ({
            ...prev,
            [qid]: { status: 'ready', data: json.data },
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAiExplanations((prev) => ({
            ...prev,
            [qid]: {
              status: 'error',
              error: err instanceof Error ? err.message : 'Unable to generate AI explanation.',
            },
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeItem?.questionId]);

  const goToRelativeQuestion = useCallback(
    (delta: number) => {
      if (filteredItems.length === 0 || activeIndex < 0) return;
      const nextIdx = activeIndex + delta;
      if (nextIdx >= 0 && nextIdx < filteredItems.length) {
        setActiveQuestionId(filteredItems[nextIdx].questionId);
      }
    },
    [filteredItems, activeIndex],
  );

  // Keyboard arrow navigation when not typing inside an input/textarea/select
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToRelativeQuestion(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToRelativeQuestion(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToRelativeQuestion]);

  const handleToggleTag = async (tag: MistakeTag) => {
    if (!activeItem) return;
    const nextTag: MistakeTag | null = activeItem.mistakeTag === tag ? null : tag;

    setSavingTag(nextTag ?? 'CLEAR');
    setSaveError(null);
    setSaveFeedback(null);

    try {
      const res = await fetch(
        `/api/competitive/attempts/${attemptId}/responses/${activeItem.questionId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mistakeTag: nextTag }),
        },
      );
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not save tag.');
      }

      setItems((prev) =>
        prev.map((item) =>
          item.questionId === activeItem.questionId
            ? { ...item, mistakeTag: nextTag, reviewedAt: new Date().toISOString() }
            : item,
        ),
      );
      setSaveFeedback(nextTag ? `Tagged as ${MISTAKE_TAG_LABELS[nextTag]}` : 'Tag cleared');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save tag.');
    } finally {
      setSavingTag(null);
    }
  };

  const handleSaveNote = async () => {
    if (!activeItem) return;
    const trimmed = noteDraft.trim();
    const nextNote = trimmed.length > 0 ? trimmed : null;
    if ((activeItem.userNote ?? null) === nextNote) {
      return;
    }

    setSavingNote(true);
    setSaveError(null);
    setSaveFeedback(null);

    try {
      const res = await fetch(
        `/api/competitive/attempts/${attemptId}/responses/${activeItem.questionId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userNote: nextNote }),
        },
      );
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not save note.');
      }

      setItems((prev) =>
        prev.map((item) =>
          item.questionId === activeItem.questionId
            ? { ...item, userNote: nextNote, reviewedAt: new Date().toISOString() }
            : item,
        ),
      );
      setSaveFeedback(nextNote ? 'Note saved' : 'Note cleared');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setSavingNote(false);
    }
  };

  if (loading || redirecting) {
    return (
      <div className="py-16 text-center text-sm text-[#6b7280]">
        {redirecting
          ? 'Attempt is still in progress. Redirecting to exam workspace...'
          : 'Loading 1-to-1 question analysis...'}
      </div>
    );
  }

  if (loadError || !analysis) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="p-4 rounded-md bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b] flex items-start gap-2.5"
        >
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <span>{loadError || 'Analysis not found.'}</span>
        </div>
        <Link
          href="/india/ctet"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1d4ed8] hover:text-[#1e40af]"
        >
          <ArrowLeft size={14} />
          <span>Back to CTET Hub</span>
        </Link>
      </div>
    );
  }

  const { overall, sections } = analysis;
  const paperLabel = analysis.paperCode === 'PAPER_1' ? 'Paper 1' : 'Paper 2';
  const noteDirty = (activeItem?.userNote ?? '') !== noteDraft.trim();

  const statusTabs: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: filterCounts.all },
    { key: 'INCORRECT', label: 'Incorrect', count: filterCounts.incorrect },
    { key: 'UNATTEMPTED', label: 'Unattempted', count: filterCounts.unattempted },
    { key: 'CORRECT', label: 'Correct', count: filterCounts.correct },
    { key: 'MARKED', label: 'Marked for Review', count: filterCounts.marked },
    { key: 'SLOW', label: 'Slow (>60s)', count: filterCounts.slow },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="space-y-3 pb-6 border-b border-[#e5e7eb]">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#4b5563]">
          <Link
            href="/india/ctet"
            className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Back to CTET Hub</span>
          </Link>
          <Link
            href="/india/ctet/progress"
            className="font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
          >
            View Progress Tracker
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827]">
              {analysis.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#4b5563] tabular-nums">
              {paperLabel} · {MODE_LABELS[analysis.mode]} · Submitted{' '}
              {formatDateLong(analysis.submittedAt)}
            </p>
          </div>
          <div className="text-xs font-medium text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] px-3 py-1.5 rounded-md tabular-nums self-start sm:self-auto">
            {filterCounts.analyzed} / {filterCounts.all} analyzed
          </div>
        </div>
      </section>

      {/* Top Summary Strip */}
      <section aria-label="Attempt summary">
        <div className="grid grid-cols-2 sm:grid-cols-5 border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y sm:divide-y-0 sm:divide-x divide-[#e5e7eb]">
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Score</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {overall.score} / {overall.maxScore}
            </p>
            <p className="text-xs text-[#6b7280] tabular-nums">{overall.percentage}%</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Accuracy</p>
            <p
              className={`mt-1 text-xl font-semibold tabular-nums ${
                overall.accuracyPct >= 75
                  ? 'text-[#047857]'
                  : overall.accuracyPct < 60 && overall.attempted > 0
                  ? 'text-[#be123c]'
                  : 'text-[#111827]'
              }`}
            >
              {overall.accuracyPct}%
            </p>
            <p className="text-xs text-[#6b7280] tabular-nums">
              {overall.correctCount} right · {overall.incorrectCount} wrong
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Attempted</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {overall.attempted} / {overall.totalQuestions}
            </p>
            <p className="text-xs text-[#6b7280] tabular-nums">
              {overall.unattemptedCount} unattempted
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Total Time</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {formatDurationMs(overall.totalTimeMs)}
            </p>
            <p className="text-xs text-[#6b7280] tabular-nums">
              Avg {formatDurationMs(overall.avgTimePerQuestionMs)} / Q
            </p>
          </div>
          <div className="p-4 col-span-2 sm:col-span-1">
            <p className="text-xs text-[#6b7280]">Review Progress</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {filterCounts.analyzed} / {filterCounts.all}
            </p>
            <p className="text-xs text-[#6b7280] tabular-nums">
              {overall.slowQuestionCount} slow (&gt;60s)
            </p>
          </div>
        </div>
      </section>

      {/* Section-wise Breakdown Table */}
      {sections.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
            Section-wise Breakdown
          </h2>
          <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg bg-[#ffffff]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                  <th className="py-2.5 px-4">Section</th>
                  <th className="py-2.5 px-4 text-right">Attempted</th>
                  <th className="py-2.5 px-4 text-right">Correct</th>
                  <th className="py-2.5 px-4 text-right">Incorrect</th>
                  <th className="py-2.5 px-4 text-right">Accuracy</th>
                  <th className="py-2.5 px-4 text-right">Avg Time / Q</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] text-sm">
                {sections.map((sec) => {
                  const accuracyTone =
                    sec.attempted === 0
                      ? 'text-[#6b7280]'
                      : sec.accuracyPct < 60
                      ? 'text-[#be123c] font-medium'
                      : sec.accuracyPct >= 75
                      ? 'text-[#047857] font-medium'
                      : 'text-[#111827] font-medium';

                  return (
                    <tr key={sec.subjectId} className="hover:bg-[#fafaf8] transition-colors">
                      <td className="py-2.5 px-4 font-medium text-[#111827]">
                        {sec.subjectName}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#4b5563] tabular-nums">
                        {sec.attempted} / {sec.total}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#047857] tabular-nums">
                        {sec.correct}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#be123c] tabular-nums">
                        {sec.incorrect}
                      </td>
                      <td className={`py-2.5 px-4 text-right tabular-nums ${accuracyTone}`}>
                        {sec.accuracyPct}%
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#4b5563] tabular-nums">
                        {formatDurationMs(sec.avgTimeMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 1-to-1 Question Inspector */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
            1-to-1 Question Inspector
          </h2>
          <p className="text-xs text-[#6b7280]">
            Use ← / → keys or Previous / Next to step through filtered questions.
          </p>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-lg border border-[#e5e7eb] bg-[#ffffff]">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Question status filter">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors tabular-nums ${
                    active
                      ? 'bg-[#111827] text-white'
                      : 'text-[#4b5563] hover:text-[#111827] hover:bg-[#f3f4f6]'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sections.length > 1 && (
              <select
                aria-label="Filter by section"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-[#d1d5db] bg-[#ffffff] text-xs text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="ALL">All Sections</option>
                {sections.map((sec) => (
                  <option key={sec.subjectId} value={sec.subjectId}>
                    {sec.shortName}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by mistake tag"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value as TagFilter)}
              className="px-2.5 py-1.5 rounded-md border border-[#d1d5db] bg-[#ffffff] text-xs text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            >
              <option value="ALL">All Mistake Tags</option>
              <option value="UNTAGGED">Untagged</option>
              {NEGATIVE_TAGS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
              {POSITIVE_TAGS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Split View */}
        {filteredItems.length === 0 || !activeItem ? (
          <div className="p-8 rounded-lg border border-[#e5e7eb] bg-[#ffffff] text-center space-y-2">
            <p className="text-sm font-medium text-[#111827]">
              No questions match the current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setTagFilter('ALL');
                setSectionFilter('ALL');
              }}
              className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline underline-offset-2"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Question Rail */}
            <aside
              aria-label="Question list"
              className="lg:col-span-3 border border-[#e5e7eb] rounded-lg bg-[#ffffff] overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-[#e5e7eb] bg-[#fafaf8] flex items-center justify-between text-xs text-[#4b5563]">
                <span className="font-medium text-[#111827]">Questions</span>
                <span className="tabular-nums">{filteredItems.length} shown</span>
              </div>
              <div className="max-h-[320px] lg:max-h-[680px] overflow-y-auto divide-y divide-[#e5e7eb]">
                {filteredItems.map((item) => {
                  const selected = item.questionId === activeItem.questionId;
                  const reviewed = isReviewed(item);
                  return (
                    <button
                      key={item.questionId}
                      type="button"
                      onClick={() => setActiveQuestionId(item.questionId)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors border-l-2 ${
                        selected
                          ? 'bg-[#eff6ff] border-l-[#1d4ed8]'
                          : 'bg-[#ffffff] border-l-transparent hover:bg-[#fafaf8]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.outcome === 'CORRECT' ? (
                          <CheckCircle2 size={15} className="text-[#047857] flex-shrink-0" />
                        ) : item.outcome === 'INCORRECT' ? (
                          <XCircle size={15} className="text-[#be123c] flex-shrink-0" />
                        ) : (
                          <MinusCircle size={15} className="text-[#6b7280] flex-shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#111827] tabular-nums">
                            Q{item.position}
                          </div>
                          <div className="text-[11px] text-[#6b7280] truncate">
                            {item.chapterName}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className="text-[11px] text-[#6b7280] tabular-nums">
                          {formatDurationMs(item.timeSpentMs)}
                        </span>
                        {reviewed && (
                          <span
                            title="Reviewed / Tagged"
                            aria-label="Reviewed"
                            className="h-2 w-2 rounded-full bg-[#1d4ed8]"
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Focused Card */}
            <div className="lg:col-span-9 border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y divide-[#e5e7eb]">
              {/* Question Header Meta */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#fafaf8] rounded-t-lg">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#111827] tabular-nums">
                      Question {activeItem.position}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        activeItem.outcome === 'CORRECT'
                          ? 'bg-[#ecfdf5] text-[#047857]'
                          : activeItem.outcome === 'INCORRECT'
                          ? 'bg-[#fff1f2] text-[#be123c]'
                          : 'bg-[#f3f4f6] text-[#4b5563]'
                      }`}
                    >
                      {activeItem.outcome === 'CORRECT'
                        ? 'Correct'
                        : activeItem.outcome === 'INCORRECT'
                        ? 'Incorrect'
                        : 'Unattempted'}
                    </span>
                    <span className="text-xs text-[#6b7280]">
                      {DIFFICULTY_LABELS[activeItem.difficulty]}
                    </span>
                    {isMarkedState(activeItem.paletteState) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-[#fffbeb] text-[#b45309]">
                        <Bookmark size={11} />
                        Marked for Review
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#4b5563]">
                    {activeItem.subjectName} · {activeItem.chapterName}
                  </p>
                </div>

                {/* Time Spent vs 60s Benchmark Badge */}
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium tabular-nums self-start sm:self-auto ${
                    activeItem.isSlow
                      ? 'bg-[#fffbeb] border-[#fde68a] text-[#b45309]'
                      : 'bg-[#ffffff] border-[#e5e7eb] text-[#374151]'
                  }`}
                >
                  <Clock size={13} />
                  <span>
                    {formatDurationMs(activeItem.timeSpentMs)} ·{' '}
                    {activeItem.isSlow ? 'Above 60s CTET pace' : 'Within 60s pace'}
                  </span>
                </div>
              </div>

              {/* Stem & Options (Official CBSE Screenshot + Clean 1–4 Summary) */}
              <div className="p-5 sm:p-6 space-y-5">
                {activeItem.diagramUrl ? (
                  <>
                    <div className="rounded-xl border border-[#E5E2DA] bg-[#FFFFFF] p-3">
                      <a
                        href={activeItem.diagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeItem.diagramUrl}
                          alt={`Official CBSE Question ${activeItem.position}`}
                          className="w-full h-auto max-h-[380px] object-contain mx-auto rounded"
                        />
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl border border-[#E5E2DA] bg-[#F7F6F2] text-sm">
                      <span>
                        Your Answer:{' '}
                        <strong
                          className={
                            activeItem.outcome === 'CORRECT'
                              ? 'text-[#15803D]'
                              : activeItem.outcome === 'INCORRECT'
                              ? 'text-[#DC2626]'
                              : 'text-[#52525B]'
                          }
                        >
                          {activeItem.selectedOption
                            ? `Option (${OPTION_KEY_TO_NUM[activeItem.selectedOption] ?? activeItem.selectedOption})`
                            : 'Not answered'}
                        </strong>
                      </span>
                      <span className="text-[#A1A1AA]">·</span>
                      <span>
                        Official CBSE Key:{' '}
                        <strong className="text-[#15803D]">
                          Option ({OPTION_KEY_TO_NUM[activeItem.correctOption] ?? activeItem.correctOption})
                        </strong>
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-[15px] leading-relaxed text-[#18181B]">
                      <MathRenderer content={activeItem.stem} />
                    </div>

                    <div className="space-y-2.5">
                      {activeItem.options.map((opt, idx) => {
                        const isCorrectOpt = opt.key === activeItem.correctOption;
                        const isSelectedOpt = opt.key === activeItem.selectedOption;

                        let cardClass = 'border-[#E5E2DA] bg-[#FFFFFF] text-[#18181B]';
                        if (isCorrectOpt) {
                          cardClass = 'border-[#86EFAC] bg-[#F0FDF4] text-[#14532D]';
                        } else if (isSelectedOpt && !isCorrectOpt) {
                          cardClass = 'border-[#FCA5A5] bg-[#FEF2F2] text-[#7F1D1D]';
                        }

                        return (
                          <div
                            key={opt.key}
                            className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-sm ${cardClass}`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-current/20 text-xs font-semibold flex-shrink-0 tabular-nums">
                                {idx + 1}
                              </span>
                              <span className="leading-relaxed">
                                <MathRenderer content={opt.text} inline />
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0 text-xs font-medium">
                              {isSelectedOpt && isCorrectOpt && (
                                <span className="px-2 py-0.5 rounded bg-[#15803D] text-white">
                                  Your Choice · Correct
                                </span>
                              )}
                              {isSelectedOpt && !isCorrectOpt && (
                                <span className="px-2 py-0.5 rounded bg-[#DC2626] text-white">
                                  Your Choice
                                </span>
                              )}
                              {!isSelectedOpt && isCorrectOpt && (
                                <span className="px-2 py-0.5 rounded bg-[#15803D] text-white">
                                  Correct Answer
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Detailed AI Explanation (KaTeX-rendered, clean spacing) */}
                {(() => {
                  const aiState = aiExplanations[activeItem.questionId];
                  return (
                    <div className="p-4 sm:p-5 rounded-xl bg-[#F8FFFE] border border-[#CCFBF1] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#0F766E]">
                          <Sparkles size={13} />
                          AI Detailed Explanation
                        </span>
                        {activeItem.sourceCitation && (
                          <span className="text-[11px] text-[#71717A]">
                            {activeItem.sourceCitation}
                          </span>
                        )}
                      </div>

                      {!aiState || aiState.status === 'loading' ? (
                        <div className="flex items-center gap-2 text-xs text-[#52525B] py-1">
                          <Loader2 size={14} className="animate-spin text-[#0F766E]" />
                          <span>Generating step-by-step explanation...</span>
                        </div>
                      ) : aiState.status === 'ready' && aiState.data ? (
                        <div className="space-y-3 text-sm text-[#18181B] leading-relaxed">
                          <div className="font-medium">
                            <MathRenderer content={aiState.data.summary} />
                          </div>

                          {aiState.data.steps.length > 0 && (
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-[#52525B]">
                                Step-by-Step Breakdown
                              </p>
                              <ul className="list-disc pl-5 space-y-1.5">
                                {aiState.data.steps.map((step, i) => (
                                  <li key={i}>
                                    <MathRenderer content={step} inline />
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {aiState.data.whyOthersWrong.length > 0 && (
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-[#52525B]">
                                Why Other Options Are Incorrect
                              </p>
                              <ul className="list-disc pl-5 space-y-1 text-[#3F3F46]">
                                {aiState.data.whyOthersWrong.map((w, i) => (
                                  <li key={i}>
                                    <MathRenderer content={w} inline />
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {aiState.data.takeaway && (
                            <div className="px-3 py-2 rounded-r-lg border-l-3 border-[#0F766E] bg-[#F0FDFA] text-xs text-[#115E59]">
                              <strong>Exam Takeaway: </strong>
                              <MathRenderer content={aiState.data.takeaway} inline />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-sm text-[#374151] leading-relaxed">
                          <MathRenderer content={activeItem.explanation} />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 1-Click Mistake / Outcome Tagging & Personal Note */}
              <div className="p-5 sm:p-6 space-y-4 bg-[#fafaf8]/60">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#111827]">
                      {activeItem.outcome === 'CORRECT'
                        ? 'Tag Your Confidence'
                        : 'Tag Mistake Reason'}
                    </p>
                    {saveFeedback && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
                        <Check size={13} />
                        {saveFeedback}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(activeItem.outcome === 'CORRECT' ? POSITIVE_TAGS : NEGATIVE_TAGS).map(
                      (tag) => {
                        const isSelected = activeItem.mistakeTag === tag.key;
                        const isBusy = savingTag === tag.key;
                        return (
                          <button
                            key={tag.key}
                            type="button"
                            disabled={savingTag !== null}
                            onClick={() => handleToggleTag(tag.key)}
                            aria-pressed={isSelected}
                            className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-50 ${
                              isSelected
                                ? activeItem.outcome === 'CORRECT'
                                  ? 'bg-[#047857] border-[#047857] text-white'
                                  : 'bg-[#be123c] border-[#be123c] text-white'
                                : 'bg-[#ffffff] border-[#d1d5db] text-[#374151] hover:bg-[#f3f4f6]'
                            }`}
                          >
                            {isBusy ? 'Saving...' : tag.label}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                {/* Personal Note */}
                <div className="space-y-2">
                  <label
                    htmlFor="analysis-personal-note"
                    className="block text-xs font-semibold text-[#111827]"
                  >
                    Personal Revision Note
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      id="analysis-personal-note"
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      onBlur={handleSaveNote}
                      placeholder="Write a quick takeaway, NCERT rule, or trap to avoid next time..."
                      className="flex-1 rounded-md border border-[#d1d5db] bg-[#ffffff] px-3 py-2 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                    />
                    <button
                      type="button"
                      disabled={savingNote || !noteDirty}
                      onClick={handleSaveNote}
                      className="self-start sm:self-end px-3.5 py-2 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f3f4f6] text-xs font-medium text-[#111827] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {savingNote ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>

                {saveError && (
                  <p role="alert" className="text-xs text-[#be123c]">
                    {saveError}
                  </p>
                )}
              </div>

              {/* Previous / Next Footer */}
              <div className="px-5 py-3.5 flex items-center justify-between gap-4 bg-[#ffffff] rounded-b-lg">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => goToRelativeQuestion(-1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f9fafb] text-xs font-medium text-[#111827] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ArrowLeft size={14} />
                  <span>Previous Question</span>
                </button>

                <span className="text-xs text-[#6b7280] tabular-nums">
                  {activeIndex + 1} of {filteredItems.length}
                </span>

                <button
                  type="button"
                  disabled={activeIndex >= filteredItems.length - 1}
                  onClick={() => goToRelativeQuestion(1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Next Question</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
