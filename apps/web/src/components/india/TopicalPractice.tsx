'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, XCircle } from 'lucide-react';
import type {
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveDifficulty,
  CompetitiveQuestion,
  CompetitiveSubjectDef,
  CtetPaper2Stream,
  CtetPaperCode,
  McqOptionKey,
  MistakeTag,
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

const MISTAKE_TAGS: Array<{ key: MistakeTag; label: string }> = [
  { key: 'CONCEPT_GAP', label: 'Concept Gap' },
  { key: 'SILLY_MISTAKE', label: 'Silly Mistake' },
  { key: 'TIME_PRESSURE', label: 'Time Pressure' },
  { key: 'MISREAD_QUESTION', label: 'Misread Question' },
  { key: 'GUESSED_RIGHT', label: 'Guessed Right' },
  { key: 'SURE_SHOT', label: 'Sure Shot' },
];

const QUESTION_COUNTS = [10, 15, 20, 30] as const;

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
  const [questionCount, setQuestionCount] = useState<number>(15);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('INSTANT');
  const [starting, setStarting] = useState(false);

  // Active Instant Feedback drill state
  const [drill, setDrill] = useState<ActiveDrillState | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [pendingOption, setPendingOption] = useState<McqOptionKey | null>(null);
  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [savingOption, setSavingOption] = useState(false);
  const [savingTag, setSavingTag] = useState<MistakeTag | null>(null);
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

  const handleSelectOption = async (optionKey: McqOptionKey) => {
    if (!drill || savingOption) return;
    const currentResponse = drill.responses[currentIndex];
    const currentQuestion = drill.questions.find((q) => q.id === currentResponse?.questionId);
    if (!currentResponse || !currentQuestion || currentResponse.selectedOption !== null) return;

    setSavingOption(true);
    setErrorMsg(null);
    const elapsedMs = Math.min(3_600_000, Math.max(1000, Date.now() - questionShownAtRef.current));

    try {
      const patchRes = await fetch(
        `/api/competitive/attempts/${drill.attempt.id}/responses/${currentQuestion.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedOption: optionKey,
            paletteState: 'ANSWERED',
            timeSpentMsDelta: elapsedMs,
            visitCountDelta: 1,
          }),
        },
      );
      if (!patchRes.ok) {
        const errJson = (await patchRes.json()) as { error?: string };
        throw new Error(errJson.error || 'Failed to save answer.');
      }

      // Refresh attempt bundle so server reveals correctOption & explanation for this answered item.
      const getRes = await fetch(`/api/competitive/attempts/${drill.attempt.id}`, {
        cache: 'no-store',
      });
      const getJson = (await getRes.json()) as {
        data?: ActiveDrillState;
        error?: string;
      };
      if (!getRes.ok || !getJson.data) {
        throw new Error(getJson.error || 'Failed to load explanation.');
      }

      setDrill(getJson.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not record response.');
    } finally {
      setSavingOption(false);
    }
  };

  const handleToggleMistakeTag = async (tag: MistakeTag) => {
    if (!drill || savingTag) return;
    const currentResponse = drill.responses[currentIndex];
    if (!currentResponse) return;

    const nextTag: MistakeTag | null = currentResponse.mistakeTag === tag ? null : tag;
    setSavingTag(tag);
    setErrorMsg(null);

    try {
      const res = await fetch(
        `/api/competitive/attempts/${drill.attempt.id}/responses/${currentResponse.questionId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mistakeTag: nextTag }),
        },
      );
      const json = (await res.json()) as {
        data?: CompetitiveAttemptResponse;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || 'Failed to save mistake tag.');
      }

      const updatedResponse = json.data;
      setDrill((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          responses: prev.responses.map((r) =>
            r.questionId === updatedResponse.questionId ? updatedResponse : r,
          ),
        };
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update mistake tag.');
    } finally {
      setSavingTag(null);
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
    setPendingOption(null);
    questionShownAtRef.current = Date.now();
  };

  // --- ACTIVE INSTANT FEEDBACK DRILL VIEW ---
  if (drill) {
    const total = drill.responses.length;
    const currentResponse = drill.responses[currentIndex];
    const currentQuestion = drill.questions.find(
      (q) => q.id === currentResponse?.questionId,
    );

    const answeredCount = drill.responses.filter((r) => r.selectedOption !== null).length;
    const correctCount = drill.responses.filter((r) => {
      if (!r.selectedOption) return false;
      const q = drill.questions.find((item) => item.id === r.questionId);
      return q?.correctOption ? r.selectedOption === q.correctOption : r.isCorrect === true;
    }).length;

    const isAnswered = currentResponse?.selectedOption !== null;
    const isCorrect =
      isAnswered &&
      currentQuestion?.correctOption !== undefined &&
      currentResponse.selectedOption === currentQuestion.correctOption;

    const localized =
      language === 'hi' && currentQuestion?.content.hi
        ? currentQuestion.content.hi
        : currentQuestion?.content.en;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e5e7eb]">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-[#111827]">
              {drill.attempt.title}
            </h1>
            <p className="text-xs text-[#4b5563] tabular-nums">
              Question {currentIndex + 1} of {total} · {answeredCount} answered · {correctCount}{' '}
              correct
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {currentQuestion?.content.hi && (
              <div className="inline-flex rounded-md border border-[#e5e7eb] bg-[#ffffff] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    language === 'en' ? 'bg-[#111827] text-white' : 'text-[#4b5563]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('hi')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    language === 'hi' ? 'bg-[#111827] text-white' : 'text-[#4b5563]'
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
              className="px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs sm:text-sm font-medium text-white transition-colors disabled:opacity-50"
            >
              {finishing ? 'Submitting...' : 'Finish & View Analysis'}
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

            <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
              {localized.options.map((opt, idx) => {
                const isSelected = isAnswered
                  ? currentResponse.selectedOption === opt.key
                  : pendingOption === opt.key;
                const isRightOption =
                  isAnswered && currentQuestion.correctOption === opt.key;
                const isWrongSelected = isAnswered && isSelected && !isRightOption;

                let optionStyle =
                  'border-[#E5E2DA] bg-[#FFFFFF] hover:border-[#A1A1AA] hover:bg-[#FAF9F5] text-[#18181B]';
                if (!isAnswered && isSelected) {
                  optionStyle = 'border-[#0F766E] bg-[#F0FDFA] text-[#18181B] ring-1 ring-[#0F766E]';
                } else if (isRightOption) {
                  optionStyle = 'border-[#15803D] bg-[#F0FDF4] text-[#14532D]';
                } else if (isWrongSelected) {
                  optionStyle = 'border-[#DC2626] bg-[#FEF2F2] text-[#7F1D1D]';
                } else if (isAnswered) {
                  optionStyle = 'border-[#E5E2DA] bg-[#F7F6F2] text-[#71717A]';
                }

                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isAnswered || savingOption}
                    onClick={() => setPendingOption(opt.key)}
                    className={`w-full text-left px-4 py-3.5 min-h-[52px] rounded-xl border text-sm transition-colors flex items-start gap-3 disabled:cursor-default ${optionStyle}`}
                  >
                    <span className="font-mono text-xs font-semibold mt-0.5 flex-shrink-0 text-[#52525B]">
                      ({idx + 1})
                    </span>
                    <span className="flex-1 leading-relaxed">{opt.text}</span>
                    {isRightOption && (
                      <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0 text-[#15803D]" />
                    )}
                    {isWrongSelected && (
                      <XCircle size={16} className="mt-0.5 flex-shrink-0 text-[#DC2626]" />
                    )}
                  </button>
                );
              })}
            </div>

            {!isAnswered && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#71717A]">
                  {pendingOption ? 'Option selected — tap Submit Answer to mark.' : 'Tap an option above to answer.'}
                </p>
                <button
                  type="button"
                  disabled={!pendingOption || savingOption}
                  onClick={() => {
                    if (pendingOption) {
                      const chosen = pendingOption;
                      setPendingOption(null);
                      void handleSelectOption(chosen);
                    }
                  }}
                  className="px-4 py-2.5 min-h-[44px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-sm font-semibold text-white transition-colors disabled:opacity-40"
                >
                  {savingOption ? 'Marking...' : 'Submit Answer'}
                </button>
              </div>
            )}

            {/* Instant Feedback Panel */}
            {isAnswered && (
              <div className="pt-5 border-t border-[#e5e7eb] space-y-5">
                <div
                  className={`px-4 py-3 rounded-md border text-sm font-medium flex items-center gap-2 ${
                    isCorrect
                      ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
                      : 'bg-[#fff1f2] border-[#fecdd3] text-[#9f1239]'
                  }`}
                >
                  {isCorrect ? (
                    <>
                      <CheckCircle2 size={16} />
                      <span>Correct answer ({currentQuestion.correctOption}).</span>
                    </>
                  ) : (
                    <>
                      <XCircle size={16} />
                      <span>
                        Incorrect. You selected {currentResponse.selectedOption}; the correct
                        option is {currentQuestion.correctOption}.
                      </span>
                    </>
                  )}
                </div>

                {localized.explanation && (
                  <div className="space-y-1.5">
                    <h2 className="text-xs font-semibold text-[#111827]">Explanation</h2>
                    <p className="text-sm text-[#374151] leading-relaxed max-w-[68ch] whitespace-pre-line">
                      {localized.explanation}
                    </p>
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-[#4b5563]">
                    Quick Mistake Tag (optional)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {MISTAKE_TAGS.map((item) => {
                      const active = currentResponse.mistakeTag === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          disabled={savingTag !== null}
                          onClick={() => handleToggleMistakeTag(item.key)}
                          className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]'
                              : 'border-[#d1d5db] bg-[#ffffff] text-[#374151] hover:bg-[#f9fafb]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </article>
        )}

        {/* Question Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {drill.responses.map((resp, idx) => {
              const q = drill.questions.find((item) => item.id === resp.questionId);
              const answered = resp.selectedOption !== null;
              const right =
                answered && q?.correctOption ? resp.selectedOption === q.correctOption : false;
              const isCurrent = idx === currentIndex;

              let btnClass = 'border-[#d1d5db] bg-[#ffffff] text-[#4b5563]';
              if (answered && right) {
                btnClass = 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]';
              } else if (answered && !right) {
                btnClass = 'border-[#fecdd3] bg-[#fff1f2] text-[#be123c]';
              }
              if (isCurrent) {
                btnClass += ' ring-2 ring-[#1d4ed8] ring-offset-1 font-semibold';
              }

              return (
                <button
                  key={resp.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-8 w-8 rounded text-xs tabular-nums border transition-colors ${btnClass}`}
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
              className="px-3.5 py-2 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f9fafb] text-xs font-medium text-[#111827] disabled:opacity-40"
            >
              Previous
            </button>
            {currentIndex < total - 1 ? (
              <button
                type="button"
                onClick={() => goToQuestion(currentIndex + 1)}
                className="px-3.5 py-2 rounded-md bg-[#111827] hover:bg-[#1f2937] text-xs font-medium text-white"
              >
                Next Question
              </button>
            ) : (
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishDrill}
                className="px-3.5 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white disabled:opacity-50"
              >
                {finishing ? 'Submitting...' : 'Finish & View Analysis'}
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
            <div className="grid grid-cols-2 rounded-md border border-[#e5e7eb] bg-[#fafaf8] p-1">
              <button
                type="button"
                onClick={() => setPracticeMode('INSTANT')}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  practiceMode === 'INSTANT'
                    ? 'bg-[#ffffff] text-[#111827] border border-[#e5e7eb]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Instant Feedback
              </button>
              <button
                type="button"
                onClick={() => setPracticeMode('TIMED_CBT')}
                className={`py-2 text-xs font-medium rounded transition-colors ${
                  practiceMode === 'TIMED_CBT'
                    ? 'bg-[#ffffff] text-[#111827] border border-[#e5e7eb]'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Timed Topical CBT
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

        <div className="pt-4 border-t border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#6b7280]">
            {practiceMode === 'INSTANT'
              ? 'Answers, explanations, and mistake tags appear immediately after each question.'
              : `Timed CBT mode allocates ${Math.max(10, questionCount)} minutes with full exam palette.`}
          </p>

          <div className="flex items-center gap-2.5">
            <Link
              href="/india/ctet"
              className="px-4 py-2 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f9fafb] text-sm font-medium text-[#111827] transition-colors"
            >
              Back to Hub
            </Link>
            <button
              type="button"
              disabled={starting || loadingSyllabus}
              onClick={handleStartPractice}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-sm font-medium text-white transition-colors disabled:opacity-50"
            >
              <span>
                {starting
                  ? 'Preparing...'
                  : practiceMode === 'INSTANT'
                  ? 'Start Instant Drill'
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
