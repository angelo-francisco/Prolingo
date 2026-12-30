import type { SoundEffectKind } from '../soundEffects';
import type { OwlState } from './owlState';

export interface OwlMoodItem {
  id: string;
  state: OwlState;
  label: string;
  message: string;
  sound: SoundEffectKind;
}

export interface LoginOwlMood {
  state: OwlState;
  message: string;
}

export interface PrologQueryDemo {
  id: string;
  query: string;
  result: string;
  isTrue: boolean;
  owlState: OwlState;
  owlMessage: string;
  sound: SoundEffectKind;
}

export interface PrologShowcaseItem {
  id: string;
  title: string;
  caption: string;
  code: readonly string[];
  initialOwlState: OwlState;
  initialOwlMessage: string;
  queries: readonly PrologQueryDemo[];
}

export const LOGIN_OWL_MOODS: readonly LoginOwlMood[] = [
  { state: 'celebrate', message: 'Novo aluno! Bem-vindo!' },
  { state: 'wave', message: 'Olá! Pronto para começar?' },
  { state: 'investigate', message: 'Qual será o teu primeiro facto?' },
  { state: 'happy', message: 'Vais adorar aprender Prolog!' },
  { state: 'walk', message: 'O mapa já está à tua espera!' },
] as const;

export function getNextMoodIndex(currentIndex: number, total: number): number {
  if (total <= 0) return 0;
  return ((currentIndex % total) + total + 1) % total;
}

export const PLAYGROUND_MOODS: readonly OwlMoodItem[] = [
  {
    id: 'wave',
    state: 'wave',
    label: 'Acenar',
    message: 'Olá! Queres brincar com lógica?',
    sound: 'owl_chirp',
  },
  {
    id: 'investigate',
    state: 'investigate',
    label: 'Dúvida',
    message: 'Hmm... será que isto unifica?',
    sound: 'owl_curious',
  },
  {
    id: 'surprised',
    state: 'surprised',
    label: 'Surpresa',
    message: 'Uau! Que solução inesperada!',
    sound: 'owl_pop',
  },
  {
    id: 'celebrate',
    state: 'celebrate',
    label: 'Festa',
    message: 'Yes! Todas as regras passaram!',
    sound: 'lesson_complete',
  },
  {
    id: 'comfort',
    state: 'comfort',
    label: 'Calma',
    message: 'Sem stress, fazemos backtracking.',
    sound: 'owl_soft',
  },
  {
    id: 'walk',
    state: 'walk',
    label: 'Andar',
    message: 'A caminho da próxima pista...',
    sound: 'pair_match',
  },
  {
    id: 'run',
    state: 'run',
    label: 'Correr',
    message: 'A correr direto ao objetivo!',
    sound: 'owl_run',
  },
  {
    id: 'fly',
    state: 'fly',
    label: 'Voar',
    message: 'Rumo a novos horizontes lógicos!',
    sound: 'owl_fly',
  },
  {
    id: 'sleep',
    state: 'sleep',
    label: 'Soneca',
    message: 'Zzz... à espera da próxima query.',
    sound: 'owl_sleep',
  },
] as const;

export const PROLOG_SHOWCASE_ITEMS: readonly PrologShowcaseItem[] = [
  {
    id: 'facts',
    title: 'Factos e consultas',
    caption: 'Escreves o que é verdade. O Prolog responde às tuas perguntas.',
    code: [
      'gosta(ana, prolog).',
      'gosta(joao, logica).',
      'gosta(inspector, pistas).',
    ],
    initialOwlState: 'investigate',
    initialOwlMessage: 'Toca numa consulta para eu verificar!',
    queries: [
      {
        id: 'fact-true',
        query: '?- gosta(ana, prolog).',
        result: 'true.',
        isTrue: true,
        owlState: 'celebrate',
        owlMessage: 'Sim! Esse facto existe.',
        sound: 'correct',
      },
      {
        id: 'fact-false',
        query: '?- gosta(ana, cafe).',
        result: 'false.',
        isTrue: false,
        owlState: 'investigate',
        owlMessage: 'Hmm... não há café na base.',
        sound: 'owl_curious',
      },
    ],
  },
  {
    id: 'rules',
    title: 'Regras que esclarecem',
    caption: 'Liga factos simples com variáveis e deixa o Prolog deduzir a resposta.',
    code: [
      'pai(carlos, ana).',
      'pai(ana, sofia).',
      '',
      'avo(X, Z) :- pai(X, Y), pai(Y, Z).',
    ],
    initialOwlState: 'investigate',
    initialOwlMessage: 'Quem será Y para ligar os dois?',
    queries: [
      {
        id: 'rule-solve',
        query: '?- avo(carlos, X).',
        result: 'X = sofia.',
        isTrue: true,
        owlState: 'happy',
        owlMessage: 'Aha! Y = ana liga os dois.',
        sound: 'correct',
      },
      {
        id: 'rule-reverse',
        query: '?- avo(ana, carlos).',
        result: 'false.',
        isTrue: false,
        owlState: 'comfort',
        owlMessage: 'A ordem importa em Prolog.',
        sound: 'wrong',
      },
    ],
  },
] as const;
