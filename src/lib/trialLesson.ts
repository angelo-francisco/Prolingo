import type { LessonAnswerRecord, Question } from '@/src/types/domain';

export interface TrialLessonData {
  id: string;
  title: string;
  subtitle: string;
  questions: Question[];
}

export interface TrialPerformanceSummary {
  correctCount: number;
  totalEvaluated: number;
  accuracyPercent: number;
  durationSeconds: number;
  formattedDuration: string;
  headline: string;
  subheadline: string;
  owlMessage: string;
}

export const TRIAL_LESSON: TrialLessonData = {
  id: 'trial-prolog-intro',
  title: 'Primeira Lição · Factos em Prolog',
  subtitle: 'Aprende a base da lógica declarativa em menos de dois minutos.',
  questions: [
    {
      id: 'trial-q1-concept',
      type: 'concept_lesson',
      prompt: 'O que é um facto em Prolog?',
      description:
        'Em Prolog declaras verdades simples chamadas factos e depois fazes perguntas ao programa. Átomos começam por minúscula e todas as cláusulas terminam com ponto (.).',
      highlightToken: 'facto',
      fileName: 'PRIMEIRO.PL',
      languageLabel: 'Prolog',
      codeSnippet: 'gosta(ana, prolog).\ngosta(leo, xadrez).\n\n?- gosta(ana, prolog).\ntrue.',
      steps: [
        {
          title: '1. Predicado em minúscula',
          body: 'O nome da relação vem primeiro, por exemplo gosta.',
        },
        {
          title: '2. Átomos entre parênteses',
          body: 'Dentro de parênteses colocas os elementos ligados por vírgula, como (ana, prolog).',
        },
        {
          title: '3. Fecha com ponto final',
          body: 'O ponto (.) indica ao Prolog que a declaração terminou.',
        },
      ],
      conceptTag: 'Factos Prolog',
      explanation: 'Factos simples formam a base de conhecimento que o Prolog consulta.',
    },
    {
      id: 'trial-q2-mc',
      type: 'multiple_choice',
      prompt: 'Qual destes é um facto válido em Prolog?',
      highlightToken: 'facto',
      options: [
        { id: 'a', label: 'gosta(ana, prolog).' },
        { id: 'b', label: 'gosta(ana, prolog)' },
        { id: 'c', label: 'Gosta(ana, prolog).' },
        { id: 'd', label: 'gosta(ana; prolog):' },
      ],
      correctOptionId: 'a',
      hint: 'Predicado em minúscula, argumentos entre parênteses separados por vírgula e ponto final no fim.',
      conceptTag: 'Sintaxe de factos',
      explanation: 'gosta(ana, prolog). começa em minúscula e fecha com ponto final (.).',
    },
    {
      id: 'trial-q3-tf',
      type: 'true_false',
      prompt: 'Avalia a regra sobre maiúsculas e minúsculas:',
      statement:
        'Em Prolog, um nome iniciado por letra maiúscula (como X) representa uma variável, e não um átomo fixo.',
      correctValue: true,
      hint: 'Pensa na diferença entre ana (átomo) e X (variável que o Prolog procura preencher).',
      conceptTag: 'Átomos e variáveis',
      explanation:
        'Verdadeiro! Letras minúsculas identificam átomos ou predicados; maiúsculas identificam variáveis.',
    },
    {
      id: 'trial-q4-fill',
      type: 'fill_blank',
      prompt: 'Completa o facto para indicar que a sofia estuda logica.',
      codeTemplate: '___(sofia, logica).',
      acceptedAnswers: ['estuda'],
      chips: ['estuda', 'Estuda', 'sofia', ':-', '?'],
      hint: 'Escolhe o predicado em letras minúsculas.',
      conceptTag: 'Predicados',
      explanation: 'estuda(sofia, logica). declara que a Sofia estuda lógica usando letras minúsculas.',
    },
    {
      id: 'trial-q5-predict',
      type: 'predict_output',
      prompt: 'Qual será a resposta do Prolog para a consulta na linha 4?',
      fileName: 'CONSULTA.PL',
      codeSnippet: 'aprende(rui, prolog).\naprende(ines, logica).\n\n?- aprende(rui, prolog).',
      highlightedLine: 4,
      options: [
        { id: 'a', label: 'false' },
        { id: 'b', label: 'true' },
        { id: 'c', label: 'erro' },
      ],
      correctOptionId: 'b',
      hint: 'Verifica se o facto da linha 1 corresponde exatamente à pergunta da linha 4.',
      conceptTag: 'Consultas',
      explanation: 'Como aprende(rui, prolog). existe exatamente na base, o Prolog responde true.',
    },
  ],
};

export function formatTrialDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeTrialSummary(
  questions: readonly Question[],
  records: readonly LessonAnswerRecord[],
  durationSeconds: number
): TrialPerformanceSummary {
  const gradedIds = new Set(
    questions.filter((q) => q.type !== 'concept_lesson').map((q) => q.id)
  );
  const totalEvaluated = gradedIds.size;
  const recordMap = new Map(records.map((r) => [r.questionId, r]));

  let correctCount = 0;
  for (const qId of gradedIds) {
    if (recordMap.get(qId)?.isCorrect) {
      correctCount += 1;
    }
  }

  const accuracyPercent =
    totalEvaluated > 0 ? Math.round((correctCount / totalEvaluated) * 100) : 100;
  const safeDuration = Math.max(1, Math.round(durationSeconds));

  let headline = 'Ótimo primeiro voo!';
  let subheadline = 'Já consegues ler e validar factos reais em Prolog.';
  let owlMessage = 'A voar para a tua próxima lição!';

  if (accuracyPercent === 100) {
    headline = 'Arranque perfeito!';
    subheadline = 'Acertaste tudo à primeira nos fundamentos de Prolog.';
    owlMessage = 'Imparável! Que grande primeiro voo!';
  } else if (accuracyPercent < 60) {
    headline = 'Bom começo em Prolog!';
    subheadline = 'Cada consulta aproxima-te do domínio lógico.';
    owlMessage = 'Com prática vais voar ainda mais alto!';
  }

  return {
    correctCount,
    totalEvaluated,
    accuracyPercent,
    durationSeconds: safeDuration,
    formattedDuration: formatTrialDuration(safeDuration),
    headline,
    subheadline,
    owlMessage,
  };
}
