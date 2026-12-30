import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ArrowRight } from 'lucide-react';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { Button } from '@/src/components/ui/Button';
import { ProgressBar } from '@/src/components/ui/ProgressBar';
import { ROUTES } from '@/src/types/navigation';
import { useCompleteOnboardingMutation } from '@/src/hooks/queries';
import { onboardingSchema } from '@/src/validation/schemas';
import { useAuthStore } from '@/src/stores/authStore';
import { useUiStore } from '@/src/stores/uiStore';

const DEFAULT_DAILY_XP_GOAL = 50;

const EXPERIENCE_LEVELS = [
  { value: 'beginner' as const, label: 'Estou a começar', detail: 'Nunca escrevi Prolog antes' },
  { value: 'intermediate' as const, label: 'Já conheço as bases', detail: 'Sei o que são factos e consultas' },
  { value: 'advanced' as const, label: 'Quero dominar tudo', detail: 'Listas, recursão e corte (!)' },
];

const FOCUS_TRACKS = [
  { value: 'fundamentals' as const, label: 'Fundamentos', detail: 'Factos, regras e unificação' },
  { value: 'logic_puzzles' as const, label: 'Puzzles de lógica', detail: 'Desafios e backtracking' },
  { value: 'academic' as const, label: 'Estudo universitário', detail: 'Rigor e preparação de exames' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const showToast = useUiStore((s) => s.showToast);
  const completeMutation = useCompleteOnboardingMutation();

  const [step, setStep] = useState(1);
  const [experienceLevel, setExperienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [focusTrack, setFocusTrack] = useState<'fundamentals' | 'logic_puzzles' | 'academic'>('fundamentals');

  async function handleFinish() {
    const parsed = onboardingSchema.safeParse({
      dailyXpGoal: DEFAULT_DAILY_XP_GOAL,
      experienceLevel,
      focusTrack,
    });
    if (!parsed.success) return;

    await completeMutation.mutateAsync(parsed.data);
    showToast('Tudo pronto! Boa aventura em Prolog.', 'success', true);
    navigate(ROUTES.map, { replace: true });
  }

  async function handleSkip() {
    try {
      await completeMutation.mutateAsync({
        dailyXpGoal: DEFAULT_DAILY_XP_GOAL,
        experienceLevel,
        focusTrack,
      });
    } catch {
      useAuthStore.getState().setOnboardingCompletedHint(true);
    }
    navigate(ROUTES.map, { replace: true });
  }

  return (
    <div className="env-auth min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <OwlMascot size="sm" />
              <span className="font-display text-lg font-semibold text-ink">
                Passo {step} de 2
              </span>
            </div>
            <button
              type="button"
              disabled={completeMutation.isPending}
              onClick={() => void handleSkip()}
              className="text-xs font-bold text-muted hover:text-ink disabled:opacity-50"
            >
              Saltar
            </button>
          </div>
          <ProgressBar value={step} max={2} ariaLabel="Progresso da configuração inicial" />
        </div>

        <div className="bg-surface rounded-3xl shadow-soft p-7 flex flex-col gap-6">
          {step === 1 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold text-ink">
                  Qual é a tua experiência com Prolog?
                </h1>
                <p className="text-sm text-muted">
                  Ajustamos os exemplos iniciais ao teu ritmo.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                {EXPERIENCE_LEVELS.map((item) => {
                  const selected = experienceLevel === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setExperienceLevel(item.value)}
                      className={`w-full rounded-2xl p-4 flex items-center justify-between text-left transition-all ${
                        selected
                          ? 'bg-primary-soft text-primary-soft-ink ring-2 ring-primary'
                          : 'bg-surface-subtle text-ink hover:bg-border-hairline/60'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-sm">{item.label}</p>
                        <p className="text-xs text-muted">{item.detail}</p>
                      </div>
                      {selected && <Check className="w-5 h-5 text-primary shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold text-ink">
                  O que queres priorizar primeiro?
                </h1>
                <p className="text-sm text-muted">
                  Podes explorar todos os módulos no teu ritmo.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                {FOCUS_TRACKS.map((item) => {
                  const selected = focusTrack === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFocusTrack(item.value)}
                      className={`w-full rounded-2xl p-4 flex items-center justify-between text-left transition-all ${
                        selected
                          ? 'bg-primary-soft text-primary-soft-ink ring-2 ring-primary'
                          : 'bg-surface-subtle text-ink hover:bg-border-hairline/60'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-sm">{item.label}</p>
                        <p className="text-xs text-muted">{item.detail}</p>
                      </div>
                      {selected && <Check className="w-5 h-5 text-primary shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            {step > 1 ? (
              <Button variant="ghost" size="md" onClick={() => setStep((s) => s - 1)}>
                Voltar
              </Button>
            ) : (
              <span />
            )}
            {step < 2 ? (
              <Button variant="primary" size="md" onClick={() => setStep((s) => s + 1)}>
                Continuar
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                disabled={completeMutation.isPending}
                onClick={() => void handleFinish()}
              >
                {completeMutation.isPending ? 'A guardar...' : 'Começar a aprender'}
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
