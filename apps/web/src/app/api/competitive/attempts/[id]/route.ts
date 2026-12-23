import { NextResponse } from 'next/server';
import { buildAttemptAnalysis } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../../lib/supabase/competitive-repo';
import {
  handleAttemptError,
  requireCompetitiveSession,
  sanitizeQuestionsForAttempt,
} from '../../_helpers';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  try {
    const { id } = await params;
    const repo = getCompetitiveRepo();
    const bundle = await repo.getAttemptById(id, auth.session.userId);
    if (!bundle) {
      return NextResponse.json({ error: `Attempt ${id} not found.` }, { status: 404 });
    }

    const questions = sanitizeQuestionsForAttempt(
      bundle.attempt,
      bundle.questions,
      bundle.responses,
    );

    const analysis =
      bundle.attempt.status === 'SUBMITTED'
        ? buildAttemptAnalysis(bundle.attempt, bundle.responses, bundle.questions)
        : null;

    return NextResponse.json({
      success: true,
      data: {
        attempt: bundle.attempt,
        responses: bundle.responses,
        questions,
        analysis,
      },
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}
