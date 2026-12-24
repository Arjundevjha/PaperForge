'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight } from 'lucide-react';
import type {
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveDifficulty,
  CompetitiveQuestion,
  CompetitiveSubjectDef,
  CtetPaper2Stream,
  CtetPaperCode,
  McqOptionKey,
} from '@paperforge/competitive';

type DrillQuestion = Omit<CompetitiveQuestion, 'correctOption' | 'content'> & {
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

interface ActiveDrillState {
  attempt: CompetitiveAttempt;
  responses: CompetitiveAttemptResponse[];
  questions: DrillQuestion[];
}

type PracticeMode = 'INSTANT' | 'TIMED_CBT';
type DifficultyFilter = 'ALL' | CompetitiveDifficulty;
type StreamFilter = 'ALL' | CtetPaper2Stream;

const QUESTION_COUNTS = [5, 10, 15, 20] as const;

export function TopicalPractice() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialPaper =
    searchParams.get('paper') === 'PAPER_2' ? 'PAPER_2' : 'PAPER_1';
  const initialStreamParam = searchParams.get('stream');
  const initialStream: StreamFilter =
    initialStreamParam === 'math_sci_p2' || initialStreamParam === 'social_studies'
      ? initialStreamParam
      : 'ALL';
  const initialSubject = searchParams.get('subject') || 'ALL';
  const initialChapter = searchParams.get('chapter') || 'ALL';
  const resumeAttemptId = searchParams.get('attemptId');

  const [syllabus, setSyllabus] = useState<CompetitiveSubjectDef[]>([]);
  const [loadingSyllabus, setLoadingSyllabus] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filter state
  const [paperCode, setPaperCode] = useState<CtetPaperCode>(initialPaper);
  const [streamFilter, setStreamFilter] = useState<StreamFilter>(initialStream);
  const [subjectId, setSubjectId] = useState<string>(initialSubject);
  const [chapterId, setChapterId] = useState<string>(initialChapter);
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('ALL');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('INSTANT');
  const [starting, setStarting] = useState(false);

  // Active Practice Round state
  const [drill, setDrill] = useState<ActiveDrillState | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [savingOption, setSavingOption] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const questionShownAtRef = useRef<number>(Date.now());

  useEffect(() => {
    let active = true;
    async function loadSyllabus() {
      setLoadingSyllabus(true);
      try {
        const res = await fetch('/api/competitive/exams', { cache: 'no-store' });
        const json = (await res.json()) as {
          syllabus?: CompetitiveSubjectDef[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || 'Failed to load CTET syllabus.');
        }
        if (active) {
          setSyllabus(json.syllabus ?? []);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load CTET syllabus.');
        }
      } finally {
        if (active) setLoadingSyllabus(false);
      }
    }
    loadSyllabus();
    return () => {
      active = false;
    };
  }, []);

  // Optional resume of an in-progress TOPICAL_PRACTICE attempt via ?attemptId=...
  useEffect(() => {
    if (!resumeAttemptId) return;
    let active = true;
    async function loadExistingAttempt() {
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/competitive/attempts/${resumeAttemptId}`, {
          cache: 'no-store',
        });
        const json = (await res.json()) as {
          data?: ActiveDrillState;
          error?: string;
        };
        if (!res.ok || !json.data) {
          throw new Error(json.error || 'Could not resume topical practice attempt.');
        }
        if (!active) return;
        if (json.data.attempt.status === 'SUBMITTED') {
          router.replace(`/india/ctet/analysis/${json.data.attempt.id}`);
          return;
        }
        if (
          json.data.attempt.mode === 'CBT_FULL' ||
          json.data.attempt.mode === 'CBT_SECTIONAL'
        ) {
          router.replace(`/india/ctet/cbt/${json.data.attempt.id}`);
          return;
        }
        setDrill(json.data);
        const firstUnanswered = json.data.responses.findIndex((r) => r.selectedOption === null);
        setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
        questionShownAtRef.current = Date.now();
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load practice session.');
        }
      }
    }
    loadExistingAttempt();
    return () => {
      active = false;
    };
  }, [resumeAttemptId, router]);

  const availableSubjects = useMemo(() => {
    return syllabus.filter((subject) => {
      if (!subject.paperCodes.includes(paperCode)) return false;
      if (paperCode === 'PAPER_2' && streamFilter !== 'ALL' && subject.stream) {
        return subject.stream === streamFilter;
      }
      return true;
    });
  }, [syllabus, paperCode, streamFilter]);

  const selectedSubject = useMemo(
    () => availableSubjects.find((s) => s.id === subjectId) ?? null,
    [availableSubjects, subjectId],
  );

  const availableChapters = useMemo(
    () => selectedSubject?.chapters ?? [],
    [selectedSubject],
  );

  // Reset subject/chapter if they no longer belong to the active paper/stream
  useEffect(() => {
    if (loadingSyllabus || syllabus.length === 0) return;
    if (subjectId !== 'ALL' && !availableSubjects.some((s) => s.id === subjectId)) {
      setSubjectId('ALL');
      setChapterId('ALL');
    }
  }, [loadingSyllabus, syllabus.length, availableSubjects, subjectId]);

  useEffect(() => {
    if (loadingSyllabus || syllabus.length === 0) return;
    if (chapterId !== 'ALL' && !availableChapters.some((c) => c.id === chapterId)) {
      setChapterId('ALL');
    }
  }, [loadingSyllabus, syllabus.length, availableChapters, chapterId]);

  const subjectLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of syllabus) map.set(s.id, s.name);
    return map;
  }, [syllabus]);

  const chapterLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of syllabus) {
      for (const c of s.chapters) map.set(c.id, c.name);
    }
    return map;
  }, [syllabus]);

  const handleStartPractice = async () => {
    setErrorMsg(null);
    setStarting(true);

    try {
      const mode = practiceMode === 'INSTANT' ? 'TOPICAL_PRACTICE' : 'CBT_SECTIONAL';
      const payload: Record<string, unknown> = {
        examId: 'ctet',
        mode,
        paperCode,
        questionCount,
      };

      if (paperCode === 'PAPER_2' && streamFilter !== 'ALL') {
        payload.stream = streamFilter;
      }
      if (subjectId !== 'ALL') {
        payload.subjectIds = [subjectId];
      }
      if (chapterId !== 'ALL') {
        payload.chapterIds = [chapterId];
      }
      if (difficulty !== 'ALL') {
        payload.difficulty = difficulty;
      }
      if (mode === 'CBT_SECTIONAL') {
        payload.durationMinutes = Math.max(10, questionCount);
      }

      const res = await fetch('/api/competitive/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        data?: ActiveDrillState;
        error?: string;
      };

      if (!res.ok || !json.data?.attempt?.id) {
        throw new Error(json.error || 'No questions matched the selected filters.');
      }

      if (mode === 'CBT_SECTIONAL') {
        router.push(`/india/ctet/cbt/${json.data.attempt.id}`);
        return;
      }

      setDrill(json.data);
      setCurrentIndex(0);
      setLanguage('en');
      questionShownAtRef.current = Date.now();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start practice session.');
    } finally {
      setStarting(false);
    }
  };

  const handleSelectOption = async (optionKey: McqOptionKey | null) => {
    if (!drill || savingOption) return;
    const currentResponse = drill.responses[currentIndex];
    const currentQuestion = drill.questions.find((q) => q.id === currentResponse?.questionId);
    if (!currentResponse || !currentQuestion) return;

    setSavingOption(true);
    setErrorMsg(null);
    const elapsedMs = Math.min(3_600_000, Math.max(1000, Date.now() - questionShownAtRef.current));

    // Optimistic update so 1-4 keypad feels instant during a practice round
    setDrill((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        responses: prev.responses.map((r) =>
          r.questionId === currentQuestion.id
            ? {
                ...r,
                selectedOption: optionKey,
                paletteState: optionKey ? 'ANSWERED' : 'NOT_ANSWERED',
              }
            : r,
        ),
      };
    });

    try {
      const patchRes = await fetch(
        `/api/competitive/attempts/${drill.attempt.id}/responses/${currentQuestion.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedOption: optionKey,
            paletteState: optionKey ? 'ANSWERED' : 'NOT_ANSWERED',
            timeSpentMsDelta: elapsedMs,
            visitCountDelta: 1,
          }),
        },
      );
      if (!patchRes.ok) {
        const errJson = (await patchRes.json()) as { error?: string };
        throw new Error(errJson.error || 'Failed to save answer.');
      }
      questionShownAtRef.current = Date.now();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not record response.');
    } finally {
      setSavingOption(false);
    }
  };

  const handleFinishDrill = async () => {
    if (!drill || finishing) return;
    setFinishing(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/competitive/attempts/${drill.attempt.id}/submit`, {
        method: 'POST',
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to submit practice drill.');
      }
      router.push(`/india/ctet/analysis/${drill.attempt.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not finish drill.');
      setFinishing(false);
    }
  };

  const goToQuestion = (index: number) => {
    if (!drill) return;
    if (index < 0 || index >= drill.responses.length) return;
    setCurrentIndex(index);
    questionShownAtRef.current = Date.now();
  };

  // --- ACTIVE PRACTICE ROUND VIEW (Marked at end of round with AI explanations) ---
  if (drill) {
    const total = drill.responses.length;
    const currentResponse = drill.responses[currentIndex];
    const currentQuestion = drill.questions.find(
      (q) => q.id === currentResponse?.questionId,
    );

    const answeredCount = drill.responses.filter((r) => r.selectedOption !== null).length;
    const currentSelection = currentResponse?.selectedOption ?? null;

    const localized =
      language === 'hi' && currentQuestion?.content.hi
        ? currentQuestion.content.hi
        : currentQuestion?.content.en;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5E2DA]">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">
              {drill.attempt.title}
            </h1>
            <p className="text-xs text-[#52525B] tabular-nums">
              Question {currentIndex + 1} of {total} · {answeredCount} of {total} answered · Marked at end of round
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {currentQuestion?.content.hi && (
              <div className="inline-flex rounded-md border border-[#E5E2DA] bg-[#FFFFFF] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    language === 'en' ? 'bg-[#0F766E] text-white' : 'text-[#52525B]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('hi')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    language === 'hi' ? 'bg-[#0F766E] text-white' : 'text-[#52525B]'
                  }`}
                >
                  हिन्दी
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={finishing}
              onClick={handleFinishDrill}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-xs sm:text-sm font-semibold text-white transition-colors disabled:opacity-50"
            >
              {finishing ? 'Marking Round...' : 'Finish & Mark Round'}
            </button>
          </div>
        </div>

        {/* Thin progress rule */}
        <div className="w-full h-1.5 rounded-full bg-[#ECEAE2] overflow-hidden">
          <div
            className="h-full bg-[#0F766E] transition-all"
            style={{ width: `${total > 0 ? Math.round((answeredCount / total) * 100) : 0}%` }}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2"
          >
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {currentQuestion && localized && (
          <article className="border border-[#E5E2DA] rounded-xl bg-[#FFFFFF] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717A] pb-3 border-b border-[#E5E2DA]">
              <span>
                {subjectLookup.get(currentQuestion.subjectId) || currentQuestion.subjectId} ·{' '}
                {chapterLookup.get(currentQuestion.chapterId) || currentQuestion.chapterId}
              </span>
              <span className="tabular-nums">
                {currentQuestion.difficulty} · {currentQuestion.sourceCitation}
              </span>
            </div>

            <div className="space-y-4">
              {currentQuestion.diagramUrl ? (
                <div className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] p-2.5 sm:p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                    <span>Official CBSE Paper Question</span>
                    <span>Tap image to zoom</span>
                  </div>
                  <a
                    href={currentQuestion.diagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQuestion.diagramUrl}
                      alt={`Official CBSE question ${currentIndex + 1}`}
                      className="w-full h-auto max-h-[380px] object-contain rounded"
                    />
                  </a>
                </div>
              ) : (
                <p className="text-[15px] sm:text-base leading-relaxed text-[#18181B] max-w-[68ch] whitespace-pre-line">
                  {localized.stem}
                </p>
              )}
            </div>

            {currentQuestion.diagramUrl ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#52525B]">
                  Select your answer (matches options 1–4 in the paper above):
                </p>
                <div
                  className="grid grid-cols-4 gap-2.5 sm:gap-3"
                  role="radiogroup"
                  aria-label="Answer options 1 to 4"
                >
                  {(['A', 'B', 'C', 'D'] as const).map((optKey, idx) => {
                    const isSelected = currentSelection === optKey;
                    return (
                      <button
                        key={optKey}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={savingOption}
                        onClick={() => void handleSelectOption(optKey)}
                        className={`min-h-[56px] rounded-xl border-2 text-lg font-bold tabular-nums transition-colors flex items-center justify-center ${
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
              <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
                {localized.options.map((opt, idx) => {
                  const isSelected = currentSelection === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={savingOption}
                      onClick={() => void handleSelectOption(opt.key)}
                      className={`w-full text-left px-4 py-3.5 min-h-[52px] rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                        isSelected
                          ? 'border-[#0F766E] bg-[#F0FDFA] text-[#18181B] ring-1 ring-[#0F766E]'
                          : 'border-[#E5E2DA] bg-[#FFFFFF] hover:border-[#A1A1AA] hover:bg-[#FAF9F5] text-[#18181B]'
                      }`}
                    >
                      <span className="font-mono text-xs font-semibold mt-0.5 flex-shrink-0 text-[#52525B]">
                        ({idx + 1})
                      </span>
                      <span className="flex-1 leading-relaxed">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={!currentSelection || savingOption}
                onClick={() => void handleSelectOption(null)}
                className="px-3 py-2 rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-xs font-medium text-[#52525B] disabled:opacity-40"
              >
                Clear Choice
              </button>
              <span className="text-xs text-[#71717A]">
                {currentSelection
                  ? `Saved Option (${['A', 'B', 'C', 'D'].indexOf(currentSelection) + 1})`
                  : 'Select an option or skip to next'}
              </span>
            </div>
          </article>
        )}

        {/* Question Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {drill.responses.map((resp, idx) => {
              const answered = resp.selectedOption !== null;
              const isCurrent = idx === currentIndex;

              let btnClass = 'border-[#E5E2DA] bg-[#FFFFFF] text-[#52525B]';
              if (answered) {
                btnClass = 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] font-semibold';
              }
              if (isCurrent) {
                btnClass += ' ring-2 ring-[#0F766E] ring-offset-1 font-semibold';
              }

              return (
                <button
                  key={resp.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-9 w-9 rounded-lg text-xs tabular-nums border transition-colors ${btnClass}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => goToQuestion(currentIndex - 1)}
              className="px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-xs font-medium text-[#18181B] disabled:opacity-40"
            >
              Previous
            </button>
            {currentIndex < total - 1 ? (
              <button
                type="button"
                onClick={() => goToQuestion(currentIndex + 1)}
                className="px-4 py-2.5 min-h-[42px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-xs font-semibold text-white"
              >
                Next Question
              </button>
            ) : (
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishDrill}
                className="px-4 py-2.5 min-h-[42px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-xs font-semibold text-white disabled:opacity-50"
              >
                {finishing ? 'Marking Round...' : 'Finish & Mark Round'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- TOPICAL PRACTICE SETUP VIEW ---
  return (
    <div className="space-y-8">
      <section className="space-y-1.5 pb-5 border-b border-[#e5e7eb]">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827]">
          Topical Practice
        </h1>
        <p className="text-sm text-[#4b5563] max-w-[65ch] leading-relaxed">
          Filter CTET questions by paper, subject, chapter, and difficulty. Drill with instant
          explanations or launch a timed sectional CBT.
        </p>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2.5"
        >
          <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Panel */}
      <section className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] p-5 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Paper Switcher */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#111827]">Paper</label>
            <div className="grid grid-cols-2 rounded-md border border-[#e5e7eb] bg-[#fafaf8] p-1">
              <button
                type="button"
                onClick={() => {
                  setPaperCode('PAPER_1');
                  setStreamFilter('ALL');
                }}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  paperCode === 'PAPER_1'
                    ? 'bg-[#ffffff] text-[#111827] border border-[#e5e7eb]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Paper 1 (Classes I–V)
              </button>
              <button
                type="button"
                onClick={() => setPaperCode('PAPER_2')}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  paperCode === 'PAPER_2'
                    ? 'bg-[#ffffff] text-[#111827] border border-[#e5e7eb]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Paper 2 (Classes VI–VIII)
              </button>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#111827]">Practice Mode</label>
            <div className="grid grid-cols-2 rounded-md border border-[#E5E2DA] bg-[#F7F6F2] p-1">
              <button
                type="button"
                onClick={() => setPracticeMode('INSTANT')}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  practiceMode === 'INSTANT'
                    ? 'bg-[#FFFFFF] text-[#0F766E] border border-[#E5E2DA] font-semibold'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                Practice Round
              </button>
              <button
                type="button"
                onClick={() => setPracticeMode('TIMED_CBT')}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  practiceMode === 'TIMED_CBT'
                    ? 'bg-[#FFFFFF] text-[#0F766E] border border-[#E5E2DA] font-semibold'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                Timed Sectional CBT
              </button>
            </div>
          </div>

          {/* Paper 2 Stream (conditional) */}
          {paperCode === 'PAPER_2' && (
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-[#111827]">Paper 2 Stream</label>
              <div className="inline-flex flex-wrap gap-1.5">
                {(
                  [
                    { key: 'ALL', label: 'All Streams' },
                    { key: 'math_sci_p2', label: 'Math & Science' },
                    { key: 'social_studies', label: 'Social Studies' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStreamFilter(item.key)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                      streamFilter === item.key
                        ? 'border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]'
                        : 'border-[#d1d5db] bg-[#ffffff] text-[#4b5563] hover:text-[#111827]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Subject Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="ctet-subject-select" className="block text-xs font-medium text-[#111827]">
              Subject
            </label>
            <select
              id="ctet-subject-select"
              value={subjectId}
              disabled={loadingSyllabus}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setChapterId('ALL');
              }}
              className="w-full rounded-md border border-[#d1d5db] bg-[#ffffff] px-3 py-2 text-sm text-[#111827] focus:border-[#1d4ed8] focus:outline-none focus:ring-1 focus:ring-[#1d4ed8]"
            >
              <option value="ALL">All Subjects ({availableSubjects.length})</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Chapter Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="ctet-chapter-select" className="block text-xs font-medium text-[#111827]">
              Chapter
            </label>
            <select
              id="ctet-chapter-select"
              value={chapterId}
              disabled={subjectId === 'ALL' || availableChapters.length === 0}
              onChange={(e) => setChapterId(e.target.value)}
              className="w-full rounded-md border border-[#d1d5db] bg-[#ffffff] px-3 py-2 text-sm text-[#111827] focus:border-[#1d4ed8] focus:outline-none focus:ring-1 focus:ring-[#1d4ed8] disabled:bg-[#fafaf8] disabled:text-[#9ca3af]"
            >
              <option value="ALL">
                {subjectId === 'ALL' ? 'Select a subject to filter chapters' : 'All Chapters'}
              </option>
              {availableChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Difficulty */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#111827]">Difficulty</label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: 'ALL', label: 'All' },
                  { key: 'EASY', label: 'Easy' },
                  { key: 'MEDIUM', label: 'Medium' },
                  { key: 'HARD', label: 'Hard' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setDifficulty(item.key)}
                  className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                    difficulty === item.key
                      ? 'border-[#111827] bg-[#111827] text-white'
                      : 'border-[#d1d5db] bg-[#ffffff] text-[#4b5563] hover:text-[#111827]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Question Count */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#111827]">Question Count</label>
            <div className="flex flex-wrap gap-1.5">
              {QUESTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setQuestionCount(count)}
                  className={`px-3 py-1.5 rounded-md border text-xs font-medium tabular-nums transition-colors ${
                    questionCount === count
                      ? 'border-[#111827] bg-[#111827] text-white'
                      : 'border-[#d1d5db] bg-[#ffffff] text-[#4b5563] hover:text-[#111827]'
                  }`}
                >
                  {count} Qs
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E5E2DA] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#52525B]">
            {practiceMode === 'INSTANT'
              ? `Complete a ${questionCount}-question round first, then get full marking + AI explanations.`
              : `Timed CBT mode allocates ${Math.max(10, questionCount)} minutes with full exam palette.`}
          </p>

          <div className="flex items-center gap-2.5">
            <Link
              href="/india/ctet"
              className="px-4 py-2 rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] hover:bg-[#F7F6F2] text-sm font-medium text-[#18181B] transition-colors"
            >
              Back to Hub
            </Link>
            <button
              type="button"
              disabled={starting || loadingSyllabus}
              onClick={handleStartPractice}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-sm font-semibold text-white transition-colors disabled:opacity-50"
            >
              <span>
                {starting
                  ? 'Preparing...'
                  : practiceMode === 'INSTANT'
                  ? `Start ${questionCount}-Q Round`
                  : 'Start Timed CBT'}
              </span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {/* Official Syllabus Index for quick chapter selection */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
            Official Syllabus Chapters ({paperCode === 'PAPER_1' ? 'Paper 1' : 'Paper 2'})
          </h2>
          <span className="text-xs text-[#6b7280] tabular-nums">
            {availableSubjects.length} subjects
          </span>
        </div>

        <div className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y divide-[#e5e7eb]">
          {loadingSyllabus ? (
            <div className="p-6 text-sm text-[#6b7280]">Loading official syllabus...</div>
          ) : (
            availableSubjects.map((subject) => (
              <div key={subject.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-sm font-semibold text-[#111827]">{subject.name}</h3>
                  <span className="text-xs text-[#6b7280] tabular-nums">
                    {subject.questionCount} exam Qs
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {subject.chapters.map((chapter) => {
                    const isSelected = subjectId === subject.id && chapterId === chapter.id;
                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => {
                          setSubjectId(subject.id);
                          setChapterId(chapter.id);
                        }}
                        className={`px-3 py-1.5 rounded-md border text-xs transition-colors ${
                          isSelected
                            ? 'border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8] font-medium'
                            : 'border-[#e5e7eb] bg-[#fafaf8] text-[#374151] hover:border-[#9ca3af] hover:text-[#111827]'
                        }`}
                      >
                        {chapter.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
