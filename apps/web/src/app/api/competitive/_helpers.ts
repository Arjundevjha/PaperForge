import { NextResponse } from 'next/server';
import {
  AttemptError,
  type CompetitiveAttempt,
  type CompetitiveAttemptResponse,
  type CompetitiveQuestion,
} from '@paperforge/competitive';
import {
  canAccessRoute,
  getAuthenticatedSession,
  type AuthenticatedSession,
} from '../../../lib/auth/server-role';

export type CompetitiveAuthResult =
  | { session: AuthenticatedSession; error?: undefined }
  | { session?: undefined; error: NextResponse };

export async function requireCompetitiveSession(
  request: Request,
): Promise<CompetitiveAuthResult> {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    return {
      error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }

  const access = canAccessRoute(session.role, '/api/competitive');
  if (!access.allowed) {
    return {
      error: NextResponse.json(
        { error: 'Your account role cannot access competitive exam routes.' },
        { status: 403 },
      ),
    };
  }

  return { session };
}

export function handleAttemptError(err: unknown): NextResponse {
  if (err instanceof AttemptError) {
    switch (err.code) {
      case 'INVALID_PAYLOAD':
      case 'NO_MISTAKES_AVAILABLE':
      case 'NO_QUESTIONS_MATCHED':
        return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
      case 'FORBIDDEN':
        return NextResponse.json({ error: err.message, code: err.code }, { status: 403 });
      case 'NOT_FOUND':
        return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
      case 'ATTEMPT_ALREADY_SUBMITTED':
        return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  return NextResponse.json({ error: message }, { status: 500 });
}

export type SanitizedCompetitiveQuestion = Omit<
  CompetitiveQuestion,
  'correctOption' | 'content'
> & {
  correctOption?: CompetitiveQuestion['correctOption'];
  content: {
    en: Omit<CompetitiveQuestion['content']['en'], 'explanation'> & {
      explanation?: string;
    };
    hi?: Omit<NonNullable<CompetitiveQuestion['content']['hi']>, 'explanation'> & {
      explanation?: string;
    };
  };
};

export function stripAnswerFromQuestion(
  q: CompetitiveQuestion,
): SanitizedCompetitiveQuestion {
  const { correctOption: _omitted, content, ...rest } = q;
  const { explanation: _enExp, ...enRest } = content.en;
  const sanitizedContent: SanitizedCompetitiveQuestion['content'] = { en: enRest };
  if (content.hi) {
    const { explanation: _hiExp, ...hiRest } = content.hi;
    sanitizedContent.hi = hiRest;
  }
  return {
    ...rest,
    content: sanitizedContent,
  };
}

/**
 * Prevents answer leakage during active CBT attempts.
 * - SUBMITTED: full questions including `correctOption` & `explanation`.
 * - IN_PROGRESS CBT_FULL / CBT_SECTIONAL: strips `correctOption` & `explanation` from all questions.
 * - IN_PROGRESS TOPICAL_PRACTICE / MISTAKE_RETRY: reveals answer only on already-answered questions.
 */
export function sanitizeQuestionsForAttempt(
  attempt: CompetitiveAttempt,
  questions: CompetitiveQuestion[],
  responses: CompetitiveAttemptResponse[],
): Array<CompetitiveQuestion | SanitizedCompetitiveQuestion> {
  if (attempt.status === 'SUBMITTED') {
    return questions;
  }

  const isStrictCbt = attempt.mode === 'CBT_FULL' || attempt.mode === 'CBT_SECTIONAL';
  if (isStrictCbt) {
    return questions.map(stripAnswerFromQuestion);
  }

  const answeredQuestionIds = new Set(
    responses.filter((r) => r.selectedOption !== null).map((r) => r.questionId),
  );

  return questions.map((q) =>
    answeredQuestionIds.has(q.id) ? q : stripAnswerFromQuestion(q),
  );
}
