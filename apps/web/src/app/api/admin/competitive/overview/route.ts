import { NextResponse } from 'next/server';
import { CTET_EXAM_CONFIG, CTET_SYLLABUS, type CtetPaperCode } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../../lib/supabase/competitive-repo';
import { getSupabaseAdmin } from '../../../../../lib/supabase/admin';
import { requireAdminSession } from '../_auth';

interface RecentAttemptSummary {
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

export async function GET(request: Request) {
  const auth = await requireAdminSession(request);
  if (auth.error) return auth.error;

  try {
    const repo = getCompetitiveRepo();
    const [stats, papers, questions] = await Promise.all([
      repo.getOverviewStats('ctet'),
      repo.listPapers({ examId: 'ctet' }),
      repo.listQuestions({ examId: 'ctet' }),
    ]);

    const subjectCoverage: Record<
      string,
      {
        published: number;
        draft: number;
        flagged: number;
        bilingualCount: number;
      }
    > = {};

    const paperQuestionCounts: Record<string, number> = {};

    for (const q of questions) {
      const bucket = subjectCoverage[q.subjectId] ?? {
        published: 0,
        draft: 0,
        flagged: 0,
        bilingualCount: 0,
      };
      if (q.status === 'PUBLISHED') bucket.published += 1;
      else if (q.status === 'DRAFT') bucket.draft += 1;
      else if (q.status === 'FLAGGED') bucket.flagged += 1;
      if (q.content.hi) bucket.bilingualCount += 1;
      subjectCoverage[q.subjectId] = bucket;

      if (q.paperId) {
        paperQuestionCounts[q.paperId] = (paperQuestionCounts[q.paperId] ?? 0) + 1;
      }
    }

    let recentAttempts: RecentAttemptSummary[] = [];
    let uniqueCandidates = 0;

    const adminClient = getSupabaseAdmin();
    if (adminClient) {
      const { data: attemptRows } = await adminClient
        .from('competitive_attempts')
        .select('id, user_id, title, paper_code, mode, status, score, max_score, started_at, submitted_at')
        .eq('exam_id', 'ctet')
        .order('started_at', { ascending: false })
        .limit(20);

      if (Array.isArray(attemptRows)) {
        const userSet = new Set<string>();
        recentAttempts = attemptRows.map((row: Record<string, unknown>) => {
          const uid = String(row.user_id ?? '');
          if (uid) userSet.add(uid);
          return {
            id: String(row.id),
            userId: uid,
            title: String(row.title ?? 'CTET Attempt'),
            paperCode: (row.paper_code === 'PAPER_2' ? 'PAPER_2' : 'PAPER_1') as CtetPaperCode,
            mode: String(row.mode ?? 'CBT_FULL'),
            status: String(row.status ?? 'IN_PROGRESS'),
            score: row.score !== null && row.score !== undefined ? Number(row.score) : null,
            maxScore: Number(row.max_score ?? 0),
            startedAt: String(row.started_at ?? ''),
            submittedAt: row.submitted_at ? String(row.submitted_at) : null,
          };
        });
        uniqueCandidates = userSet.size;
      }
    }

    return NextResponse.json({
      success: true,
      exam: CTET_EXAM_CONFIG,
      syllabus: CTET_SYLLABUS,
      stats,
      papers: papers.map((p) => ({
        ...p,
        loadedQuestions: paperQuestionCounts[p.id] ?? 0,
      })),
      subjectCoverage,
      recentAttempts,
      uniqueCandidates,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load CTET admin overview.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
