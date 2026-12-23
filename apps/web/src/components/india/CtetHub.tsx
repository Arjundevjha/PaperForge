'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight } from 'lucide-react';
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

function getPaperLabel(code: CtetPaperCode): string {
  return code === 'PAPER_1' ? 'Paper 1' : 'Paper 2';
}

export function CtetHub() {
  const router = useRouter();

  const [paperCode, setPaperCode] = useState<CtetPaperCode>('PAPER_1');
  const [paper2Stream, setPaper2Stream] = useState<CtetPaper2Stream>('math_sci_p2');

  const [exam, setExam] = useState<CompetitiveExam | null>(null);
  const [papers, setPapers] = useState<CompetitivePaper[]>([]);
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
        setPapers(examsJson.papers ?? []);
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

  const recentAttempts = useMemo(() => attempts.slice(0, 8), [attempts]);

  const topMistakes = useMemo(() => {
    if (!progress) return [];
    const entries = Object.entries(progress.mistakeDistribution) as Array<[MistakeTag, number]>;
    return entries
      .filter(([tag, count]) => count > 0 && tag !== 'SURE_SHOT')
      .sort((a, b) => b[1] - a[1]);
  }, [progress]);

  const startFullPaperCbt = async (targetPaper?: CompetitivePaper | null) => {
    setLaunchError(null);
    const key = targetPaper?.id ?? 'primary';
    setLaunchingId(key);

    try {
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
        throw new Error(json.error || 'Could not start CBT attempt.');
      }

      router.push(`/india/ctet/cbt/${json.data.attempt.id}`);
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Unable to start full paper CBT.');
      setLaunchingId(null);
    }
  };

  const practiceHref =
    paperCode === 'PAPER_2'
      ? `/india/ctet/practice?paper=PAPER_2&stream=${paper2Stream}`
      : '/india/ctet/practice?paper=PAPER_1';

  const activePaperMeta = exam?.papers[paperCode];

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <section className="space-y-5 pb-6 border-b border-[#e5e7eb]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[65ch]">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827]">
              CTET Practice Workspace
            </h1>
            <p className="text-sm text-[#4b5563] leading-relaxed">
              Full-length CBSE computer-based mock papers and chapter-wise practice drills with
              NCERT-aligned explanations. No negative marking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={loading || launchingId !== null || filteredPapers.length === 0}
              onClick={() => startFullPaperCbt(primaryMockPaper)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-sm font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>
                {launchingId === (primaryMockPaper?.id ?? 'primary')
                  ? 'Starting CBT...'
                  : 'Start Full Paper CBT'}
              </span>
              <ArrowRight size={15} />
            </button>

            <Link
              href={practiceHref}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-md bg-[#ffffff] hover:bg-[#f9fafb] border border-[#d1d5db] text-sm font-medium text-[#111827] transition-colors"
            >
              Topical Practice
            </Link>
          </div>
        </div>

        {/* Paper 1 / Paper 2 Switcher & Paper 2 Stream Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="CTET Paper selection"
              className="inline-flex rounded-md border border-[#e5e7eb] bg-[#ffffff] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={paperCode === 'PAPER_1'}
                onClick={() => {
                  setPaperCode('PAPER_1');
                  setLaunchError(null);
                }}
                className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium transition-colors ${
                  paperCode === 'PAPER_1'
                    ? 'bg-[#111827] text-white'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Paper 1 (Classes I–V)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={paperCode === 'PAPER_2'}
                onClick={() => {
                  setPaperCode('PAPER_2');
                  setLaunchError(null);
                }}
                className={`px-3.5 py-1.5 rounded text-xs sm:text-sm font-medium transition-colors ${
                  paperCode === 'PAPER_2'
                    ? 'bg-[#111827] text-white'
                    : 'text-[#4b5563] hover:text-[#111827]'
                }`}
              >
                Paper 2 (Classes VI–VIII)
              </button>
            </div>

            {paperCode === 'PAPER_2' && (
              <div
                role="radiogroup"
                aria-label="Paper 2 subject stream"
                className="inline-flex items-center gap-1 rounded-md border border-[#e5e7eb] bg-[#ffffff] p-1"
              >
                <span className="px-2 text-xs text-[#6b7280]">Stream:</span>
                <button
                  type="button"
                  role="radio"
                  aria-checked={paper2Stream === 'math_sci_p2'}
                  onClick={() => setPaper2Stream('math_sci_p2')}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                    paper2Stream === 'math_sci_p2'
                      ? 'bg-[#eff6ff] text-[#1d4ed8]'
                      : 'text-[#4b5563] hover:text-[#111827]'
                  }`}
                >
                  Math &amp; Science
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={paper2Stream === 'social_studies'}
                  onClick={() => setPaper2Stream('social_studies')}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                    paper2Stream === 'social_studies'
                      ? 'bg-[#eff6ff] text-[#1d4ed8]'
                      : 'text-[#4b5563] hover:text-[#111827]'
                  }`}
                >
                  Social Studies
                </button>
              </div>
            )}
          </div>

          {activePaperMeta && (
            <p className="text-xs text-[#6b7280] tabular-nums">
              {activePaperMeta.stage} · {activePaperMeta.totalQuestions} MCQs ·{' '}
              {activePaperMeta.durationMinutes} min
            </p>
          )}
        </div>
      </section>

      {(loadError || launchError) && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2.5"
        >
          <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
          <span>{launchError || loadError}</span>
        </div>
      )}

      {/* Concise Metric Strip */}
      <section aria-label="Performance summary">
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y sm:divide-y-0 sm:divide-x divide-[#e5e7eb]">
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Completed Attempts</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : progress?.totalAttempts ?? 0}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Overall Accuracy</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : `${progress?.overallAccuracyPct ?? 0}%`}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Average Score</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : `${progress?.averageScorePct ?? 0}%`}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#6b7280]">Questions Answered</p>
            <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
              {loading ? '—' : progress?.totalQuestionsAnswered ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Available Mock Papers */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
            Available Mock Papers ({getPaperLabel(paperCode)})
          </h2>
          <span className="text-xs text-[#6b7280] tabular-nums">
            {filteredPapers.length} published
          </span>
        </div>

        <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg bg-[#ffffff]">
          {loading ? (
            <div className="p-6 text-sm text-[#6b7280]">Loading published mock papers...</div>
          ) : filteredPapers.length === 0 ? (
            <div className="p-6 text-sm text-[#4b5563]">
              No published full mock papers are available for {getPaperLabel(paperCode)} yet. Use{' '}
              <Link href={practiceHref} className="text-[#1d4ed8] underline underline-offset-2">
                Topical Practice
              </Link>{' '}
              to drill available chapter questions.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                  <th className="py-2.5 px-4">Paper Title</th>
                  <th className="py-2.5 px-4">Cycle</th>
                  <th className="py-2.5 px-4 text-right">Questions</th>
                  <th className="py-2.5 px-4 text-right">Duration</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] text-sm">
                {filteredPapers.map((paper) => {
                  const isBusy = launchingId === paper.id;
                  return (
                    <tr key={paper.id} className="hover:bg-[#fafaf8] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111827]">{paper.title}</div>
                        <div className="text-xs text-[#6b7280]">
                          {paper.isOfficialPyq ? 'Official PYQ' : 'Practice Mock'}
                          {paper.setCode ? ` · Set ${paper.setCode}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#4b5563] whitespace-nowrap">{paper.cycle}</td>
                      <td className="py-3 px-4 text-right text-[#111827] tabular-nums whitespace-nowrap">
                        {paper.totalQuestions}
                      </td>
                      <td className="py-3 px-4 text-right text-[#4b5563] tabular-nums whitespace-nowrap">
                        {paper.durationMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={launchingId !== null}
                          onClick={() => startFullPaperCbt(paper)}
                          className="inline-flex items-center px-3 py-1.5 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f3f4f6] text-xs font-medium text-[#111827] transition-colors disabled:opacity-50"
                        >
                          {isBusy ? 'Starting...' : 'Start CBT'}
                        </button>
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold tracking-tight text-[#111827]">Recent Attempts</h2>
            <Link
              href="/india/ctet/progress"
              className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
            >
              View full progress
            </Link>
          </div>

          <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg bg-[#ffffff]">
            {loading ? (
              <div className="p-6 text-sm text-[#6b7280]">Loading attempts...</div>
            ) : recentAttempts.length === 0 ? (
              <div className="p-6 text-sm text-[#4b5563]">
                You have not started a CTET attempt yet. Launch a full mock paper above or start a
                short topical drill.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                    <th className="py-2.5 px-4">Attempt</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Score</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb] text-sm">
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
                      <tr key={attempt.id} className="hover:bg-[#fafaf8] transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#111827] max-w-[240px] truncate">
                            {attempt.title}
                          </div>
                          <div className="text-xs text-[#6b7280] tabular-nums">
                            {getPaperLabel(attempt.paperCode)} ·{' '}
                            {formatDateShort(attempt.submittedAt || attempt.startedAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4b5563] whitespace-nowrap">
                          {MODE_LABELS[attempt.mode]}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap text-[#111827]">
                          {isSubmitted && attempt.score !== null
                            ? `${attempt.score} / ${attempt.maxScore}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                              isSubmitted
                                ? 'bg-[#ecfdf5] text-[#047857]'
                                : 'bg-[#fffbeb] text-[#b45309]'
                            }`}
                          >
                            {isSubmitted ? 'Submitted' : 'In Progress'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            href={actionHref}
                            className="text-xs font-medium text-[#1d4ed8] hover:text-[#1e40af] underline-offset-2 hover:underline"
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
          <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
            Top Mistake Patterns
          </h2>

          <div className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y divide-[#e5e7eb]">
            {loading ? (
              <div className="p-5 text-sm text-[#6b7280]">Loading mistake summary...</div>
            ) : topMistakes.length === 0 ? (
              <div className="p-5 text-sm text-[#4b5563] leading-relaxed">
                Tag incorrect or guessed answers during topical practice or 1-to-1 analysis to see
                your recurring mistake patterns here.
              </div>
            ) : (
              topMistakes.map(([tag, count]) => (
                <div key={tag} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-[#111827]">{MISTAKE_TAG_LABELS[tag]}</span>
                  <span className="font-semibold text-[#be123c] tabular-nums">{count}</span>
                </div>
              ))
            )}

            {!loading && progress && progress.weakestChapters.length > 0 && (
              <div className="p-4 bg-[#fafaf8] space-y-2">
                <p className="text-xs font-medium text-[#4b5563]">Weakest Chapters</p>
                <ul className="space-y-1.5">
                  {progress.weakestChapters.slice(0, 3).map((ch) => (
                    <li
                      key={ch.chapterId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#111827] truncate">{ch.chapterName}</span>
                      <span className="text-[#be123c] font-medium tabular-nums whitespace-nowrap">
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
