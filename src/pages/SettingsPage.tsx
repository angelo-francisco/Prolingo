import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, LogOut, RotateCcw, Server, Volume2 } from 'lucide-react';
import {
  useResetDemoMutation,
  useUpdateProfileMutation,
  useUserProfile,
} from '@/src/hooks/queries';
import { useAuthStore } from '@/src/stores/authStore';
import { useUiStore } from '@/src/stores/uiStore';
import { APP_CONFIG } from '@/src/config/env';
import { ROUTES } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/Button';
import { ErrorState, LoadingState } from '@/src/components/ui/States';

const DAILY_GOALS = [30, 50, 100, 150];

export function SettingsPage() {
  const navigate = useNavigate();
  const { data: user, isLoading, isError, refetch } = useUserProfile();
  const updateProfileMutation = useUpdateProfileMutation();
  const resetDemoMutation = useResetDemoMutation();
  const clearSession = useAuthStore((s) => s.clearSession);
  const showToast = useUiStore((s) => s.showToast);

  if (isLoading) return <LoadingState message="A carregar definições..." />;
  if (isError || !user) return <ErrorState onRetry={() => void refetch()} />;

  async function handleSignOut() {
    await clearSession();
    showToast('Sessão terminada.', 'default');
    navigate(ROUTES.login);
  }

  async function handleResetDemo() {
    await resetDemoMutation.mutateAsync();
    showToast('Dados de demonstração repostos.', 'success');
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          to={ROUTES.profile}
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-muted hover:text-ink self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar ao perfil
        </Link>
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">Definições</h1>
          <p className="text-sm text-muted">Preferências da tua conta e experiência de estudo.</p>
        </div>
      </header>

      {/* Daily Goal */}
      <section className="bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">Meta diária de XP</h2>
          <p className="text-xs text-muted">Escolhe o teu objetivo confortável por dia.</p>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {DAILY_GOALS.map((goal) => (
            <button
              key={goal}
              type="button"
              onClick={() => {
                void updateProfileMutation
                  .mutateAsync({ dailyXpGoal: goal })
                  .then(() => showToast(`Meta diária atualizada para ${goal} XP.`, 'success'));
              }}
              className={`rounded-2xl py-2.5 text-xs font-extrabold tabular-nums transition-all ${
                user.dailyXpGoal === goal
                  ? 'bg-primary text-white shadow-soft'
                  : 'bg-surface-subtle text-ink hover:bg-border-hairline/70'
              }`}
            >
              {goal} XP
            </button>
          ))}
        </div>
      </section>

      {/* Toggles */}
      <section className="bg-surface rounded-3xl shadow-soft divide-y divide-border-hairline overflow-hidden">
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-muted" />
            <div>
              <p className="text-sm font-extrabold text-ink">Lembretes diários</p>
              <p className="text-xs text-muted">Aviso discreto para manteres a tua ofensiva.</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={user.notificationsEnabled}
            onClick={() => {
              void updateProfileMutation.mutateAsync({
                notificationsEnabled: !user.notificationsEnabled,
              });
            }}
            className={`w-12 h-7 rounded-full p-0.5 transition-colors flex items-center ${
              user.notificationsEnabled ? 'bg-primary justify-end' : 'bg-surface-subtle justify-start'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Volume2 className="w-5 h-5 text-muted" />
            <div>
              <p className="text-sm font-extrabold text-ink">Efeitos sonoros</p>
              <p className="text-xs text-muted">Feedback subtil ao concluir exercícios.</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={user.soundEnabled}
            onClick={() => {
              void updateProfileMutation.mutateAsync({
                soundEnabled: !user.soundEnabled,
              });
            }}
            className={`w-12 h-7 rounded-full p-0.5 transition-colors flex items-center ${
              user.soundEnabled ? 'bg-primary justify-end' : 'bg-surface-subtle justify-start'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
          </button>
        </div>
      </section>

      {/* Architecture / Backend Adapter Info */}
      <section className="bg-surface rounded-3xl shadow-soft p-5 flex items-start gap-3">
        <Server className="w-5 h-5 text-muted shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <p className="font-extrabold text-ink">Ligação de dados</p>
          <p className="text-muted">
            Modo atual:{' '}
            <strong>
              {APP_CONFIG.dataSource === 'api'
                ? 'API Express + Firebase Firestore'
                : APP_CONFIG.dataSource === 'firebase'
                ? 'Firebase Firestore (Direto)'
                : APP_CONFIG.dataSource === 'http'
                ? 'Django REST API'
                : 'Repositório local (Mock)'}
            </strong>
            . O teu progresso, missões e classificações são validados pelo servidor e guardados no Cloud Firestore.
          </p>
        </div>
      </section>

      {/* Actions */}
      <section className="flex flex-col gap-3">
        <Button
          variant="surface"
          size="lg"
          fullWidth
          disabled={resetDemoMutation.isPending}
          onClick={() => void handleResetDemo()}
        >
          <RotateCcw className="w-4 h-4" />
          Repor progresso (voltar ao Nível 1)
        </Button>

        <Button variant="danger" size="lg" fullWidth onClick={() => void handleSignOut()}>
          <LogOut className="w-4 h-4" />
          Terminar sessão
        </Button>
      </section>
    </div>
  );
}
