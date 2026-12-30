import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, Eye, EyeOff, LogOut, Volume2 } from 'lucide-react';
import {
  useUpdateProfileMutation,
  useUserProfile,
} from '@/src/hooks/queries';
import { useAuthStore } from '@/src/stores/authStore';
import { useUiStore } from '@/src/stores/uiStore';
import { ROUTES } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/Button';
import { ErrorState, LoadingState } from '@/src/components/ui/States';

export function SettingsPage() {
  const navigate = useNavigate();
  const { data: user, isLoading, isError, refetch } = useUserProfile();
  const updateProfileMutation = useUpdateProfileMutation();
  const clearSession = useAuthStore((s) => s.clearSession);
  const showToast = useUiStore((s) => s.showToast);

  if (isLoading) return <LoadingState message="A carregar definições..." />;
  if (isError || !user) return <ErrorState onRetry={() => void refetch()} />;

  async function handleSignOut() {
    await clearSession();
    showToast('Sessão terminada.', 'default');
    navigate(ROUTES.login);
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">Definições</h1>
          <p className="text-sm text-muted">Preferências da tua conta e experiência de estudo.</p>
        </div>
      </header>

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

        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {user.showPhotoInRanking ? (
              <Eye className="w-5 h-5 text-muted shrink-0" />
            ) : (
              <EyeOff className="w-5 h-5 text-muted shrink-0" />
            )}
            <div>
              <p className="text-sm font-extrabold text-ink">Mostrar foto de perfil no ranking</p>
              <p className="text-xs text-muted">
                Desligado por padrão para maior privacidade. Quando desligado, aparece o teu avatar.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(user.showPhotoInRanking)}
            aria-label="Mostrar foto de perfil no ranking"
            disabled={updateProfileMutation.isPending}
            onClick={() => {
              const nextValue = !user.showPhotoInRanking;
              void updateProfileMutation
                .mutateAsync({ showPhotoInRanking: nextValue })
                .then(() => {
                  showToast(
                    nextValue
                      ? 'A tua foto de perfil será mostrada no ranking.'
                      : 'A tua foto de perfil está oculta no ranking.',
                    'default'
                  );
                })
                .catch(() => {
                  showToast('Não foi possível guardar esta preferência.', 'error');
                });
            }}
            className={`w-12 h-7 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer disabled:opacity-60 ${
              user.showPhotoInRanking ? 'bg-primary justify-end' : 'bg-surface-subtle justify-start'
            }`}
          >
            <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
          </button>
        </div>
      </section>

      {/* Actions */}
      <section className="flex flex-col gap-3">
        <Button variant="danger" size="lg" fullWidth onClick={() => void handleSignOut()}>
          <LogOut className="w-4 h-4" />
          Terminar sessão
        </Button>
      </section>
    </div>
  );
}
