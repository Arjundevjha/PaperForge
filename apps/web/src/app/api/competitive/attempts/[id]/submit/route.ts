import { NextResponse } from 'next/server';
import { getCompetitiveRepo } from '../../../../../../lib/supabase/competitive-repo';
import { handleAttemptError, requireCompetitiveSession } from '../../../_helpers';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  try {
    const { id } = await params;
    const repo = getCompetitiveRepo();
    const result = await repo.submitAttempt(id, auth.session.userId);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}
