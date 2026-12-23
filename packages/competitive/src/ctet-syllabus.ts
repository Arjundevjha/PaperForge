import type {
  CompetitiveExam,
  CompetitiveSubjectDef,
  CtetPaper2Stream,
  CtetPaperCode,
} from './types';

export const CTET_EXAM_CONFIG: CompetitiveExam = {
  id: 'ctet',
  region: 'IN',
  name: 'Central Teacher Eligibility Test (CTET)',
  shortName: 'CTET',
  description:
    'CBSE national-level Teacher Eligibility Test for Primary (Classes I-V, Paper 1) and Elementary (Classes VI-VIII, Paper 2) teaching posts.',
  defaultMarks: 1,
  defaultNegativeMarks: 0,
  durationMinutes: 150,
  totalQuestions: 150,
  papers: {
    PAPER_1: {
      code: 'PAPER_1',
      label: 'Paper 1 (Classes I-V)',
      stage: 'Primary Stage',
      totalQuestions: 150,
      durationMinutes: 150,
    },
    PAPER_2: {
      code: 'PAPER_2',
      label: 'Paper 2 (Classes VI-VIII)',
      stage: 'Elementary Stage',
      totalQuestions: 150,
      durationMinutes: 150,
      streams: ['math_sci_p2', 'social_studies'],
    },
  },
};

export const CTET_SYLLABUS: CompetitiveSubjectDef[] = [
  {
    id: 'cdp',
    name: 'Child Development and Pedagogy',
    shortName: 'CDP',
    paperCodes: ['PAPER_1', 'PAPER_2'],
    questionCount: 30,
    chapters: [
      {
        id: 'cdp_child_dev',
        name: 'Child Development',
        description:
          'Concept of development, Piaget, Kohlberg and Vygotsky perspectives, socialization, intelligence, language and thought, gender as a social construct, and assessment.',
      },
      {
        id: 'cdp_inclusive',
        name: 'Inclusive Education & Special Needs',
        description:
          'Addressing learners from diverse backgrounds, children with learning difficulties and impairments, and talented, creative, and specially-abled learners.',
      },
      {
        id: 'cdp_learning_pedagogy',
        name: 'Learning and Pedagogy',
        description:
          'How children think and learn, basic processes of teaching and learning, problem-solving, cognition and emotions, motivation, and factors contributing to learning.',
      },
    ],
  },
  {
    id: 'lang1_en',
    name: 'Language I (English)',
    shortName: 'Lang I (EN)',
    paperCodes: ['PAPER_1', 'PAPER_2'],
    questionCount: 30,
    chapters: [
      {
        id: 'lang1_comprehension',
        name: 'Language Comprehension',
        description:
          'Reading unseen prose and poetry passages with questions on comprehension, inference, grammar, and verbal ability.',
      },
      {
        id: 'lang1_pedagogy',
        name: 'Pedagogy of Language Development',
        description:
          'Learning and acquisition, principles of language teaching, role of listening and speaking, grammar in context, multilingual classroom challenges, and remedial teaching.',
      },
    ],
  },
  {
    id: 'lang2_en',
    name: 'Language II (English)',
    shortName: 'Lang II (EN)',
    paperCodes: ['PAPER_1', 'PAPER_2'],
    questionCount: 30,
    chapters: [
      {
        id: 'lang2_comprehension',
        name: 'Comprehension (Unseen Prose)',
        description:
          'Two unseen discursive, literary, narrative, or scientific prose passages assessing comprehension, grammar, and verbal ability.',
      },
      {
        id: 'lang2_pedagogy',
        name: 'Pedagogy of Language Development',
        description:
          'Language skills evaluation, teaching-learning materials, multilingual resources, communicative competence, and remedial strategies.',
      },
    ],
  },
  {
    id: 'math_p1',
    name: 'Mathematics (Paper 1)',
    shortName: 'Mathematics',
    paperCodes: ['PAPER_1'],
    questionCount: 30,
    chapters: [
      {
        id: 'math_p1_content',
        name: 'Primary Mathematics Content',
        description:
          'Geometry, shapes and spatial understanding, numbers, addition and subtraction, multiplication, division, measurement, weight, time, volume, data handling, patterns, and money.',
      },
      {
        id: 'math_p1_pedagogy',
        name: 'Pedagogical Issues in Mathematics',
        description:
          'Nature of mathematical thinking, place of mathematics in curriculum, language of mathematics, community mathematics, evaluation, error analysis, and diagnostic teaching.',
      },
    ],
  },
  {
    id: 'evs',
    name: 'Environmental Studies (EVS)',
    shortName: 'EVS',
    paperCodes: ['PAPER_1'],
    questionCount: 30,
    chapters: [
      {
        id: 'evs_content',
        name: 'EVS Core Themes',
        description:
          'Family and Friends (relationships, work and play, animals, plants), Food, Shelter, Water, Travel, and Things We Make and Do.',
      },
      {
        id: 'evs_pedagogy',
        name: 'Pedagogical Issues in EVS',
        description:
          'Integrated EVS approach, environmental education, learning principles, relation to Science and Social Science, activities, experimentation, discussion, and CCE.',
      },
    ],
  },
  {
    id: 'math_sci_p2',
    name: 'Mathematics and Science',
    shortName: 'Math & Science',
    paperCodes: ['PAPER_2'],
    questionCount: 60,
    stream: 'math_sci_p2',
    chapters: [
      {
        id: 'math_p2_content',
        name: 'Elementary Mathematics Content',
        description:
          'Number system, algebra, ratio and proportion, geometry, symmetry, mensuration, and data handling.',
      },
      {
        id: 'math_p2_pedagogy',
        name: 'Pedagogical Issues in Mathematics',
        description:
          'Nature of mathematics, curriculum place, mathematical language, evaluation, and remedial teaching.',
      },
      {
        id: 'sci_p2_content',
        name: 'Elementary Science Content',
        description:
          'Food, materials of daily use, the world of the living, moving things, people and ideas, how things work (electric current, magnets), natural phenomena, and natural resources.',
      },
      {
        id: 'sci_p2_pedagogy',
        name: 'Pedagogical Issues in Science',
        description:
          'Nature and structure of sciences, aims and objectives, observation and experimentation, innovation, text material aids, evaluation, and remedial teaching.',
      },
    ],
  },
  {
    id: 'social_studies',
    name: 'Social Studies / Social Science',
    shortName: 'Social Studies',
    paperCodes: ['PAPER_2'],
    questionCount: 60,
    stream: 'social_studies',
    chapters: [
      {
        id: 'sst_history',
        name: 'History',
        description:
          'Earliest societies, first farmers and herders, early states and empires, sultans and architecture, colonialism, nationalist movement, and India after independence.',
      },
      {
        id: 'sst_geography',
        name: 'Geography',
        description:
          'Planet in the solar system, globe, environment, air, water, human environment, resources, and agriculture.',
      },
      {
        id: 'sst_civics',
        name: 'Social and Political Life',
        description:
          'Diversity, government, local government, democracy, state government, understanding media, gender, the Constitution, parliamentary government, and social justice.',
      },
      {
        id: 'sst_pedagogy',
        name: 'Pedagogical Issues in Social Science',
        description:
          'Concept and nature of social science, classroom processes and discourse, developing critical thinking, enquiry and empirical evidence, primary and secondary sources, and projects.',
      },
    ],
  },
];

export function getCtetSubjectsForPaper(
  paperCode: CtetPaperCode,
  stream?: CtetPaper2Stream,
): CompetitiveSubjectDef[] {
  return CTET_SYLLABUS.filter((subject) => {
    if (!subject.paperCodes.includes(paperCode)) {
      return false;
    }
    if (paperCode === 'PAPER_2' && stream && subject.stream) {
      return subject.stream === stream;
    }
    return true;
  });
}
