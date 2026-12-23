'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Clock,
  FileCheck2,
  RotateCcw,
  Target,
  Zap,
} from 'lucide-react';
import type {
  CandidateProgressSummary,
  CompetitiveAttempt,
  CompetitiveExam,
  CompetitivePaper,
  CompetitiveSubjectDef,
  CtetPaper2Stream,
  CtetPaperCode,
  MistakeTag,
} from '@paperforge/competitive';

interface ExamsApiResponse {
  success?: boolean;
  exam?: CompetitiveExam;
  syllabus?: CompetitiveSubjectDef[];
  papers?: CompetitivePaper[];
  questionCountsByPaperSubject?: Record<CtetPaperCode, Record<string, number>>;
  questionCountsByChapter?: Record<string, number>;
  totalPublishedQuestions?: number;
  error?: string;
}

interface ProgressApiResponse {
  success?: boolean;
  data?: CandidateProgressSummary & {
    accuracy?: number;
    attempts?: CompetitiveAttempt[];
  };
  error?: string;
}

const MISTAKE_TAG_LABELS: Record<MistakeTag, string> = {
  CONCEPT_GAP: 'Concept Gap',
  SILLY_MISTAKE: 'Silly Mistake',
  TIME_PRESSURE: 'Time Pressure',
  MISREAD_QUESTION: 'Misread Question',
  GUESSED_RIGHT: 'Guessed Right',
  SURE_SHOT: 'Sure Shot',
};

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

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function getPaperLabel(code: CtetPaperCode): string {
  return code === 'PAPER_1' ? 'Paper 1' : 'Paper 2';
}

export function CtetHub() {
  const router = useRouter();

  const [paperCode, setPaperCode] = useState<CtetPaperCode>('PAPER_1');
  const [paper2Stream, setPaper2Stream] = useState<CtetPaper2Stream>('math_sci_p2');

  const [exam, setExam] = useState<CompetitiveExam | null>(null);
  const [syllabus, setSyllabus] = useState<CompetitiveSubjectDef[]>([]);
  const [papers, setPapers] = useState<CompetitivePaper[]>([]);
  const [questionCountsByPaperSubject, setQuestionCountsByPaperSubject] = useState<
    Record<CtetPaperCode, Record<string, number>>
  >({ PAPER_1: {}, PAPER_2: {} });
  const [progress, setProgress] = useState<CandidateProgressSummary | null>(null);
  const [attempts, setAttempts] = useState<CompetitiveAttempt[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchData() {
      setLoading(true);
      setLoadError(null);
      try {
        const [examsRes, progressRes] = await Promise.all([
          fetch('/api/competitive/exams', { cache: 'no-store' }),
          fetch('/api/competitive/progress?examId=ctet', { cache: 'no-store' }),
        ]);

        const examsJson = (await examsRes.json()) as ExamsApiResponse;
        const progressJson = (await progressRes.json()) as ProgressApiResponse;

        if (!examsRes.ok) {
          throw new Error(examsJson.error || 'Failed to load CTET exam catalog.');
        }
        if (!progressRes.ok) {
          throw new Error(progressJson.error || 'Failed to load candidate progress.');
        }

        if (!active) return;
        setExam(examsJson.exam ?? null);
        setSyllabus(examsJson.syllabus ?? []);
        setPapers(examsJson.papers ?? []);
        if (examsJson.questionCountsByPaperSubject) {
          setQuestionCountsByPaperSubject(examsJson.questionCountsByPaperSubject);
        }
        setProgress(progressJson.data ?? null);
        setAttempts(progressJson.data?.attempts ?? []);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load CTET workspace.');
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchData();
    return () => {
      active = false;
    };
  }, []);

  const filteredPapers = useMemo(
    () => papers.filter((p) => p.paperCode === paperCode),
    [papers, paperCode],
  );

  const primaryMockPaper = filteredPapers[0] ?? null;

  const activeSubjects = useMemo(() => {
    return syllabus.filter((subj) => {
      if (!subj.paperCodes.includes(paperCode)) return false;
      if (paperCode === 'PAPER_2' && subj.stream && subj.stream !== paper2Stream) {
        return false;
      }
      return true;
    });
  }, [syllabus, paperCode, paper2Stream]);

  const masteryBySubject = useMemo(() => {
    const map = new Map<
      string,
      { attempted: number; correct: number; total: number; accuracyPct: number }
    >();
    if (!progress) return map;
    for (const s of progress.subjectMastery) {
      map.set(s.subjectId, {
        attempted: s.attempted,
        correct: s.correct,
        total: s.total,
        accuracyPct: s.accuracyPct,
      });
    }
    return map;
  }, [progress]);

  const bestScoreByPaperId = useMemo(() => {
    const map = new Map<string, { score: number; maxScore: number; attemptId: string }>();
    for (const a of attempts) {
      if (!a.paperId || a.status !== 'SUBMITTED' || a.score === null) continue;
      const prev = map.get(a.paperId);
      if (!prev || a.score > prev.score) {
        map.set(a.paperId, { score: a.score, maxScore: a.maxScore, attemptId: a.id });
      }
    }
    return map;
  }, [attempts]);

  const inProgressByPaperId = useMemo(() => {
    const map = new Map<string, CompetitiveAttempt>();
    for (const a of attempts) {
      if (a.paperId && a.status === 'IN_PROGRESS' && !map.has(a.paperId)) {
        map.set(a.paperId, a);
      }
    }
    return map;
  }, [attempts]);

  const recentAttempts = useMemo(() => attempts.slice(0, 6), [attempts]);

  const topMistakes = useMemo(() => {
    if (!progress) return [];
    const entries = Object.entries(progress.mistakeDistribution) as Array<[MistakeTag, number]>;
    return entries
      .filter(([tag, count]) => count > 0 && tag !== 'SURE_SHOT')
      .sort((a, b) => b[1] - a[1]);
  }, [progress]);

  const mistakeCount = progress?.mistakeQuestionIds.length ?? 0;

  const launchAttempt = async (
    key: string,
    payload: Record<string, unknown>,
    destination: 'cbt' | 'practice',
  ) => {
    setLaunchError(null);
    setLaunchingId(key);
    try {
      const res = await fetch('/api/competitive/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: { attempt: CompetitiveAttempt };
        error?: string;
      };
      if (!res.ok || !json.data?.attempt?.id) {
        throw new Error(json.error || 'Could not launch attempt.');
      }
      if (destination === 'cbt') {
        router.push(`/india/ctet/cbt/${json.data.attempt.id}`);
      } else {
        router.push(`/india/ctet/practice?attemptId=${json.data.attempt.id}`);
      }
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Unable to start attempt.');
      setLaunchingId(null);
    }
  };

  const startFullPaperCbt = (targetPaper?: CompetitivePaper | null) => {
    const payload: Record<string, unknown> = {
      examId: 'ctet',
      mode: 'CBT_FULL',
      paperCode,
    };
    if (targetPaper) {
      payload.paperId = targetPaper.id;
      payload.title = targetPaper.title;
    }
    if (paperCode === 'PAPER_2') {
      payload.stream = paper2Stream;
    }
    void launchAttempt(targetPaper?.id ?? 'primary-cbt', payload, 'cbt');
  };

  const startTimedSprint = (subjectId?: string, subjectName?: string) => {
    const payload: Record<string, unknown> = {
      examId: 'ctet',
      mode: 'CBT_SECTIONAL',
      paperCode,
      questionCount: 15,
      durationMinutes: 15,
      title: subjectName
        ? `${getPaperLabel(paperCode)} · ${subjectName} Timed Sprint`
        : `${getPaperLabel(paperCode)} · 15-Min Timed Sprint`,
    };
    if (subjectId) {
      payload.subjectIds = [subjectId];
    } else if (paperCode === 'PAPER_2') {
      payload.stream = paper2Stream;
    }
    void launchAttempt(subjectId ? `sprint-${subjectId}` : 'quick-sprint', payload, 'cbt');
  };

  const startMistakeRetry = () => {
    if (mistakeCount === 0) return;
    void launchAttempt(
      'mistake-retry',
      {
        examId: 'ctet',
        mode: 'MISTAKE_RETRY',
        paperCode,
        title: `${getPaperLabel(paperCode)} · Mistake Retry Drill`,
      },
      'practice',
    );
  };

  const practiceHref =
    paperCode === 'PAPER_2'
      ? `/india/ctet/practice?paper=PAPER_2&stream=${paper2Stream}`
      : '/india/ctet/practice?paper=PAPER_1';

  const activePaperMeta = exam?.papers[paperCode];
  const avgScorePct = progress?.averageScorePct ?? 0;
  const hasAttempts = (progress?.totalAttempts ?? 0) > 0;
  const qualifyingPct = 60;
  const isQualifying = hasAttempts && avgScorePct >= qualifyingPct;

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Warm Daylight Academic Command Header (Zero Dark-to-Light Glare) */}
      <section className="rounded-xl bg-[#FFFFFF] border border-[#E5E2DA] text-[#18181B] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 sm:gap-6">
          <div className="space-y-3 max-w-[62ch]">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="CTET Paper selection"
                className="inline-flex w-full sm:w-auto rounded-lg bg-[#F4F3EE] p-1 border border-[#E5E2DA]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={paperCode === 'PAPER_1'}
                  onClick={() => {
                    setPaperCode('PAPER_1');
                    setLaunchError(null);
                  }}
                  className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    paperCode === 'PAPER_1'
                      ? 'bg-[#0F766E] text-white shadow-xs'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  Paper 1 (I–V)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={paperCode === 'PAPER_2'}
                  onClick={() => {
                    setPaperCode('PAPER_2');
                    setLaunchError(null);
                  }}
                  className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    paperCode === 'PAPER_2'
                      ? 'bg-[#0F766E] text-white shadow-xs'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  Paper 2 (VI–VIII)
                </button>
              </div>

              {paperCode === 'PAPER_2' && (
                <div
                  role="radiogroup"
                  aria-label="Paper 2 subject stream"
                  className="inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-[#F4F3EE] p-1 border border-[#E5E2DA]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={paper2Stream === 'math_sci_p2'}
                    onClick={() => setPaper2Stream('math_sci_p2')}
                    className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      paper2Stream === 'math_sci_p2'
                        ? 'bg-[#FFFFFF] text-[#18181B] border border-[#E5E2DA]'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    Math &amp; Science
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={paper2Stream === 'social_studies'}
                    onClick={() => setPaper2Stream('social_studies')}
                    className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      paper2Stream === 'social_studies'
                        ? 'bg-[#FFFFFF] text-[#18181B] border border-[#E5E2DA]'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    Social Studies
                  </button>
                </div>
              )}
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181B]">
                CBSE CTET {getPaperLabel(paperCode)} Dashboard
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#52525B] leading-relaxed">
                {activePaperMeta
                  ? `${activePaperMeta.stage} · ${activePaperMeta.totalQuestions} MCQs · ${activePaperMeta.durationMinutes} min · No negative marking`
                  : 'Full-length official CBSE mock papers, chapter drills, and 1-to-1 mistake analysis.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 flex-shrink-0">
            <button
              type="button"
              disabled={loading || launchingId !== null || filteredPapers.length === 0}
              onClick={() => startFullPaperCbt(primaryMockPaper)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-sm font-semibold text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>
                {launchingId === (primaryMockPaper?.id ?? 'primary-cbt')
                  ? 'Starting CBT...'
                  : 'Start Full Paper CBT'}
              </span>
              <ArrowRight size={15} />
            </button>

            <button
              type="button"
              disabled={loading || launchingId !== null}
              onClick={() => startTimedSprint()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#F7F6F2] hover:bg-[#EFECE4] border border-[#E5E2DA] text-sm font-medium text-[#18181B] transition-colors disabled:opacity-50"
            >
              <Zap size={14} className="text-[#B45309]" />
              <span>{launchingId === 'quick-sprint' ? 'Launching...' : '15-Min Sprint'}</span>
            </button>
          </div>
        </div>

        {/* Qualifying Readiness Meter + Key KPIs */}
        <div className="pt-4 border-t border-[#E5E2DA] grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium text-[#52525B]">
                CBSE Qualifying Readiness (Target: 60% / 90 of 150)
              </span>
              <span
                className={`font-semibold tabular-nums shrink-0 ${
                  isQualifying ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              >
                {loading ? '—' : hasAttempts ? `${avgScorePct}%` : 'Not benchmarked'}
              </span>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-[#ECEAE2] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isQualifying ? 'bg-[#15803D]' : 'bg-[#0F766E]'
                }`}
                style={{ width: `${Math.min(100, hasAttempts ? avgScorePct : 0)}%` }}
              />
              {/* 60% qualifying marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#B45309]"
                style={{ left: '60%' }}
                title="60% CBSE CTET Qualifying Mark"
              />
            </div>
            <p className="text-[11px] text-[#71717A]">
              {!hasAttempts
                ? 'Take your first timed sprint or full CBT mock to establish your baseline score.'
                : isQualifying
                ? 'On track — your average score is above the 60% general qualifying benchmark.'
                : `You need +${Math.max(1, qualifyingPct - avgScorePct)}% average gain to cross the 60% qualifying threshold.`}
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="rounded-lg bg-[#F7F6F2] border border-[#E5E2DA] px-3.5 py-2.5">
              <p className="text-[11px] text-[#71717A]">Completed</p>
              <p className="mt-0.5 text-lg font-semibold text-[#18181B] tabular-nums">
                {loading ? '—' : progress?.totalAttempts ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] border border-[#E5E2DA] px-3.5 py-2.5">
              <p className="text-[11px] text-[#71717A]">Accuracy</p>
              <p className="mt-0.5 text-lg font-semibold text-[#18181B] tabular-nums">
                {loading ? '—' : `${progress?.overallAccuracyPct ?? 0}%`}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] border border-[#E5E2DA] px-3.5 py-2.5">
              <p className="text-[11px] text-[#71717A]">Answered</p>
              <p className="mt-0.5 text-lg font-semibold text-[#18181B] tabular-nums">
                {loading ? '—' : progress?.totalQuestionsAnswered ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F2] border border-[#E5E2DA] px-3.5 py-2.5">
              <p className="text-[11px] text-[#71717A]">Study Time</p>
              <p className="mt-0.5 text-lg font-semibold text-[#18181B] tabular-nums">
                {loading ? '—' : formatDurationMs(progress?.totalTimeSpentMs ?? 0)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {(loadError || launchError) && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2.5"
        >
          <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
          <span>{launchError || loadError}</span>
        </div>
      )}

      {/* 4 Quick-Start Practice Modes */}
      <section aria-label="Quick-start practice modes" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          disabled={loading || launchingId !== null || filteredPapers.length === 0}
          onClick={() => startFullPaperCbt(primaryMockPaper)}
          className="text-left rounded-xl border border-[#e2e8f0] bg-[#ffffff] hover:border-[#2563eb] hover:shadow-xs p-4 transition-all disabled:opacity-50 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
              <FileCheck2 size={18} />
            </span>
            <span className="text-[11px] font-medium text-[#64748b]">150 min</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0f172a]">Full Paper CBT</p>
            <p className="text-xs text-[#64748b] mt-0.5">
              NTA simulator with 5-state palette &amp; section timer
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={loading || launchingId !== null}
          onClick={() => startTimedSprint()}
          className="text-left rounded-xl border border-[#e2e8f0] bg-[#ffffff] hover:border-[#d97706] hover:shadow-xs p-4 transition-all disabled:opacity-50 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#fef3c7] text-[#b45309]">
              <Clock size={18} />
            </span>
            <span className="text-[11px] font-medium text-[#64748b]">15 Qs · 15m</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0f172a]">Timed Mini-Mock</p>
            <p className="text-xs text-[#64748b] mt-0.5">
              Quick exam-pace drill across {getPaperLabel(paperCode)}
            </p>
          </div>
        </button>

        <Link
          href={practiceHref}
          className="text-left rounded-xl border border-[#e2e8f0] bg-[#ffffff] hover:border-[#059669] hover:shadow-xs p-4 transition-all flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#ecfdf5] text-[#059669]">
              <BookOpen size={18} />
            </span>
            <span className="text-[11px] font-medium text-[#64748b]">Untimed</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0f172a]">Topical Chapter Drill</p>
            <p className="text-xs text-[#64748b] mt-0.5">
              Instant NCERT explanations &amp; mistake tagging
            </p>
          </div>
        </Link>

        <button
          type="button"
          disabled={loading || launchingId !== null || mistakeCount === 0}
          onClick={startMistakeRetry}
          className="text-left rounded-xl border border-[#e2e8f0] bg-[#ffffff] hover:border-[#be123c] hover:shadow-xs p-4 transition-all disabled:opacity-55 disabled:cursor-not-allowed flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#fff1f2] text-[#be123c]">
              <RotateCcw size={18} />
            </span>
            <span className="text-[11px] font-semibold text-[#be123c] tabular-nums">
              {mistakeCount} queued
            </span>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0f172a]">Retry My Mistakes</p>
            <p className="text-xs text-[#64748b] mt-0.5">
              {mistakeCount > 0
                ? 'Re-attempt every wrong or guessed question'
                : 'Complete a mock to build your retry queue'}
            </p>
          </div>
        </button>
      </section>

      {/* Subject & Syllabus Mastery Grid */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#0f172a]">
              {getPaperLabel(paperCode)} Subjects &amp; Syllabus
            </h2>
            <p className="text-xs text-[#64748b]">
              Pick any CBSE subject or chapter below to launch focused practice or a timed sprint.
            </p>
          </div>
          <Link
            href="/india/ctet/progress"
            className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
          >
            Full chapter mastery report →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-44 rounded-xl border border-[#e2e8f0] bg-[#ffffff] animate-pulse"
              />
            ))
          ) : (
            activeSubjects.map((subject) => {
              const bankCount = questionCountsByPaperSubject[paperCode]?.[subject.id] ?? 0;
              const stats = masteryBySubject.get(subject.id);
              const attempted = stats?.attempted ?? 0;
              const accuracyPct = stats?.accuracyPct ?? 0;
              const isWeak = attempted > 0 && accuracyPct < 60;

              return (
                <div
                  key={subject.id}
                  className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#0f172a] leading-snug">
                          {subject.name}
                        </h3>
                        <p className="text-[11px] text-[#64748b] mt-0.5 tabular-nums">
                          CBSE Weight: {subject.questionCount} MCQs · {bankCount} in bank
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                          attempted === 0
                            ? 'bg-[#f1f5f9] text-[#64748b]'
                            : isWeak
                            ? 'bg-[#fff1f2] text-[#be123c]'
                            : 'bg-[#ecfdf5] text-[#047857]'
                        }`}
                      >
                        {attempted === 0 ? 'New' : `${accuracyPct}%`}
                      </span>
                    </div>

                    {/* Subject Mastery Bar */}
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[#f1f5f9] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isWeak ? 'bg-[#be123c]' : 'bg-[#059669]'
                          }`}
                          style={{ width: `${attempted > 0 ? accuracyPct : 0}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#64748b] tabular-nums">
                        {attempted > 0
                          ? `${stats?.correct ?? 0} / ${attempted} correct across ${subject.chapters.length} chapters`
                          : `${subject.chapters.length} CBSE chapters ready to practice`}
                      </p>
                    </div>

                    {/* Clickable Chapter Quick-Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {subject.chapters.slice(0, 3).map((ch) => (
                        <Link
                          key={ch.id}
                          href={`/india/ctet/practice?paper=${paperCode}&subject=${subject.id}&chapter=${ch.id}`}
                          className="inline-flex items-center px-2 py-1 rounded bg-[#f8fafc] hover:bg-[#eff6ff] border border-[#e2e8f0] hover:border-[#bfdbfe] text-[11px] text-[#334155] hover:text-[#1d4ed8] transition-colors truncate max-w-full"
                        >
                          {ch.name}
                        </Link>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#f1f5f9] flex items-center justify-between gap-2">
                    <Link
                      href={`/india/ctet/practice?paper=${paperCode}&subject=${subject.id}`}
                      className="text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] inline-flex items-center gap-1"
                    >
                      <span>Practice Subject</span>
                      <ArrowRight size={12} />
                    </Link>
                    <button
                      type="button"
                      disabled={launchingId !== null || bankCount === 0}
                      onClick={() => startTimedSprint(subject.id, subject.shortName)}
                      className="text-[11px] font-medium text-[#475569] hover:text-[#0f172a] disabled:opacity-40"
                    >
                      {launchingId === `sprint-${subject.id}` ? 'Starting...' : 'Timed Drill'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Available Mock Papers */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#0f172a]">
            Published Mock Papers ({getPaperLabel(paperCode)})
          </h2>
          <span className="text-xs text-[#64748b] tabular-nums">
            {filteredPapers.length} available
          </span>
        </div>

        <div className="overflow-x-auto border border-[#e2e8f0] rounded-xl bg-[#ffffff]">
          {loading ? (
            <div className="p-6 text-sm text-[#64748b]">Loading published mock papers...</div>
          ) : filteredPapers.length === 0 ? (
            <div className="p-6 text-sm text-[#475569]">
              No published full mock papers are available for {getPaperLabel(paperCode)} yet. Use{' '}
              <Link href={practiceHref} className="text-[#1d4ed8] underline underline-offset-2">
                Topical Practice
              </Link>{' '}
              to drill available chapter questions.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-xs font-medium text-[#64748b]">
                  <th className="py-2.5 px-4">Paper Title</th>
                  <th className="py-2.5 px-4">Cycle</th>
                  <th className="py-2.5 px-4 text-right">Questions</th>
                  <th className="py-2.5 px-4 text-right">Your Best</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e8f0] text-sm">
                {filteredPapers.map((paper) => {
                  const isBusy = launchingId === paper.id;
                  const best = bestScoreByPaperId.get(paper.id);
                  const activeDraft = inProgressByPaperId.get(paper.id);

                  return (
                    <tr key={paper.id} className="hover:bg-[#f8fafc] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#0f172a]">{paper.title}</div>
                        <div className="text-xs text-[#64748b] flex items-center gap-2 mt-0.5">
                          <span
                            className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              paper.isOfficialPyq
                                ? 'bg-[#eff6ff] text-[#1d4ed8]'
                                : 'bg-[#f1f5f9] text-[#475569]'
                            }`}
                          >
                            {paper.isOfficialPyq ? 'Official PYQ' : 'Practice Mock'}
                          </span>
                          <span>{paper.durationMinutes} min</span>
                          {paper.setCode && <span>· Set {paper.setCode}</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#475569] whitespace-nowrap text-xs">
                        {paper.cycle}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[#0f172a] tabular-nums whitespace-nowrap">
                        {paper.totalQuestions}
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                        {best ? (
                          <Link
                            href={`/india/ctet/analysis/${best.attemptId}`}
                            className="text-xs font-semibold text-[#047857] hover:underline"
                          >
                            {best.score} / {best.maxScore}
                          </Link>
                        ) : (
                          <span className="text-xs text-[#94a3b8]">Not attempted</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {activeDraft && (
                            <Link
                              href={`/india/ctet/cbt/${activeDraft.id}`}
                              className="inline-flex items-center px-3 py-1.5 rounded-md bg-[#fef3c7] hover:bg-[#fde68a] text-xs font-medium text-[#92400e] transition-colors"
                            >
                              Resume
                            </Link>
                          )}
                          <button
                            type="button"
                            disabled={launchingId !== null}
                            onClick={() => startFullPaperCbt(paper)}
                            className="inline-flex items-center px-3 py-1.5 rounded-md bg-[#0f172a] hover:bg-[#1e293b] text-xs font-medium text-white transition-colors disabled:opacity-50"
                          >
                            {isBusy ? 'Starting...' : best ? 'Retake CBT' : 'Start CBT'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Recent Attempts & Mistake Pattern Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold tracking-tight text-[#0f172a]">Recent Attempts</h2>
            <Link
              href="/india/ctet/progress"
              className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
            >
              View full history
            </Link>
          </div>

          <div className="overflow-x-auto border border-[#e2e8f0] rounded-xl bg-[#ffffff]">
            {loading ? (
              <div className="p-6 text-sm text-[#64748b]">Loading attempts...</div>
            ) : recentAttempts.length === 0 ? (
              <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#0f172a]">No attempts recorded yet</p>
                  <p className="text-xs text-[#64748b]">
                    Start a 15-minute sprint or full mock paper to unlock your 1-to-1 question
                    analysis.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={launchingId !== null}
                  onClick={() => startTimedSprint()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white whitespace-nowrap"
                >
                  <Zap size={13} />
                  <span>Start 15-Min Sprint</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-xs font-medium text-[#64748b]">
                    <th className="py-2.5 px-4">Attempt</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Score</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e8f0] text-sm">
                  {recentAttempts.map((attempt) => {
                    const isSubmitted = attempt.status === 'SUBMITTED';
                    const isCbt =
                      attempt.mode === 'CBT_FULL' || attempt.mode === 'CBT_SECTIONAL';
                    const actionHref = isSubmitted
                      ? `/india/ctet/analysis/${attempt.id}`
                      : isCbt
                      ? `/india/ctet/cbt/${attempt.id}`
                      : `/india/ctet/practice?attemptId=${attempt.id}`;
                    const actionLabel = isSubmitted
                      ? '1-to-1 Analysis'
                      : isCbt
                      ? 'Resume CBT'
                      : 'Resume Drill';

                    return (
                      <tr key={attempt.id} className="hover:bg-[#f8fafc] transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0f172a] max-w-[240px] truncate">
                            {attempt.title}
                          </div>
                          <div className="text-xs text-[#64748b] tabular-nums">
                            {getPaperLabel(attempt.paperCode)} ·{' '}
                            {formatDateShort(attempt.submittedAt || attempt.startedAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                          {MODE_LABELS[attempt.mode]}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap text-[#0f172a] font-medium">
                          {isSubmitted && attempt.score !== null
                            ? `${attempt.score} / ${attempt.maxScore}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                              isSubmitted
                                ? 'bg-[#ecfdf5] text-[#047857]'
                                : 'bg-[#fef3c7] text-[#b45309]'
                            }`}
                          >
                            {isSubmitted ? 'Submitted' : 'In Progress'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            href={actionHref}
                            className="text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
                          >
                            {actionLabel}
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

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-[#0f172a]">
              Mistake Diagnosis
            </h2>
            <Target size={16} className="text-[#64748b]" />
          </div>

          <div className="border border-[#e2e8f0] rounded-xl bg-[#ffffff] divide-y divide-[#e2e8f0]">
            {loading ? (
              <div className="p-5 text-sm text-[#64748b]">Loading mistake summary...</div>
            ) : topMistakes.length === 0 ? (
              <div className="p-5 space-y-2">
                <p className="text-sm font-medium text-[#0f172a]">
                  No mistake tags logged yet
                </p>
                <p className="text-xs text-[#64748b] leading-relaxed">
                  After submitting any attempt, open 1-to-1 Analysis and tag errors as Concept Gap,
                  Silly Mistake, or Time Pressure to see your pattern breakdown here.
                </p>
              </div>
            ) : (
              topMistakes.map(([tag, count]) => (
                <div key={tag} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-[#0f172a]">{MISTAKE_TAG_LABELS[tag]}</span>
                  <span className="font-semibold text-[#be123c] tabular-nums">{count}</span>
                </div>
              ))
            )}

            {!loading && progress && progress.weakestChapters.length > 0 && (
              <div className="p-4 bg-[#f8fafc] space-y-2.5 rounded-b-xl">
                <p className="text-xs font-semibold text-[#334155]">Priority Weak Chapters</p>
                <ul className="space-y-2">
                  {progress.weakestChapters.slice(0, 3).map((ch) => (
                    <li
                      key={ch.chapterId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#0f172a] truncate">{ch.chapterName}</span>
                      <span className="text-[#be123c] font-semibold tabular-nums whitespace-nowrap">
                        {ch.accuracyPct}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
