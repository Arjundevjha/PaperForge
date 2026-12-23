'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  FileJson,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  CompetitiveDifficulty,
  CompetitiveOverviewStats,
  CompetitivePaper,
  CompetitiveQuestion,
  CompetitiveQuestionStatus,
  CompetitiveSubjectDef,
  CtetPaperCode,
  McqOptionKey,
} from '@paperforge/competitive';
import { useAuth } from '../auth/AuthProvider';

interface AdminPaperRow extends CompetitivePaper {
  loadedQuestions: number;
}

interface RecentAttemptRow {
  id: string;
  userId: string;
  title: string;
  paperCode: CtetPaperCode;
  mode: string;
  status: string;
  score: number | null;
  maxScore: number;
  startedAt: string;
  submittedAt: string | null;
}

interface OverviewResponse {
  success?: boolean;
  stats?: CompetitiveOverviewStats;
  syllabus?: CompetitiveSubjectDef[];
  papers?: AdminPaperRow[];
  subjectCoverage?: Record<
    string,
    { published: number; draft: number; flagged: number; bilingualCount: number }
  >;
  recentAttempts?: RecentAttemptRow[];
  uniqueCandidates?: number;
  error?: string;
}

interface QuestionsResponse {
  success?: boolean;
  questions?: CompetitiveQuestion[];
  total?: number;
  error?: string;
}

interface ImportResult {
  success?: boolean;
  dryRun?: boolean;
  papersCount?: number;
  incomingQuestions?: number;
  newQuestions?: number;
  duplicateQuestions?: number;
  inserted?: number;
  updated?: number;
  error?: string;
  details?: string[];
}

type AdminTab = 'overview' | 'questions' | 'import';

interface QuestionDraft {
  id?: string;
  paperCode: CtetPaperCode;
  subjectId: string;
  chapterId: string;
  topic: string;
  difficulty: CompetitiveDifficulty;
  status: CompetitiveQuestionStatus;
  sourceCitation: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: McqOptionKey;
  explanation: string;
}

const SAMPLE_PACK_TEMPLATE = JSON.stringify(
  {
    examId: 'ctet',
    papers: [
      {
        id: 'ctet-2025-p1-set-a',
        examId: 'ctet',
        paperCode: 'PAPER_1',
        title: 'CTET Jan 2025 Paper 1 (Set A)',
        cycle: 'Jan 2025',
        year: 2025,
        setCode: 'A',
        totalQuestions: 150,
        durationMinutes: 150,
        isOfficialPyq: true,
        status: 'PUBLISHED',
      },
    ],
    questions: [
      {
        examId: 'ctet',
        paperId: 'ctet-2025-p1-set-a',
        paperCode: 'PAPER_1',
        subjectId: 'cdp',
        chapterId: 'cdp-piaget-vygotsky',
        topic: 'Cognitive Development',
        questionNumber: 1,
        difficulty: 'MEDIUM',
        marks: 1,
        negativeMarks: 0,
        correctOption: 'B',
        sourceCitation: 'CBSE CTET Jan 2025 Paper 1 Q1',
        status: 'PUBLISHED',
        content: {
          en: {
            stem: 'Which classroom practice best reflects Jean Piaget’s constructivist view of learning?',
            options: [
              { key: 'A', text: 'Rote memorization of definitions before hands-on tasks' },
              { key: 'B', text: 'Providing concrete manipulatives so learners actively build schemas' },
              { key: 'C', text: 'Uniform lecture delivery without student questioning' },
              { key: 'D', text: 'Daily timed recall drills without feedback' },
            ],
            explanation:
              'Piaget emphasized active knowledge construction through assimilation and accommodation when learners interact with concrete experiences.',
          },
        },
      },
    ],
  },
  null,
  2,
);

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CtetAdminConsole() {
  const router = useRouter();
  const { user, role, isLoading: authLoading, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [stats, setStats] = useState<CompetitiveOverviewStats | null>(null);
  const [syllabus, setSyllabus] = useState<CompetitiveSubjectDef[]>([]);
  const [papers, setPapers] = useState<AdminPaperRow[]>([]);
  const [subjectCoverage, setSubjectCoverage] = useState<
    Record<string, { published: number; draft: number; flagged: number; bilingualCount: number }>
  >({});
  const [recentAttempts, setRecentAttempts] = useState<RecentAttemptRow[]>([]);
  const [uniqueCandidates, setUniqueCandidates] = useState(0);

  // Question Bank state
  const [questions, setQuestions] = useState<CompetitiveQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [filterPaper, setFilterPaper] = useState<'ALL' | CtetPaperCode>('ALL');
  const [filterSubject, setFilterSubject] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | CompetitiveQuestionStatus>('ALL');
  const [filterDifficulty, setFilterDifficulty] = useState<'ALL' | CompetitiveDifficulty>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<QuestionDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  // Importer state
  const [packJson, setPackJson] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    } else if (!authLoading && user && role !== 'ADMIN') {
      router.replace(role === 'CANDIDATE' ? '/india/ctet' : '/sg');
    }
  }, [authLoading, user, role, router]);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch('/api/admin/competitive/overview', { cache: 'no-store' });
      const json = (await res.json()) as OverviewResponse;
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load CTET admin overview.');
      }
      setStats(json.stats ?? null);
      setSyllabus(json.syllabus ?? []);
      setPapers(json.papers ?? []);
      setSubjectCoverage(json.subjectCoverage ?? {});
      setRecentAttempts(json.recentAttempts ?? []);
      setUniqueCandidates(json.uniqueCandidates ?? 0);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to load overview.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchQuestions = useCallback(async () => {
    setLoadingQuestions(true);
    setQuestionsError(null);
    try {
      const params = new URLSearchParams();
      if (filterPaper !== 'ALL') params.set('paperCode', filterPaper);
      if (filterSubject !== 'ALL') params.set('subjectId', filterSubject);
      if (filterStatus !== 'ALL') params.set('status', filterStatus);
      if (filterDifficulty !== 'ALL') params.set('difficulty', filterDifficulty);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`/api/admin/competitive/questions?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as QuestionsResponse;
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load questions.');
      }
      setQuestions(json.questions ?? []);
    } catch (err) {
      setQuestionsError(err instanceof Error ? err.message : 'Unable to load questions.');
    } finally {
      setLoadingQuestions(false);
    }
  }, [filterPaper, filterSubject, filterStatus, filterDifficulty, searchQuery]);

  useEffect(() => {
    if (!authLoading && user && role === 'ADMIN') {
      void fetchOverview();
    }
  }, [authLoading, user, role, fetchOverview]);

  useEffect(() => {
    if (!authLoading && user && role === 'ADMIN' && activeTab === 'questions') {
      void fetchQuestions();
    }
  }, [authLoading, user, role, activeTab, fetchQuestions]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, CompetitiveSubjectDef>();
    for (const s of syllabus) map.set(s.id, s);
    return map;
  }, [syllabus]);

  const openNewQuestionModal = () => {
    const defaultSubject = syllabus[0];
    const defaultChapter = defaultSubject?.chapters[0];
    setDraft({
      paperCode: 'PAPER_1',
      subjectId: defaultSubject?.id ?? 'cdp',
      chapterId: defaultChapter?.id ?? 'cdp-growth-development',
      topic: defaultChapter?.name ?? 'Child Development',
      difficulty: 'MEDIUM',
      status: 'PUBLISHED',
      sourceCitation: 'Original CTET Practice',
      stem: '',
      optionA: '',
      optionB: '',
      optionC: '',
      optionD: '',
      correctOption: 'A',
      explanation: '',
    });
    setDraftError(null);
    setEditorOpen(true);
  };

  const openEditQuestionModal = (q: CompetitiveQuestion) => {
    const getOpt = (key: McqOptionKey) =>
      q.content.en.options.find((o) => o.key === key)?.text ?? '';
    setDraft({
      id: q.id,
      paperCode: q.paperCode,
      subjectId: q.subjectId,
      chapterId: q.chapterId,
      topic: q.topic,
      difficulty: q.difficulty,
      status: q.status,
      sourceCitation: q.sourceCitation,
      stem: q.content.en.stem,
      optionA: getOpt('A'),
      optionB: getOpt('B'),
      optionC: getOpt('C'),
      optionD: getOpt('D'),
      correctOption: q.correctOption,
      explanation: q.content.en.explanation,
    });
    setDraftError(null);
    setEditorOpen(true);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSavingDraft(true);
    setDraftError(null);

    try {
      const content = {
        en: {
          stem: draft.stem.trim(),
          options: [
            { key: 'A' as const, text: draft.optionA.trim() },
            { key: 'B' as const, text: draft.optionB.trim() },
            { key: 'C' as const, text: draft.optionC.trim() },
            { key: 'D' as const, text: draft.optionD.trim() },
          ],
          explanation: draft.explanation.trim(),
        },
      };

      const isEdit = Boolean(draft.id);
      const url = isEdit
        ? `/api/admin/competitive/questions/${draft.id}`
        : '/api/admin/competitive/questions';
      const method = isEdit ? 'PATCH' : 'POST';

      const payload = isEdit
        ? {
            status: draft.status,
            difficulty: draft.difficulty,
            subjectId: draft.subjectId,
            chapterId: draft.chapterId,
            topic: draft.topic.trim(),
            correctOption: draft.correctOption,
            sourceCitation: draft.sourceCitation.trim(),
            content,
          }
        : {
            examId: 'ctet',
            paperCode: draft.paperCode,
            subjectId: draft.subjectId,
            chapterId: draft.chapterId,
            topic: draft.topic.trim(),
            difficulty: draft.difficulty,
            status: draft.status,
            correctOption: draft.correctOption,
            sourceCitation: draft.sourceCitation.trim(),
            content,
          };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        details?: string[];
      };

      if (!res.ok || !json.success) {
        const detailStr = json.details?.length ? ` (${json.details.join('; ')})` : '';
        throw new Error((json.error || 'Failed to save question.') + detailStr);
      }

      setEditorOpen(false);
      setDraft(null);
      await Promise.all([fetchQuestions(), fetchOverview()]);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleToggleQuestionStatus = async (q: CompetitiveQuestion) => {
    const nextStatus: CompetitiveQuestionStatus =
      q.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setBusyQuestionId(q.id);
    try {
      const res = await fetch(`/api/admin/competitive/questions/${q.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setQuestions((prev) =>
          prev.map((item) => (item.id === q.id ? { ...item, status: nextStatus } : item)),
        );
        void fetchOverview();
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPackJson(reader.result);
        setImportResult(null);
      }
    };
    reader.readAsText(file);
  };

  const runPackImport = async (dryRun: boolean) => {
    setImportResult(null);
    if (!packJson.trim()) {
      setImportResult({ error: 'Paste a CTET JSON pack or upload a .json file first.' });
      return;
    }

    let parsedPack: unknown;
    try {
      parsedPack = JSON.parse(packJson);
    } catch {
      setImportResult({ error: 'Invalid JSON syntax. Please check commas and quotes.' });
      return;
    }

    setImporting(true);
    try {
      const res = await fetch('/api/admin/competitive/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pack: parsedPack, dryRun }),
      });
      const json = (await res.json()) as ImportResult;
      setImportResult(json);
      if (res.ok && json.success && !dryRun) {
        void fetchOverview();
      }
    } catch (err) {
      setImportResult({
        error: err instanceof Error ? err.message : 'Network error during import.',
      });
    } finally {
      setImporting(false);
    }
  };

  if (authLoading || !user || role !== 'ADMIN') {
    return (
      <div className="min-h-screen bg-[#f6f7f9] text-[#0f172a] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-[#475569]">
          <RefreshCw size={16} className="animate-spin" />
          <span>Verifying administrator session...</span>
        </div>
      </div>
    );
  }

  const draftSubjectDef = draft ? subjectMap.get(draft.subjectId) : undefined;

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#0f172a] flex flex-col">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-[#0f172a] text-white border-b border-[#1e293b]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="text-sm font-semibold tracking-tight text-[#cbd5e1] hover:text-white transition-colors"
            >
              PaperForge Admin
            </Link>
            <span className="text-[#475569]">/</span>
            <span className="text-sm font-semibold text-white truncate">
              India CTET Console
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/india/ctet"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1e293b] hover:bg-[#334155] text-xs font-medium text-[#e2e8f0] transition-colors"
            >
              <span>Candidate View</span>
              <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              onClick={() => {
                void fetchOverview();
                if (activeTab === 'questions') void fetchQuestions();
              }}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1e293b] hover:bg-[#334155] text-xs font-medium text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={loadingOverview ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push('/login');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#cbd5e1] hover:text-white transition-colors"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Sub-nav Tabs */}
        <div className="bg-[#ffffff] border-b border-[#e2e8f0]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'overview', label: 'Overview & Coverage', icon: LayoutDashboard },
                { id: 'questions', label: 'Question Bank', icon: Database },
                { id: 'import', label: 'Papers & JSON Importer', icon: FileJson },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#1d4ed8] text-[#1d4ed8]'
                      : 'border-transparent text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {overviewError && (
          <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
            <span>{overviewError}</span>
          </div>
        )}

        {/* TAB 1: OVERVIEW & SUBJECT COVERAGE */}
        {activeTab === 'overview' && (
          <div className="space-y-7">
            {/* KPI Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4">
                <p className="text-xs text-[#64748b]">Published Questions</p>
                <p className="mt-1 text-2xl font-bold text-[#0f172a] tabular-nums">
                  {loadingOverview ? '—' : stats?.publishedQuestions ?? 0}
                </p>
                <p className="text-[11px] text-[#64748b] mt-0.5 tabular-nums">
                  {stats?.totalQuestions ?? 0} total · {stats?.flaggedQuestions ?? 0} flagged
                </p>
              </div>

              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4">
                <p className="text-xs text-[#64748b]">Mock Papers</p>
                <p className="mt-1 text-2xl font-bold text-[#0f172a] tabular-nums">
                  {loadingOverview ? '—' : stats?.publishedPapers ?? 0}
                </p>
                <p className="text-[11px] text-[#64748b] mt-0.5 tabular-nums">
                  {stats?.totalPapers ?? 0} total configured
                </p>
              </div>

              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4">
                <p className="text-xs text-[#64748b]">Paper 1 / Paper 2</p>
                <p className="mt-1 text-2xl font-bold text-[#0f172a] tabular-nums">
                  {loadingOverview
                    ? '—'
                    : `${stats?.questionsByPaper.PAPER_1 ?? 0} / ${stats?.questionsByPaper.PAPER_2 ?? 0}`}
                </p>
                <p className="text-[11px] text-[#64748b] mt-0.5">Questions by paper</p>
              </div>

              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4">
                <p className="text-xs text-[#64748b]">Candidate Attempts</p>
                <p className="mt-1 text-2xl font-bold text-[#0f172a] tabular-nums">
                  {loadingOverview ? '—' : stats?.totalAttempts ?? 0}
                </p>
                <p className="text-[11px] text-[#64748b] mt-0.5 tabular-nums">
                  {stats?.submittedAttempts ?? 0} submitted
                </p>
              </div>

              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4">
                <p className="text-xs text-[#64748b]">Active Candidates</p>
                <p className="mt-1 text-2xl font-bold text-[#1d4ed8] tabular-nums">
                  {loadingOverview ? '—' : uniqueCandidates}
                </p>
                <p className="text-[11px] text-[#64748b] mt-0.5">Recent attempt users</p>
              </div>
            </section>

            {/* Subject Coverage Matrix */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#0f172a]">
                    CBSE Syllabus Question Coverage
                  </h2>
                  <p className="text-xs text-[#64748b]">
                    Compare published MCQ inventory against official CBSE per-paper question targets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('import')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-medium text-white"
                >
                  <Upload size={13} />
                  <span>Import JSON Pack</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-[#ffffff]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-xs font-medium text-[#64748b]">
                      <th className="py-2.5 px-4">Subject</th>
                      <th className="py-2.5 px-4">Papers</th>
                      <th className="py-2.5 px-4 text-right">CBSE Target</th>
                      <th className="py-2.5 px-4 text-right">Published</th>
                      <th className="py-2.5 px-4 text-right">Hindi Ready</th>
                      <th className="py-2.5 px-4">Coverage</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2e8f0] text-sm">
                    {syllabus.map((subj) => {
                      const cov = subjectCoverage[subj.id] ?? {
                        published: 0,
                        draft: 0,
                        flagged: 0,
                        bilingualCount: 0,
                      };
                      const pct = Math.min(
                        100,
                        Math.round((cov.published / Math.max(1, subj.questionCount)) * 100),
                      );
                      return (
                        <tr key={subj.id} className="hover:bg-[#f8fafc]">
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#0f172a]">{subj.name}</div>
                            <div className="text-xs text-[#64748b]">
                              {subj.chapters.length} chapters · id: {subj.id}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                            {subj.paperCodes.map((p) => (p === 'PAPER_1' ? 'P1' : 'P2')).join(' & ')}
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-[#475569] tabular-nums">
                            {subj.questionCount}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-[#0f172a] tabular-nums">
                            {cov.published}
                            {cov.draft > 0 && (
                              <span className="text-xs font-normal text-[#64748b] ml-1">
                                (+{cov.draft} draft)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-[#475569] tabular-nums">
                            {cov.bilingualCount}
                          </td>
                          <td className="py-3 px-4 w-40">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 flex-1 rounded-full bg-[#f1f5f9] overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    pct >= 100
                                      ? 'bg-[#059669]'
                                      : pct >= 35
                                      ? 'bg-[#2563eb]'
                                      : 'bg-[#d97706]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-xs text-[#475569] tabular-nums w-8 text-right">
                                {pct}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setFilterSubject(subj.id);
                                setActiveTab('questions');
                              }}
                              className="text-xs font-medium text-[#1d4ed8] hover:underline"
                            >
                              Browse Qs
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Recent Candidate Attempts */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-[#0f172a]">
                Recent Candidate Attempts
              </h2>
              <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-[#ffffff]">
                {recentAttempts.length === 0 ? (
                  <div className="p-6 text-sm text-[#64748b]">
                    No candidate attempts recorded yet. Once candidates launch CBT mocks or topical
                    drills, their submissions will appear here.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-xs font-medium text-[#64748b]">
                        <th className="py-2.5 px-4">Attempt</th>
                        <th className="py-2.5 px-4">Candidate ID</th>
                        <th className="py-2.5 px-4">Mode</th>
                        <th className="py-2.5 px-4 text-right">Score</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e2e8f0] text-sm">
                      {recentAttempts.map((att) => (
                        <tr key={att.id} className="hover:bg-[#f8fafc]">
                          <td className="py-3 px-4 font-medium text-[#0f172a] max-w-[240px] truncate">
                            {att.title}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#64748b]">
                            {att.userId.slice(0, 12)}…
                          </td>
                          <td className="py-3 px-4 text-xs text-[#475569]">{att.mode}</td>
                          <td className="py-3 px-4 text-right tabular-nums font-medium text-[#0f172a]">
                            {att.score !== null ? `${att.score} / ${att.maxScore}` : '—'}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                                att.status === 'SUBMITTED'
                                  ? 'bg-[#ecfdf5] text-[#047857]'
                                  : 'bg-[#fef3c7] text-[#b45309]'
                              }`}
                            >
                              {att.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-[#64748b] tabular-nums whitespace-nowrap">
                            {formatDateTime(att.submittedAt || att.startedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: QUESTION BANK MANAGER */}
        {activeTab === 'questions' && (
          <div className="space-y-5">
            {/* Filter & Action Toolbar */}
            <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search size={14} className="absolute left-3 top-2.5 text-[#64748b]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search stem or topic..."
                    className="w-full pl-8 pr-3 py-2 rounded-md border border-[#cbd5e1] text-xs text-[#0f172a] focus:outline-none focus:border-[#1d4ed8]"
                  />
                </div>

                <select
                  aria-label="Filter by paper"
                  value={filterPaper}
                  onChange={(e) => setFilterPaper(e.target.value as 'ALL' | CtetPaperCode)}
                  className="px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white text-xs text-[#0f172a]"
                >
                  <option value="ALL">All Papers</option>
                  <option value="PAPER_1">Paper 1</option>
                  <option value="PAPER_2">Paper 2</option>
                </select>

                <select
                  aria-label="Filter by subject"
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white text-xs text-[#0f172a]"
                >
                  <option value="ALL">All Subjects</option>
                  {syllabus.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortName}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by difficulty"
                  value={filterDifficulty}
                  onChange={(e) =>
                    setFilterDifficulty(e.target.value as 'ALL' | CompetitiveDifficulty)
                  }
                  className="px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white text-xs text-[#0f172a]"
                >
                  <option value="ALL">All Difficulty</option>
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>

                <select
                  aria-label="Filter by status"
                  value={filterStatus}
                  onChange={(e) =>
                    setFilterStatus(e.target.value as 'ALL' | CompetitiveQuestionStatus)
                  }
                  className="px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white text-xs text-[#0f172a]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="FLAGGED">Flagged</option>
                </select>
              </div>

              <button
                type="button"
                onClick={openNewQuestionModal}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-semibold text-white whitespace-nowrap"
              >
                <Plus size={14} />
                <span>New Question</span>
              </button>
            </div>

            {questionsError && (
              <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
                {questionsError}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-[#ffffff]">
              <div className="px-4 py-2.5 border-b border-[#e2e8f0] bg-[#f8fafc] flex items-center justify-between text-xs text-[#64748b]">
                <span>Showing {questions.length} CTET questions</span>
                {loadingQuestions && <span>Refreshing...</span>}
              </div>
              {loadingQuestions && questions.length === 0 ? (
                <div className="p-6 text-sm text-[#64748b]">Loading question bank...</div>
              ) : questions.length === 0 ? (
                <div className="p-6 text-sm text-[#475569]">
                  No questions match your current filters.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-xs font-medium text-[#64748b]">
                      <th className="py-2.5 px-4">Question Stem &amp; Topic</th>
                      <th className="py-2.5 px-4">Paper / Subject</th>
                      <th className="py-2.5 px-4">Key</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2e8f0] text-sm">
                    {questions.map((q) => (
                      <tr key={q.id} className="hover:bg-[#f8fafc]">
                        <td className="py-3 px-4 max-w-md">
                          <p className="text-xs font-medium text-[#0f172a] line-clamp-2">
                            {q.content.en.stem}
                          </p>
                          <p className="text-[11px] text-[#64748b] mt-0.5">
                            {q.topic} · {q.difficulty} · {q.sourceCitation}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                          <div className="font-medium text-[#0f172a]">
                            {q.paperCode === 'PAPER_1' ? 'Paper 1' : 'Paper 2'}
                          </div>
                          <div>{subjectMap.get(q.subjectId)?.shortName ?? q.subjectId}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#047857]">
                          {q.correctOption}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${
                              q.status === 'PUBLISHED'
                                ? 'bg-[#ecfdf5] text-[#047857]'
                                : q.status === 'FLAGGED'
                                ? 'bg-[#fff1f2] text-[#be123c]'
                                : 'bg-[#f1f5f9] text-[#475569]'
                            }`}
                          >
                            {q.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              disabled={busyQuestionId === q.id}
                              onClick={() => handleToggleQuestionStatus(q)}
                              className="text-xs font-medium text-[#475569] hover:text-[#0f172a] disabled:opacity-40"
                            >
                              {q.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditQuestionModal(q)}
                              className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PAPERS & BULK JSON IMPORTER */}
        {activeTab === 'import' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Papers List */}
            <section className="lg:col-span-5 space-y-3">
              <h2 className="text-base font-semibold text-[#0f172a]">Configured Mock Papers</h2>
              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] divide-y divide-[#e2e8f0]">
                {papers.length === 0 ? (
                  <div className="p-5 text-sm text-[#64748b]">No papers imported yet.</div>
                ) : (
                  papers.map((p) => (
                    <div key={p.id} className="p-4 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#0f172a]">{p.title}</p>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            p.status === 'PUBLISHED'
                              ? 'bg-[#ecfdf5] text-[#047857]'
                              : 'bg-[#f1f5f9] text-[#475569]'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748b] tabular-nums">
                        {p.paperCode === 'PAPER_1' ? 'Paper 1' : 'Paper 2'} · {p.cycle} ·{' '}
                        {p.loadedQuestions} / {p.totalQuestions} Qs loaded · {p.durationMinutes} min
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Bulk JSON Pack Uploader */}
            <section className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0f172a]">
                  Bulk CTET JSON Pack Importer
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setPackJson(SAMPLE_PACK_TEMPLATE);
                    setImportResult(null);
                  }}
                  className="text-xs font-medium text-[#1d4ed8] hover:underline"
                >
                  Load Sample Template
                </button>
              </div>

              <div className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#475569]">
                    Upload a validated JSON pack to bulk-add CBSE CTET PYQ papers and questions.
                    Duplicate stems are skipped automatically by SHA-256 hash.
                  </p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#cbd5e1] bg-[#f8fafc] hover:bg-[#f1f5f9] text-xs font-medium text-[#0f172a] cursor-pointer">
                    <Upload size={13} />
                    <span>Upload .json File</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <textarea
                  rows={14}
                  value={packJson}
                  onChange={(e) => setPackJson(e.target.value)}
                  placeholder='Paste JSON pack here (click "Load Sample Template" to inspect format)...'
                  className="w-full rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-3 font-mono text-xs text-[#0f172a] focus:outline-none focus:border-[#1d4ed8]"
                />

                {importResult && (
                  <div
                    className={`rounded-lg border p-3.5 text-xs space-y-1.5 ${
                      importResult.success
                        ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
                        : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {importResult.success ? (
                        <CheckCircle2 size={15} />
                      ) : (
                        <AlertCircle size={15} />
                      )}
                      <span>
                        {importResult.success
                          ? importResult.dryRun
                            ? 'Dry-Run Validation Passed'
                            : 'Import Completed Successfully'
                          : importResult.error || 'Import Failed'}
                      </span>
                    </div>
                    {importResult.success && (
                      <p className="tabular-nums">
                        Papers: {importResult.papersCount} · Incoming Qs:{' '}
                        {importResult.incomingQuestions} · New: {importResult.newQuestions} ·
                        Duplicates skipped: {importResult.duplicateQuestions}
                        {!importResult.dryRun &&
                          ` · Inserted: ${importResult.inserted ?? 0}, Updated: ${importResult.updated ?? 0}`}
                      </p>
                    )}
                    {importResult.details && importResult.details.length > 0 && (
                      <ul className="list-disc pl-5 space-y-0.5">
                        {importResult.details.slice(0, 6).map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => runPackImport(true)}
                    className="px-4 py-2 rounded-md border border-[#cbd5e1] bg-white hover:bg-[#f8fafc] text-xs font-medium text-[#0f172a] disabled:opacity-50"
                  >
                    {importing ? 'Validating...' : 'Validate (Dry Run)'}
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => runPackImport(false)}
                    className="px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {importing ? 'Importing...' : 'Import to Live Database'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Question Create / Edit Modal */}
      {editorOpen && draft && (
        <div
          className="fixed inset-0 z-50 bg-[#0f172a]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={draft.id ? 'Edit CTET Question' : 'Create CTET Question'}
        >
          <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0f172a]">
                {draft.id ? 'Edit CTET Question' : 'New CTET Question'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1 text-[#64748b] hover:text-[#0f172a]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDraft} className="p-5 space-y-4 text-xs">
              {draftError && (
                <div className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-[#991b1b]">
                  {draftError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Paper</label>
                  <select
                    disabled={Boolean(draft.id)}
                    value={draft.paperCode}
                    onChange={(e) =>
                      setDraft({ ...draft, paperCode: e.target.value as CtetPaperCode })
                    }
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white disabled:bg-[#f1f5f9]"
                  >
                    <option value="PAPER_1">Paper 1</option>
                    <option value="PAPER_2">Paper 2</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#334155] mb-1">Subject</label>
                  <select
                    value={draft.subjectId}
                    onChange={(e) => {
                      const nextSubj = subjectMap.get(e.target.value);
                      setDraft({
                        ...draft,
                        subjectId: e.target.value,
                        chapterId: nextSubj?.chapters[0]?.id ?? draft.chapterId,
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white"
                  >
                    {syllabus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#334155] mb-1">Chapter</label>
                  <select
                    value={draft.chapterId}
                    onChange={(e) => setDraft({ ...draft, chapterId: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white"
                  >
                    {(draftSubjectDef?.chapters ?? []).map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Topic Label</label>
                  <input
                    type="text"
                    required
                    value={draft.topic}
                    onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Difficulty</label>
                  <select
                    value={draft.difficulty}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        difficulty: e.target.value as CompetitiveDifficulty,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Status</label>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        status: e.target.value as CompetitiveQuestionStatus,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white"
                  >
                    <option value="PUBLISHED">Published</option>
                    <option value="DRAFT">Draft</option>
                    <option value="FLAGGED">Flagged</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#334155] mb-1">Question Stem (EN)</label>
                <textarea
                  required
                  rows={3}
                  value={draft.stem}
                  onChange={(e) => setDraft({ ...draft, stem: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-[#cbd5e1]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    ['A', 'optionA'],
                    ['B', 'optionB'],
                    ['C', 'optionC'],
                    ['D', 'optionD'],
                  ] as const
                ).map(([key, field]) => (
                  <div key={key}>
                    <label className="block font-medium text-[#334155] mb-1">Option {key}</label>
                    <input
                      type="text"
                      required
                      value={draft[field]}
                      onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1]"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Correct Option</label>
                  <select
                    value={draft.correctOption}
                    onChange={(e) =>
                      setDraft({ ...draft, correctOption: e.target.value as McqOptionKey })
                    }
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1] bg-white"
                  >
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    <option value="C">Option C</option>
                    <option value="D">Option D</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Source Citation</label>
                  <input
                    type="text"
                    required
                    value={draft.sourceCitation}
                    onChange={(e) => setDraft({ ...draft, sourceCitation: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-md border border-[#cbd5e1]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#334155] mb-1">
                  NCERT-Grounded Explanation (EN)
                </label>
                <textarea
                  required
                  rows={3}
                  value={draft.explanation}
                  onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-[#cbd5e1]"
                />
              </div>

              <div className="pt-3 border-t border-[#e2e8f0] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#cbd5e1] text-[#334155] hover:bg-[#f8fafc]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDraft}
                  className="px-4 py-2 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-semibold disabled:opacity-50"
                >
                  {savingDraft ? 'Saving...' : draft.id ? 'Save Changes' : 'Create Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
