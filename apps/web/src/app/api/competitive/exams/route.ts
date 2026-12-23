import { NextResponse } from 'next/server';
import { CTET_EXAM_CONFIG, CTET_SYLLABUS } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { requireCompetitiveSession } from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  try {
    const repo = getCompetitiveRepo();
    const [papers, questions] = await Promise.all([
      repo.listPapers({ examId: 'ctet', status: 'PUBLISHED' }),
      repo.listQuestions({ examId: 'ctet', status: 'PUBLISHED' }),
    ]);

    const questionCountsByPaperSubject: Record<'PAPER_1' | 'PAPER_2', Record<string, number>> = {
      PAPER_1: {},
      PAPER_2: {},
    };
    const questionCountsByChapter: Record<string, number> = {};

    for (const q of questions) {
      questionCountsByPaperSubject[q.paperCode][q.subjectId] =
        (questionCountsByPaperSubject[q.paperCode][q.subjectId] ?? 0) + 1;
      questionCountsByChapter[q.chapterId] = (questionCountsByChapter[q.chapterId] ?? 0) + 1;
    }

    return NextResponse.json({
      success: true,
      exam: CTET_EXAM_CONFIG,
      syllabus: CTET_SYLLABUS,
      papers,
      questionCountsByPaperSubject,
      questionCountsByChapter,
      totalPublishedQuestions: questions.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load competitive exams.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
