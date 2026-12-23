import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AttemptError,
  buildAttemptAnalysis,
  buildCandidateProgress,
  buildCtetStarterSeed,
  LocalCompetitiveStore,
  scoreAttempt,
  selectQuestionsForAttempt,
} from '../src/index.ts';

test('Paper 2 CBT_FULL filters strictly by selected stream (math_sci_p2 vs social_studies)', () => {
  const { questions } = buildCtetStarterSeed();

  const mathSciQuestions = selectQuestionsForAttempt(questions, {
    examId: 'ctet',
    mode: 'CBT_FULL',
    paperCode: 'PAPER_2',
    paperId: 'ctet-sample-p2',
    stream: 'math_sci_p2',
  });
  assert.ok(mathSciQuestions.length > 0);
  assert.equal(
    mathSciQuestions.some((q) => q.subjectId === 'social_studies'),
    false,
    'math_sci_p2 stream must exclude all social_studies questions',
  );
  assert.equal(
    mathSciQuestions.some((q) => q.subjectId === 'math_sci_p2'),
    true,
    'math_sci_p2 stream must include math_sci_p2 questions',
  );

  const socialQuestions = selectQuestionsForAttempt(questions, {
    examId: 'ctet',
    mode: 'CBT_FULL',
    paperCode: 'PAPER_2',
    paperId: 'ctet-sample-p2',
    stream: 'social_studies',
  });
  assert.ok(socialQuestions.length > 0);
  assert.equal(
    socialQuestions.some((q) => q.subjectId === 'math_sci_p2'),
    false,
    'social_studies stream must exclude all math_sci_p2 questions',
  );
  assert.equal(
    socialQuestions.some((q) => q.subjectId === 'social_studies'),
    true,
    'social_studies stream must include social_studies questions',
  );
});

test('Submitting an attempt computes exact +1 / 0 score and blocks double-submit or post-submit edits', async () => {
  const store = new LocalCompetitiveStore({ filePath: null });
  const userId = 'candidate-1';

  const created = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'CBT_SECTIONAL',
    paperCode: 'PAPER_1',
    subjectIds: ['cdp'],
  });

  assert.equal(created.questions.length, 5);
  assert.equal(created.attempt.status, 'IN_PROGRESS');

  const [q0, q1, q2, q3] = created.questions;
  const wrongOption = q2.correctOption === 'A' ? 'B' : 'A';

  // 2 correct, 1 incorrect, 2 unattempted
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: q0.id,
    selectedOption: q0.correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 20_000,
    visitCount: 1,
  });
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: q1.id,
    selectedOption: q1.correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 35_000,
    visitCount: 1,
  });
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: q2.id,
    selectedOption: wrongOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 75_000,
    visitCount: 2,
  });
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: q3.id,
    selectedOption: null,
    paletteState: 'NOT_ANSWERED',
    timeSpentMs: 10_000,
    visitCount: 1,
  });

  const submitted = await store.submitAttempt(created.attempt.id, userId);
  assert.equal(submitted.attempt.status, 'SUBMITTED');
  assert.equal(submitted.attempt.score, 2);
  assert.equal(submitted.attempt.maxScore, 5);
  assert.equal(submitted.attempt.correctCount, 2);
  assert.equal(submitted.attempt.incorrectCount, 1);
  assert.equal(submitted.attempt.unattemptedCount, 2);
  assert.equal(submitted.attempt.totalTimeMs, 140_000);

  // Second submit must reject with ATTEMPT_ALREADY_SUBMITTED without mutating state
  await assert.rejects(
    () => store.submitAttempt(created.attempt.id, userId),
    (err) => err instanceof AttemptError && err.code === 'ATTEMPT_ALREADY_SUBMITTED',
  );

  // Patching a response after SUBMITTED must reject with ATTEMPT_ALREADY_SUBMITTED without mutating state
  await assert.rejects(
    () =>
      store.updateAttemptResponse(created.attempt.id, userId, {
        questionId: q2.id,
        selectedOption: q2.correctOption,
        paletteState: 'ANSWERED',
      }),
    (err) => err instanceof AttemptError && err.code === 'ATTEMPT_ALREADY_SUBMITTED',
  );

  // Direct scoreAttempt call on an already-submitted attempt also throws
  const qMap = new Map(created.questions.map((q) => [q.id, q]));
  assert.throws(
    () => scoreAttempt(submitted.attempt, submitted.responses, qMap),
    (err) => err instanceof AttemptError && err.code === 'ATTEMPT_ALREADY_SUBMITTED',
  );

  // Verify state was not mutated
  const fetched = await store.getAttemptById(created.attempt.id, userId);
  assert.equal(fetched?.attempt.score, 2);
  const q2Resp = fetched?.responses.find((r) => r.questionId === q2.id);
  assert.equal(q2Resp?.selectedOption, wrongOption);
});

test('buildAttemptAnalysis computes section accuracy, flags slow questions (> 60s), and tracks analyzedCount', async () => {
  const store = new LocalCompetitiveStore({ filePath: null });
  const userId = 'candidate-2';

  const created = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'CBT_SECTIONAL',
    paperCode: 'PAPER_1',
    subjectIds: ['cdp', 'evs'],
  });

  const cdpQs = created.questions.filter((q) => q.subjectId === 'cdp');
  const evsQs = created.questions.filter((q) => q.subjectId === 'evs');
  assert.equal(cdpQs.length, 5);
  assert.equal(evsQs.length, 5);

  // CDP: 4 correct, 1 incorrect (slow: 65s)
  for (let i = 0; i < 4; i += 1) {
    await store.updateAttemptResponse(created.attempt.id, userId, {
      questionId: cdpQs[i].id,
      selectedOption: cdpQs[i].correctOption,
      paletteState: 'ANSWERED',
      timeSpentMs: 25_000,
    });
  }
  const cdpWrongOpt = cdpQs[4].correctOption === 'A' ? 'B' : 'A';
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: cdpQs[4].id,
    selectedOption: cdpWrongOpt,
    paletteState: 'ANSWERED',
    timeSpentMs: 65_000,
  });

  // EVS: 2 correct (one exactly 60_000ms -> NOT slow), 3 unattempted
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: evsQs[0].id,
    selectedOption: evsQs[0].correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 60_000,
  });
  await store.updateAttemptResponse(created.attempt.id, userId, {
    questionId: evsQs[1].id,
    selectedOption: evsQs[1].correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 90_000,
  });

  const submitted = await store.submitAttempt(created.attempt.id, userId);
  assert.equal(submitted.analysis.analyzedCount, 0);
  assert.equal(submitted.analysis.overall.slowQuestionCount, 2);

  const slowCdp = submitted.analysis.items.find((item) => item.questionId === cdpQs[4].id);
  const boundaryEvs = submitted.analysis.items.find((item) => item.questionId === evsQs[0].id);
  const slowEvs = submitted.analysis.items.find((item) => item.questionId === evsQs[1].id);
  assert.equal(slowCdp?.isSlow, true);
  assert.equal(boundaryEvs?.isSlow, false);
  assert.equal(slowEvs?.isSlow, true);

  const cdpSection = submitted.analysis.sections.find((s) => s.subjectId === 'cdp');
  const evsSection = submitted.analysis.sections.find((s) => s.subjectId === 'evs');
  assert.equal(cdpSection?.correct, 4);
  assert.equal(cdpSection?.incorrect, 1);
  assert.equal(cdpSection?.accuracyPct, 80);
  assert.equal(evsSection?.correct, 2);
  assert.equal(evsSection?.unattempted, 3);
  assert.equal(evsSection?.accuracyPct, 100);

  // Tag mistakes and verify analyzedCount & mistakeTagCounts update
  await store.tagAttemptResponseMistake(created.attempt.id, userId, {
    questionId: cdpQs[4].id,
    mistakeTag: 'TIME_PRESSURE',
    userNote: 'Rushed on the final option.',
  });
  await store.tagAttemptResponseMistake(created.attempt.id, userId, {
    questionId: evsQs[2].id,
    mistakeTag: 'CONCEPT_GAP',
    userNote: 'Need to revise NCERT EVS chapter.',
  });

  const reloaded = await store.getAttemptById(created.attempt.id, userId);
  const updatedAnalysis = buildAttemptAnalysis(
    reloaded.attempt,
    reloaded.responses,
    reloaded.questions,
  );
  assert.equal(updatedAnalysis.analyzedCount, 2);
  assert.equal(updatedAnalysis.mistakeTagCounts.TIME_PRESSURE, 1);
  assert.equal(updatedAnalysis.mistakeTagCounts.CONCEPT_GAP, 1);
  assert.equal(updatedAnalysis.mistakeTagCounts.SILLY_MISTAKE, 0);
});

test('buildCandidateProgress handles 0 attempts safely, filters scoreTrend to CBT by default, and exposes mistakeQuestionIds', async () => {
  const { questions } = buildCtetStarterSeed();

  // 0 attempts -> safe zeros, no NaN
  const emptyProgress = buildCandidateProgress([], new Map(), questions);
  assert.equal(emptyProgress.totalAttempts, 0);
  assert.equal(emptyProgress.overallAccuracyPct, 0);
  assert.equal(emptyProgress.averageScorePct, 0);
  assert.equal(Number.isNaN(emptyProgress.overallAccuracyPct), false);
  assert.equal(Number.isNaN(emptyProgress.averageScorePct), false);
  assert.deepEqual(emptyProgress.scoreTrend, []);
  assert.deepEqual(emptyProgress.subjectMastery, []);
  assert.deepEqual(emptyProgress.mistakeQuestionIds, []);

  // Create one CBT_SECTIONAL attempt and one TOPICAL_PRACTICE attempt
  const store = new LocalCompetitiveStore({ filePath: null });
  const userId = 'candidate-3';

  const cbt = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'CBT_SECTIONAL',
    paperCode: 'PAPER_1',
    subjectIds: ['cdp'],
  });
  const wrongOpt = cbt.questions[0].correctOption === 'A' ? 'B' : 'A';
  await store.updateAttemptResponse(cbt.attempt.id, userId, {
    questionId: cbt.questions[0].id,
    selectedOption: wrongOpt,
    paletteState: 'ANSWERED',
    timeSpentMs: 45_000,
  });
  await store.updateAttemptResponse(cbt.attempt.id, userId, {
    questionId: cbt.questions[1].id,
    selectedOption: cbt.questions[1].correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 30_000,
  });
  await store.submitAttempt(cbt.attempt.id, userId);

  const topical = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'TOPICAL_PRACTICE',
    paperCode: 'PAPER_1',
    subjectIds: ['evs'],
  });
  await store.updateAttemptResponse(topical.attempt.id, userId, {
    questionId: topical.questions[0].id,
    selectedOption: topical.questions[0].correctOption,
    paletteState: 'ANSWERED',
    timeSpentMs: 20_000,
  });
  await store.submitAttempt(topical.attempt.id, userId);

  const defaultProgress = await store.getCandidateProgress(userId);
  assert.equal(defaultProgress.totalAttempts, 2);
  assert.equal(defaultProgress.cbtAttempts, 1);
  assert.equal(defaultProgress.topicalAttempts, 1);
  assert.equal(defaultProgress.scoreTrend.length, 1);
  assert.equal(defaultProgress.scoreTrend[0].mode, 'CBT_SECTIONAL');
  assert.deepEqual(defaultProgress.mistakeQuestionIds, [cbt.questions[0].id]);

  const inclusiveProgress = await store.getCandidateProgress(userId, {
    includeTopicalInTrend: true,
  });
  assert.equal(inclusiveProgress.scoreTrend.length, 2);
});

test('MISTAKE_RETRY with empty mistake pool throws explicit NO_MISTAKES_AVAILABLE error', async () => {
  const store = new LocalCompetitiveStore({ filePath: null });
  const userId = 'fresh-candidate';

  await assert.rejects(
    () =>
      store.createAttempt({
        userId,
        examId: 'ctet',
        mode: 'MISTAKE_RETRY',
        paperCode: 'PAPER_1',
      }),
    (err) => err instanceof AttemptError && err.code === 'NO_MISTAKES_AVAILABLE',
  );

  // Also test direct selectQuestionsForAttempt with empty mistakeQuestionIds
  const { questions } = buildCtetStarterSeed();
  assert.throws(
    () =>
      selectQuestionsForAttempt(questions, {
        examId: 'ctet',
        mode: 'MISTAKE_RETRY',
        paperCode: 'PAPER_1',
        mistakeQuestionIds: [],
      }),
    (err) => err instanceof AttemptError && err.code === 'NO_MISTAKES_AVAILABLE',
  );
});

test('MISTAKE_RETRY launches with prior mistakes and getOverviewStats reflects seeded bank & attempts', async () => {
  const store = new LocalCompetitiveStore({ filePath: null });
  const userId = 'retry-candidate';

  const initialStats = await store.getOverviewStats('ctet');
  assert.equal(initialStats.totalPapers, 2);
  assert.ok(initialStats.totalQuestions >= 35);
  assert.equal(initialStats.totalAttempts, 0);

  const attempt = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'CBT_SECTIONAL',
    paperCode: 'PAPER_1',
    subjectIds: ['cdp'],
  });
  const wrongOpt = attempt.questions[0].correctOption === 'A' ? 'B' : 'A';
  await store.updateAttemptResponse(attempt.attempt.id, userId, {
    questionId: attempt.questions[0].id,
    selectedOption: wrongOpt,
    paletteState: 'ANSWERED',
    timeSpentMs: 15_000,
  });
  await store.submitAttempt(attempt.attempt.id, userId);

  const retry = await store.createAttempt({
    userId,
    examId: 'ctet',
    mode: 'MISTAKE_RETRY',
    paperCode: 'PAPER_1',
  });
  assert.deepEqual(
    retry.questions.map((q) => q.id),
    [attempt.questions[0].id],
  );

  const afterStats = await store.getOverviewStats('ctet');
  assert.equal(afterStats.totalAttempts, 2);
  assert.equal(afterStats.submittedAttempts, 1);
});
