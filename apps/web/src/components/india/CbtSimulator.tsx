'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Loader2,
  X,
} from 'lucide-react';
import MathRenderer from '../ui/MathRenderer';
import type {
  CbtPaletteState,
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveQuestion,
  McqOptionKey,
} from '@paperforge/competitive';

type CbtQuestion = Omit<CompetitiveQuestion, 'correctOption' | 'content'> & {
  correctOption?: McqOptionKey;
  content: {
    en: Omit<CompetitiveQuestion['content']['en'], 'explanation'> & {
      explanation?: string;
    };
    hi?: Omit<NonNullable<CompetitiveQuestion['content']['hi']>, 'explanation'> & {
      explanation?: string;
    };
  };
};

interface AttemptBundleResponse {
  attempt: CompetitiveAttempt;
  responses: CompetitiveAttemptResponse[];
  questions: CbtQuestion[];
}

interface CbtSection {
  subjectId: string;
  label: string;
  indices: number[];
}

const MAX_TIME_DELTA_MS = 3_600_000;
const AUTOSAVE_DEBOUNCE_MS = 600;
const LOW_TIME_WARNING_SECONDS = 600; // 10 minutes
const HAS_LATEX_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?!\$)[^\$\n]+?\$|\\\([\s\S]+?\\\))/;

const SUBJECT_SHORT_LABELS: Record<string, string> = {
  cdp: 'CDP',
  lang1_en: 'Language I',
  lang2_en: 'Language II',
  math_p1: 'Mathematics',
  evs: 'EVS',
  math_sci_p2: 'Math & Science',
  social_studies: 'Social Studies',
};

function getSubjectLabel(subjectId: string): string {
  return (
    SUBJECT_SHORT_LABELS[subjectId] ??
    subjectId
      .split('_')
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
      .join(' ')
  );
}

function clampTimeDelta(deltaMs: number): number {
  return Math.min(MAX_TIME_DELTA_MS, Math.max(0, Math.round(deltaMs)));
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function computeRemainingSeconds(attempt: CompetitiveAttempt): number {
  const durationMinutes = attempt.config?.durationMinutes || 150;
  const startedAtMs = Date.parse(attempt.startedAt);
  if (Number.isNaN(startedAtMs)) {
    return durationMinutes * 60;
  }
  const endMs = startedAtMs + durationMinutes * 60_000;
  return Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
}

function paletteTileClasses(state: CbtPaletteState, isCurrent: boolean): string {
  let base: string;
  switch (state) {
    case 'ANSWERED':
      base = 'bg-[#dcfce7] border-[#86efac] text-[#166534] hover:bg-[#bbf7d0]';
      break;
    case 'NOT_ANSWERED':
      base = 'bg-[#fee2e2] border-[#fca5a5] text-[#991b1b] hover:bg-[#fecaca]';
      break;
    case 'MARKED_REVIEW':
      base = 'bg-[#f3e8ff] border-[#d8b4fe] text-[#6b21a8] hover:bg-[#e9d5ff]';
      break;
    case 'ANSWERED_MARKED':
      base = 'bg-[#f3e8ff] border-[#a855f7] text-[#581c87] hover:bg-[#e9d5ff]';
      break;
    case 'NOT_VISITED':
    default:
      base = 'bg-[#f3f4f6] border-[#d1d5db] text-[#374151] hover:bg-[#e5e7eb]';
      break;
  }

  return isCurrent
    ? `${base} ring-2 ring-[#0F766E] ring-offset-1 font-semibold`
    : `${base} font-medium`;
}

function QuestionText({
  text,
  inline = false,
  className = '',
}: {
  text: string;
  inline?: boolean;
  className?: string;
}) {
  if (HAS_LATEX_RE.test(text)) {
    return <MathRenderer content={text} inline={inline} className={className} />;
  }
  if (inline) {
    return <span className={className}>{text}</span>;
  }
  return <p className={`whitespace-pre-line ${className}`}>{text}</p>;
}

export interface CbtSimulatorProps {
  attemptId: string;
}

export function CbtSimulator({ attemptId }: CbtSimulatorProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState<CompetitiveAttempt | null>(null);
  const [responses, setResponses] = useState<CompetitiveAttemptResponse[]>([]);
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [paletteDrawerOpen, setPaletteDrawerOpen] = useState(false);
  const [paletteScope, setPaletteScope] = useState<'section' | 'all'>('section');
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Refs for race-free timing, debounced autosave, and submit flushing
  const responsesRef = useRef<CompetitiveAttemptResponse[]>([]);
  const currentIndexRef = useRef<number>(0);
  const activeStartMsRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const pendingVisitDeltaRef = useRef<number>(0);
  const dirtyRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const navigatingRef = useRef<boolean>(false);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const updateResponsesSync = useCallback(
    (updater: (prev: CompetitiveAttemptResponse[]) => CompetitiveAttemptResponse[]) => {
      const next = updater(responsesRef.current);
      responsesRef.current = next;
      setResponses(next);
    },
    [],
  );

  const questionById = useMemo(() => {
    const map = new Map<string, CbtQuestion>();
    for (const q of questions) {
      map.set(q.id, q);
    }
    return map;
  }, [questions]);

  const sections = useMemo<CbtSection[]>(() => {
    const map = new Map<string, CbtSection>();
    responses.forEach((resp, idx) => {
      const q = questionById.get(resp.questionId);
      const subjectId = q?.subjectId ?? 'general';
      let section = map.get(subjectId);
      if (!section) {
        section = {
          subjectId,
          label: getSubjectLabel(subjectId),
          indices: [],
        };
        map.set(subjectId, section);
      }
      section.indices.push(idx);
    });
    return Array.from(map.values());
  }, [responses, questionById]);

  const activeResponse = responses[currentIndex] ?? null;
  const activeQuestion = activeResponse ? questionById.get(activeResponse.questionId) ?? null : null;
  const activeSubjectId = activeQuestion?.subjectId ?? sections[0]?.subjectId ?? 'general';

  const activeSection = useMemo(
    () => sections.find((s) => s.subjectId === activeSubjectId) ?? sections[0] ?? null,
    [sections, activeSubjectId],
  );

  // Consume active elapsed time for the current question without losing visibility pauses
  const consumeElapsedMs = useCallback((): number => {
    if (
      activeStartMsRef.current !== null &&
      typeof document !== 'undefined' &&
      document.visibilityState !== 'hidden'
    ) {
      const now = Date.now();
      accumulatedMsRef.current += Math.max(0, now - activeStartMsRef.current);
      activeStartMsRef.current = now;
    }
    const delta = clampTimeDelta(accumulatedMsRef.current);
    accumulatedMsRef.current = 0;
    return delta;
  }, []);

  // Persist current question's state + time/visit deltas to the API
  const flushResponse = useCallback(
    async (
      index: number,
      override?: {
        selectedOption?: McqOptionKey | null;
        paletteState?: CbtPaletteState;
      },
    ): Promise<boolean> => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const target = responsesRef.current[index];
      if (!target) return true;

      const deltaMs = consumeElapsedMs();
      const visitDelta = pendingVisitDeltaRef.current;
      const isDirty = dirtyRef.current || override !== undefined;

      if (!isDirty && deltaMs === 0 && visitDelta === 0) {
        return true;
      }

      pendingVisitDeltaRef.current = 0;
      dirtyRef.current = false;

      const nextSelected =
        override?.selectedOption !== undefined ? override.selectedOption : target.selectedOption;
      const nextPalette =
        override?.paletteState !== undefined ? override.paletteState : target.paletteState;

      const payload: Record<string, unknown> = {
        selectedOption: nextSelected,
        paletteState: nextPalette,
      };
      if (deltaMs > 0) {
        payload.timeSpentMsDelta = clampTimeDelta(deltaMs);
      }
      if (visitDelta > 0) {
        payload.visitCountDelta = visitDelta;
      }

      setSaveState('saving');
      try {
        const res = await fetch(
          `/api/competitive/attempts/${attemptId}/responses/${target.questionId}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
          if (errJson.code === 'ATTEMPT_ALREADY_SUBMITTED') {
            setRedirecting(true);
            router.replace(`/india/ctet/analysis/${attemptId}`);
            return false;
          }
          throw new Error(errJson.error || 'Failed to save response.');
        }

        const json = (await res.json()) as { data?: CompetitiveAttemptResponse };
        if (json.data) {
          const saved = json.data;
          updateResponsesSync((prev) =>
            prev.map((item) =>
              item.questionId === saved.questionId
                ? {
                    ...item,
                    timeSpentMs: saved.timeSpentMs,
                    visitCount: saved.visitCount,
                  }
                : item,
            ),
          );
        }
        setSaveState('saved');
        setBannerError(null);
        return true;
      } catch (err) {
        // Restore un-flushed time so it is not lost on retry
        accumulatedMsRef.current += deltaMs;
        if (visitDelta > 0) {
          pendingVisitDeltaRef.current += visitDelta;
        }
        dirtyRef.current = true;
        setSaveState('error');
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Unable to sync your response. Check your connection.',
        );
        return false;
      }
    },
    [attemptId, consumeElapsedMs, router, updateResponsesSync],
  );

  const scheduleDebouncedFlush = useCallback(
    (index: number) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void flushResponse(index);
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [flushResponse],
  );

  // Submit flow (manual confirmation or auto-submit at 00:00)
  const executeSubmit = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setBannerError(null);

      try {
        // Flush active question's pending answer & time delta first
        const flushed = await flushResponse(currentIndexRef.current);
        if (!force && !flushed) {
          submittingRef.current = false;
          setSubmitting(false);
          setSubmitModalOpen(false);
          return;
        }

        const res = await fetch(`/api/competitive/attempts/${attemptId}/submit`, {
          method: 'POST',
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };

        if (!res.ok && json.code !== 'ATTEMPT_ALREADY_SUBMITTED') {
          throw new Error(json.error || 'Failed to submit test.');
        }

        setRedirecting(true);
        router.replace(`/india/ctet/analysis/${attemptId}`);
      } catch (err) {
        submittingRef.current = false;
        setSubmitting(false);
        setBannerError(err instanceof Error ? err.message : 'Unable to submit test.');
      }
    },
    [attemptId, flushResponse, router],
  );

  // Initial load
  useEffect(() => {
    let active = true;
    async function loadAttempt() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/competitive/attempts/${attemptId}`, {
          cache: 'no-store',
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: AttemptBundleResponse;
          error?: string;
        };
        if (!res.ok || !json.data) {
          throw new Error(json.error || 'Could not load this CBT attempt.');
        }
        if (!active) return;

        const bundle = json.data;
        if (bundle.attempt.status === 'SUBMITTED') {
          setRedirecting(true);
          router.replace(`/india/ctet/analysis/${bundle.attempt.id}`);
          return;
        }

        const orderedResponses = [...bundle.responses].sort((a, b) => a.position - b.position);
        const startIdx = Math.max(
          0,
          orderedResponses.findIndex((r) => r.paletteState === 'NOT_VISITED'),
        );

        // Mark initial landing question as visited (NOT_ANSWERED if it was NOT_VISITED)
        const initializedResponses = orderedResponses.map((r, idx) => {
          if (idx === startIdx && r.paletteState === 'NOT_VISITED') {
            return { ...r, paletteState: 'NOT_ANSWERED' as CbtPaletteState };
          }
          return r;
        });

        setAttempt(bundle.attempt);
        setQuestions(bundle.questions);
        setResponses(initializedResponses);
        responsesRef.current = initializedResponses;
        setCurrentIndex(startIdx);
        currentIndexRef.current = startIdx;

        const initialRemaining = computeRemainingSeconds(bundle.attempt);
        setRemainingSeconds(initialRemaining);

        accumulatedMsRef.current = 0;
        pendingVisitDeltaRef.current = 1;
        dirtyRef.current = orderedResponses[startIdx]?.paletteState === 'NOT_VISITED';
        activeStartMsRef.current =
          typeof document !== 'undefined' && document.visibilityState === 'hidden'
            ? null
            : Date.now();
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load CBT session.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadAttempt();
    return () => {
      active = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [attemptId, router]);

  // Pause per-question active timing when tab is hidden
  useEffect(() => {
    if (!attempt || redirecting) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (activeStartMsRef.current !== null) {
          accumulatedMsRef.current += Math.max(0, Date.now() - activeStartMsRef.current);
          activeStartMsRef.current = null;
        }
      } else if (!submittingRef.current) {
        activeStartMsRef.current = Date.now();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [attempt, redirecting]);

  // Live countdown timer synced to attempt.startedAt + durationMinutes
  useEffect(() => {
    if (!attempt || redirecting) return;

    const tick = () => {
      const next = computeRemainingSeconds(attempt);
      setRemainingSeconds(next);
      if (next <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void executeSubmit({ force: true });
      }
    };

    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [attempt, redirecting, executeSubmit]);

  // Escape key closes modal or mobile drawer
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (submitModalOpen && !submitting) setSubmitModalOpen(false);
        if (paletteDrawerOpen) setPaletteDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submitModalOpen, submitting, paletteDrawerOpen]);

  // Navigate to a specific question index, flushing the current question first
  const navigateToIndex = useCallback(
    async (
      targetIndex: number,
      currentOverride?: {
        selectedOption?: McqOptionKey | null;
        paletteState?: CbtPaletteState;
      },
    ) => {
      const total = responsesRef.current.length;
      if (
        navigatingRef.current ||
        submittingRef.current ||
        total === 0 ||
        targetIndex < 0 ||
        targetIndex >= total
      ) {
        return;
      }

      navigatingRef.current = true;
      try {
        const prevIndex = currentIndexRef.current;

        // Apply override optimistically to previous question before flushing
        if (currentOverride) {
          updateResponsesSync((prev) =>
            prev.map((item, idx) =>
              idx === prevIndex
                ? {
                    ...item,
                    selectedOption:
                      currentOverride.selectedOption !== undefined
                        ? currentOverride.selectedOption
                        : item.selectedOption,
                    paletteState:
                      currentOverride.paletteState !== undefined
                        ? currentOverride.paletteState
                        : item.paletteState,
                  }
                : item,
            ),
          );
        }

        // Flush current question; halt navigation if flush fails or attempt is already submitted
        const flushed = await flushResponse(prevIndex, currentOverride);
        if (!flushed) {
          return;
        }

        if (targetIndex === prevIndex) {
          return;
        }

        // Transition target from NOT_VISITED -> NOT_ANSWERED upon landing
        const targetResp = responsesRef.current[targetIndex];
        const wasNotVisited = targetResp?.paletteState === 'NOT_VISITED';
        if (wasNotVisited) {
          updateResponsesSync((prev) =>
            prev.map((item, idx) =>
              idx === targetIndex ? { ...item, paletteState: 'NOT_ANSWERED' } : item,
            ),
          );
        }

        setCurrentIndex(targetIndex);
        currentIndexRef.current = targetIndex;
        accumulatedMsRef.current = 0;
        pendingVisitDeltaRef.current = 1;
        dirtyRef.current = wasNotVisited;
        activeStartMsRef.current =
          typeof document !== 'undefined' && document.visibilityState === 'hidden'
            ? null
            : Date.now();
        setPaletteDrawerOpen(false);
      } finally {
        navigatingRef.current = false;
      }
    },
    [flushResponse, updateResponsesSync],
  );

  // Select an MCQ option (A-D)
  const handleSelectOption = (optionKey: McqOptionKey) => {
    if (!activeResponse || submitting) return;
    const nextPalette: CbtPaletteState =
      activeResponse.paletteState === 'MARKED_REVIEW' ||
      activeResponse.paletteState === 'ANSWERED_MARKED'
        ? 'ANSWERED_MARKED'
        : 'ANSWERED';

    updateResponsesSync((prev) =>
      prev.map((item, idx) =>
        idx === currentIndex
          ? { ...item, selectedOption: optionKey, paletteState: nextPalette }
          : item,
      ),
    );
    dirtyRef.current = true;
    scheduleDebouncedFlush(currentIndex);
  };

  // Clear Response
  const handleClearResponse = () => {
    if (!activeResponse || submitting) return;
    const nextPalette: CbtPaletteState =
      activeResponse.paletteState === 'ANSWERED_MARKED' ||
      activeResponse.paletteState === 'MARKED_REVIEW'
        ? 'MARKED_REVIEW'
        : 'NOT_ANSWERED';

    updateResponsesSync((prev) =>
      prev.map((item, idx) =>
        idx === currentIndex
          ? { ...item, selectedOption: null, paletteState: nextPalette }
          : item,
      ),
    );
    dirtyRef.current = true;
    void flushResponse(currentIndex, { selectedOption: null, paletteState: nextPalette });
  };

  // Mark for Review & Next
  const handleMarkAndNext = () => {
    if (!activeResponse || submitting) return;
    const nextPalette: CbtPaletteState =
      activeResponse.selectedOption !== null ? 'ANSWERED_MARKED' : 'MARKED_REVIEW';
    const nextIndex = currentIndex < responses.length - 1 ? currentIndex + 1 : currentIndex;
    void navigateToIndex(nextIndex, {
      selectedOption: activeResponse.selectedOption,
      paletteState: nextPalette,
    });
  };

  // Save & Next
  const handleSaveAndNext = () => {
    if (!activeResponse || submitting) return;
    const nextPalette: CbtPaletteState =
      activeResponse.selectedOption !== null ? 'ANSWERED' : 'NOT_ANSWERED';
    const nextIndex = currentIndex < responses.length - 1 ? currentIndex + 1 : currentIndex;
    void navigateToIndex(nextIndex, {
      selectedOption: activeResponse.selectedOption,
      paletteState: nextPalette,
    });
  };

  // Aggregate 5-state palette counts across the entire attempt
  const paletteCounts = useMemo(() => {
    const counts: Record<CbtPaletteState, number> = {
      NOT_VISITED: 0,
      NOT_ANSWERED: 0,
      ANSWERED: 0,
      MARKED_REVIEW: 0,
      ANSWERED_MARKED: 0,
    };
    for (const r of responses) {
      counts[r.paletteState] += 1;
    }
    return counts;
  }, [responses]);

  const totalAnswered = paletteCounts.ANSWERED + paletteCounts.ANSWERED_MARKED;

  const sectionSummaries = useMemo(() => {
    return sections.map((sec) => {
      let answered = 0;
      let marked = 0;
      let notVisited = 0;
      for (const idx of sec.indices) {
        const state = responses[idx]?.paletteState;
        if (state === 'ANSWERED' || state === 'ANSWERED_MARKED') answered += 1;
        if (state === 'MARKED_REVIEW' || state === 'ANSWERED_MARKED') marked += 1;
        if (state === 'NOT_VISITED') notVisited += 1;
      }
      return {
        ...sec,
        total: sec.indices.length,
        answered,
        marked,
        notVisited,
      };
    });
  }, [sections, responses]);

  // --- LOADING / REDIRECTING / ERROR STATES ---
  if (loading || redirecting) {
    return (
      <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-[#4b5563]">
          <Loader2 size={18} className="animate-spin text-[#1d4ed8]" />
          <span>
            {redirecting
              ? 'Opening your CTET performance analysis...'
              : 'Loading CBT examination environment...'}
          </span>
        </div>
      </div>
    );
  }

  if (loadError || !attempt || responses.length === 0) {
    return (
      <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-lg border border-[#e5e7eb] bg-[#ffffff] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} className="text-[#b91c1c] mt-0.5 shrink-0" />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-[#111827]">
                Unable to load CBT session
              </h1>
              <p className="text-sm text-[#4b5563]">
                {loadError || 'This attempt has no questions available.'}
              </p>
            </div>
          </div>
          <div className="pt-2 flex items-center gap-3">
            <Link
              href="/india/ctet"
              className="px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white transition-colors"
            >
              Return to CTET Hub
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isLowTime =
    remainingSeconds !== null && remainingSeconds <= LOW_TIME_WARNING_SECONDS;
  const hasHindi = Boolean(activeQuestion?.content.hi);
  const localized =
    language === 'hi' && activeQuestion?.content.hi
      ? activeQuestion.content.hi
      : activeQuestion?.content.en;

  const paletteIndices =
    paletteScope === 'section' && activeSection
      ? activeSection.indices
      : responses.map((_, idx) => idx);

  const renderPaletteContent = () => (
    <div className="flex flex-col h-full bg-[#ffffff]">
      {/* 5-State NTA Legend */}
      <div className="p-4 border-b border-[#e5e7eb] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#111827]">Question Palette</h2>
          <span className="text-xs text-[#6b7280] tabular-nums">
            {totalAnswered}/{responses.length} answered
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] text-[#374151]">
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded border border-[#86efac] bg-[#dcfce7] text-[#166534] inline-flex items-center justify-center font-semibold tabular-nums shrink-0">
              {paletteCounts.ANSWERED}
            </span>
            <span className="truncate">Answered</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded border border-[#fca5a5] bg-[#fee2e2] text-[#991b1b] inline-flex items-center justify-center font-semibold tabular-nums shrink-0">
              {paletteCounts.NOT_ANSWERED}
            </span>
            <span className="truncate">Not Answered</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded border border-[#d1d5db] bg-[#f3f4f6] text-[#374151] inline-flex items-center justify-center font-semibold tabular-nums shrink-0">
              {paletteCounts.NOT_VISITED}
            </span>
            <span className="truncate">Not Visited</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded border border-[#d8b4fe] bg-[#f3e8ff] text-[#6b21a8] inline-flex items-center justify-center font-semibold tabular-nums shrink-0">
              {paletteCounts.MARKED_REVIEW}
            </span>
            <span className="truncate">Marked</span>
          </div>
          <div className="col-span-2 flex items-center gap-2">
            <span className="relative h-5 w-5 rounded border border-[#a855f7] bg-[#f3e8ff] text-[#581c87] inline-flex items-center justify-center font-semibold tabular-nums shrink-0">
              {paletteCounts.ANSWERED_MARKED}
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#16a34a] ring-1 ring-white"
                aria-hidden="true"
              />
            </span>
            <span className="truncate">Answered &amp; Marked for Review</span>
          </div>
        </div>
      </div>

      {/* Scope toggle when multiple sections exist */}
      {sections.length > 1 && (
        <div className="px-4 py-2.5 border-b border-[#e5e7eb] bg-[#fafaf8] flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#374151] truncate">
            {paletteScope === 'section' ? activeSection?.label : 'All Sections'}
          </span>
          <div className="inline-flex rounded border border-[#e5e7eb] bg-[#ffffff] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPaletteScope('section')}
              className={`px-2 py-0.5 rounded font-medium transition-colors ${
                paletteScope === 'section'
                  ? 'bg-[#111827] text-white'
                  : 'text-[#4b5563] hover:text-[#111827]'
              }`}
            >
              Section
            </button>
            <button
              type="button"
              onClick={() => setPaletteScope('all')}
              className={`px-2 py-0.5 rounded font-medium transition-colors ${
                paletteScope === 'all'
                  ? 'bg-[#111827] text-white'
                  : 'text-[#4b5563] hover:text-[#111827]'
              }`}
            >
              All
            </button>
          </div>
        </div>
      )}

      {/* Numbered Question Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-5 gap-2">
          {paletteIndices.map((idx) => {
            const resp = responses[idx];
            if (!resp) return null;
            const isCurrent = idx === currentIndex;
            const isAnsweredMarked = resp.paletteState === 'ANSWERED_MARKED';
            return (
              <button
                key={resp.id}
                type="button"
                onClick={() => void navigateToIndex(idx)}
                aria-label={`Question ${resp.position}, ${resp.paletteState.toLowerCase().replace(/_/g, ' ')}`}
                aria-current={isCurrent ? 'step' : undefined}
                className={`relative h-9 rounded border text-xs tabular-nums transition-colors flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] ${paletteTileClasses(
                  resp.paletteState,
                  isCurrent,
                )}`}
              >
                {resp.position}
                {isAnsweredMarked && (
                  <span
                    className="absolute bottom-0.5 right-0.5 h-2 w-2 rounded-full bg-[#16a34a] ring-1 ring-white"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Palette Footer Submit Action */}
      <div className="p-4 border-t border-[#E5E2DA] bg-[#F7F6F2]">
        <button
          type="button"
          disabled={submitting}
          onClick={() => {
            setPaletteDrawerOpen(false);
            setSubmitModalOpen(true);
          }}
          className="w-full py-2.5 px-4 min-h-[44px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-xs font-semibold text-white transition-colors disabled:opacity-50"
        >
          Submit Test
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F7F6F2] text-[#18181B] selection:bg-[#CCFBF1] selection:text-[#115E59] overflow-hidden">
      {/* Top Examination Header Bar */}
      <header className="shrink-0 bg-[#FFFFFF] border-b border-[#E5E2DA] px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="min-w-0">
            <h1 className="text-xs sm:text-[15px] font-semibold tracking-tight text-[#18181B] truncate">
              {attempt.title}
            </h1>
            <p className="text-[11px] text-[#71717A] tabular-nums hidden sm:block">
              {attempt.paperCode === 'PAPER_1' ? 'Paper 1 (Classes I–V)' : 'Paper 2 (Classes VI–VIII)'}{' '}
              · {totalAnswered} of {responses.length} answered
              {saveState === 'saving' && ' · Saving...'}
              {saveState === 'saved' && ' · Saved'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Language Indicator / Toggle */}
          {hasHindi ? (
            <div
              className="inline-flex rounded-md border border-[#E5E2DA] bg-[#F7F6F2] p-0.5 text-xs"
              role="group"
              aria-label="Question language"
            >
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  language === 'en'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  language === 'hi'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                हिन्दी
              </button>
            </div>
          ) : (
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md border border-[#E5E2DA] bg-[#F7F6F2] text-xs font-medium text-[#3F3F46]">
              English
            </span>
          )}

          {/* Live Countdown Timer */}
          <div
            aria-live="off"
            aria-label="Remaining time"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md border text-xs sm:text-sm font-semibold tabular-nums ${
              isLowTime
                ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                : 'bg-[#F7F6F2] border-[#E5E2DA] text-[#18181B]'
            }`}
          >
            <Clock size={14} className={isLowTime ? 'text-[#B45309]' : 'text-[#52525B]'} />
            <span>{remainingSeconds !== null ? formatCountdown(remainingSeconds) : '--:--:--'}</span>
          </div>

          {/* Mobile Palette Drawer Trigger */}
          <button
            type="button"
            onClick={() => setPaletteDrawerOpen(true)}
            aria-label="Open question palette"
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-md border border-[#D4D4D8] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-xs font-medium text-[#18181B]"
          >
            <LayoutGrid size={14} />
            <span className="tabular-nums">
              {totalAnswered}/{responses.length}
            </span>
          </button>

          {/* Submit Test Button */}
          <button
            type="button"
            disabled={submitting}
            onClick={() => setSubmitModalOpen(true)}
            className="px-3 sm:px-3.5 py-1.5 min-h-[36px] rounded-md bg-[#0F766E] hover:bg-[#115E59] text-xs sm:text-sm font-semibold text-white transition-colors disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </header>

      {/* Section Tabs Row */}
      <nav
        aria-label="Examination sections"
        className="shrink-0 bg-[#FFFFFF] border-b border-[#E5E2DA] px-3 sm:px-6 flex items-center gap-1 overflow-x-auto"
      >
        {sectionSummaries.map((sec) => {
          const isActive = sec.subjectId === activeSubjectId;
          return (
            <button
              key={sec.subjectId}
              type="button"
              onClick={() => {
                if (sec.indices.length > 0 && !isActive) {
                  void navigateToIndex(sec.indices[0]);
                }
              }}
              className={`relative px-3 py-2.5 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 border-b-2 ${
                isActive
                  ? 'border-[#0F766E] text-[#0F766E]'
                  : 'border-transparent text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              <span>{sec.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
                  isActive
                    ? 'bg-[#F0FDFA] text-[#0F766E]'
                    : 'bg-[#F4F3EE] text-[#52525B]'
                }`}
              >
                {sec.answered}/{sec.total}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Optional Sync Error Banner */}
      {bannerError && (
        <div
          role="alert"
          className="shrink-0 px-4 sm:px-6 py-2 bg-[#fef2f2] border-b border-[#fecaca] text-xs text-[#991b1b] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{bannerError}</span>
          </div>
          <button
            type="button"
            onClick={() => void flushResponse(currentIndex)}
            className="font-semibold underline hover:no-underline shrink-0"
          >
            Retry sync
          </button>
        </div>
      )}

      {/* Main Split Workspace: Question Area + Right Palette */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left / Center Question Pane */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
            {activeResponse && activeQuestion && localized && (
              <div className="max-w-3xl mx-auto space-y-6">
                {/* Question Meta Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#e5e7eb]">
                  <div className="flex items-center gap-3">
                    <span className="text-base font-semibold text-[#111827] tabular-nums">
                      Q.{activeResponse.position}
                    </span>
                    <span className="text-xs text-[#6b7280]">
                      {getSubjectLabel(activeQuestion.subjectId)}
                    </span>
                    {(activeResponse.paletteState === 'MARKED_REVIEW' ||
                      activeResponse.paletteState === 'ANSWERED_MARKED') && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#d8b4fe] bg-[#f3e8ff] text-[11px] font-medium text-[#6b21a8]">
                        <Bookmark size={11} />
                        Marked for Review
                      </span>
                    )}
                  </div>

                  <div className="inline-flex items-center gap-2 text-xs tabular-nums">
                    <span className="px-2 py-0.5 rounded border border-[#e5e7eb] bg-[#ffffff] text-[#374151] font-medium">
                      +{activeQuestion.marks} /{' '}
                      {activeQuestion.negativeMarks > 0
                        ? `-${activeQuestion.negativeMarks}`
                        : '0'}
                    </span>
                  </div>
                </div>

                {/* Authentic CBSE Question Screenshot (when available) + Readable Stem */}
                <div className="space-y-4">
                  {activeQuestion.diagramUrl ? (
                    <div className="rounded-xl border border-[#E5E2DA] bg-[#FFFFFF] p-2.5 sm:p-4 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                        <span>{activeQuestion.sourceCitation || 'Official CBSE CTET Paper'}</span>
                        <span>Tap image to view full size</span>
                      </div>
                      <a
                        href={activeQuestion.diagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-x-auto"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeQuestion.diagramUrl}
                          alt={`Official CBSE question ${activeResponse.position}`}
                          className="w-full h-auto max-h-[420px] object-contain rounded bg-[#FFFFFF]"
                        />
                      </a>
                    </div>
                  ) : (
                    <QuestionText
                      text={localized.stem}
                      className="text-[15px] sm:text-base leading-relaxed text-[#18181B] max-w-[70ch]"
                    />
                  )}
                </div>

                {/* Answer Selector: Clean 1-4 OMR Keypad when CBSE screenshot is shown, full cards for text-only questions */}
                {activeQuestion.diagramUrl ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-[#52525B]">
                      Select your answer (matches options 1–4 in the paper above):
                    </p>
                    <div
                      role="radiogroup"
                      aria-label={`Options for Question ${activeResponse.position}`}
                      className="grid grid-cols-4 gap-2.5 sm:gap-3"
                    >
                      {(['A', 'B', 'C', 'D'] as const).map((optKey, idx) => {
                        const isSelected = activeResponse.selectedOption === optKey;
                        return (
                          <button
                            key={optKey}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={submitting}
                            onClick={() => handleSelectOption(optKey)}
                            className={`min-h-[56px] rounded-xl border-2 text-lg font-bold tabular-nums transition-colors flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-1 ${
                              isSelected
                                ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                : 'border-[#E5E2DA] bg-[#FFFFFF] hover:border-[#0F766E] hover:bg-[#F0FDFA] text-[#18181B]'
                            }`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label={`Options for Question ${activeResponse.position}`}
                    className="space-y-2.5 pt-1"
                  >
                    {localized.options.map((opt, idx) => {
                      const isSelected = activeResponse.selectedOption === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={submitting}
                          onClick={() => handleSelectOption(opt.key)}
                          className={`w-full text-left px-4 py-3.5 min-h-[52px] rounded-xl border transition-colors flex items-start gap-3 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-1 ${
                            isSelected
                              ? 'border-[#0F766E] bg-[#F0FDFA] text-[#18181B]'
                              : 'border-[#E5E2DA] bg-[#FFFFFF] hover:border-[#A1A1AA] hover:bg-[#FAF9F5] text-[#18181B]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 h-5 w-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                : 'border-[#A1A1AA] bg-[#FFFFFF]'
                            }`}
                          >
                            {isSelected && <Check size={12} strokeWidth={3} />}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#52525B] mt-0.5 shrink-0">
                            ({idx + 1})
                          </span>
                          <span className="flex-1 text-sm sm:text-[15px] leading-relaxed">
                            <QuestionText text={opt.text} inline />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom CBT Action Bar (Mobile-First Touch Ergonomics) */}
          <footer className="shrink-0 bg-[#FFFFFF] border-t border-[#E5E2DA] px-3 sm:px-8 py-2.5 sm:py-3">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0 || submitting}
                  onClick={() => void navigateToIndex(currentIndex - 1)}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 min-h-[42px] rounded-lg border border-[#D4D4D8] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-xs font-medium text-[#3F3F46] transition-colors disabled:opacity-40"
                >
                  <ChevronLeft size={14} />
                  <span className="hidden sm:inline">Previous</span>
                </button>

                <button
                  type="button"
                  disabled={!activeResponse?.selectedOption || submitting}
                  onClick={handleClearResponse}
                  className="px-2.5 sm:px-3 py-2 min-h-[42px] rounded-lg border border-[#D4D4D8] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-xs font-medium text-[#3F3F46] transition-colors disabled:opacity-40"
                >
                  Clear
                </button>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleMarkAndNext}
                  className="px-2.5 sm:px-3.5 py-2 min-h-[42px] rounded-lg border border-[#D8B4FE] bg-[#FAF5FF] hover:bg-[#F3E8FF] text-xs font-medium text-[#6B21A8] transition-colors disabled:opacity-50"
                >
                  <span className="sm:hidden">Mark</span>
                  <span className="hidden sm:inline">Mark for Review &amp; Next</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSaveAndNext}
                  className="inline-flex items-center gap-1 px-3.5 sm:px-4 py-2 min-h-[42px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-xs font-semibold text-white transition-colors disabled:opacity-50"
                >
                  <span>
                    {currentIndex === responses.length - 1 ? 'Save' : 'Save & Next'}
                  </span>
                  {currentIndex < responses.length - 1 && <ChevronRight size={14} />}
                </button>
              </div>
            </div>
          </footer>
        </div>

        {/* Desktop Right Question Palette */}
        <aside
          aria-label="Question palette"
          className="hidden lg:flex lg:flex-col w-80 shrink-0 border-l border-[#e5e7eb] bg-[#ffffff]"
        >
          {renderPaletteContent()}
        </aside>
      </div>

      {/* Mobile Collapsible Palette Drawer */}
      {paletteDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex justify-end bg-black/30"
          role="dialog"
          aria-modal="true"
          aria-label="Question palette drawer"
        >
          <div
            className="flex-1"
            onClick={() => setPaletteDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="w-80 max-w-[85vw] h-full bg-[#ffffff] border-l border-[#e5e7eb] flex flex-col">
            <div className="px-4 h-12 border-b border-[#e5e7eb] flex items-center justify-between">
              <span className="text-sm font-semibold text-[#111827]">Question Palette</span>
              <button
                type="button"
                onClick={() => setPaletteDrawerOpen(false)}
                aria-label="Close palette"
                className="p-1.5 rounded-md text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderPaletteContent()}</div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {submitModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
        >
          <div className="w-full max-w-lg rounded-lg border border-[#e5e7eb] bg-[#ffffff] shadow-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#e5e7eb] flex items-center justify-between">
              <h2 id="submit-modal-title" className="text-base font-semibold text-[#111827]">
                Submit Examination?
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSubmitModalOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded text-[#6b7280] hover:text-[#111827] disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm text-[#4b5563] leading-relaxed">
                Review your response summary before submitting. Once submitted, your answers
                will be scored and you will be redirected to the analysis report.
              </p>

              {/* Overall Status Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-md border border-[#86efac] bg-[#dcfce7]/60 p-3">
                  <div className="text-lg font-semibold text-[#166534] tabular-nums">
                    {totalAnswered}
                  </div>
                  <div className="text-[11px] font-medium text-[#166534]">Answered</div>
                </div>
                <div className="rounded-md border border-[#fca5a5] bg-[#fee2e2]/60 p-3">
                  <div className="text-lg font-semibold text-[#991b1b] tabular-nums">
                    {paletteCounts.NOT_ANSWERED}
                  </div>
                  <div className="text-[11px] font-medium text-[#991b1b]">Not Answered</div>
                </div>
                <div className="rounded-md border border-[#d8b4fe] bg-[#f3e8ff]/60 p-3">
                  <div className="text-lg font-semibold text-[#6b21a8] tabular-nums">
                    {paletteCounts.MARKED_REVIEW + paletteCounts.ANSWERED_MARKED}
                  </div>
                  <div className="text-[11px] font-medium text-[#6b21a8]">Marked</div>
                </div>
                <div className="rounded-md border border-[#d1d5db] bg-[#f3f4f6] p-3">
                  <div className="text-lg font-semibold text-[#374151] tabular-nums">
                    {paletteCounts.NOT_VISITED}
                  </div>
                  <div className="text-[11px] font-medium text-[#374151]">Not Visited</div>
                </div>
              </div>

              {/* Section-wise Breakdown */}
              {sectionSummaries.length > 1 && (
                <div className="border border-[#e5e7eb] rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#fafaf8] border-b border-[#e5e7eb] text-[#4b5563]">
                      <tr>
                        <th className="text-left font-medium px-3 py-2">Section</th>
                        <th className="text-right font-medium px-3 py-2">Answered</th>
                        <th className="text-right font-medium px-3 py-2">Marked</th>
                        <th className="text-right font-medium px-3 py-2">Not Visited</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5e7eb] tabular-nums">
                      {sectionSummaries.map((sec) => (
                        <tr key={sec.subjectId}>
                          <td className="px-3 py-2 font-medium text-[#111827]">{sec.label}</td>
                          <td className="px-3 py-2 text-right text-[#166534]">
                            {sec.answered}/{sec.total}
                          </td>
                          <td className="px-3 py-2 text-right text-[#6b21a8]">{sec.marked}</td>
                          <td className="px-3 py-2 text-right text-[#6b7280]">
                            {sec.notVisited}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {remainingSeconds !== null && (
                <p className="text-xs text-[#6b7280] tabular-nums">
                  Time remaining: <span className="font-semibold text-[#111827]">{formatCountdown(remainingSeconds)}</span>
                </p>
              )}
            </div>

            <div className="px-6 py-4 bg-[#fafaf8] border-t border-[#e5e7eb] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSubmitModalOpen(false)}
                className="px-4 py-2 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f9fafb] text-xs font-medium text-[#374151] transition-colors disabled:opacity-40"
              >
                Return to Test
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeSubmit()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-semibold text-white transition-colors disabled:opacity-50"
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                <span>{submitting ? 'Submitting...' : 'Confirm & Submit'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
