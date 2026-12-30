import { useState } from 'react';
import { Fingerprint, Lock, LogOut, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { adminApi, type AdminSessionStatus } from '@/src/services/adminApi';

interface AdminSecurityTabProps {
  session: AdminSessionStatus;
  onSessionUpdated?: (patch: Partial<AdminSessionStatus>) => void;
  onLockConsole: () => void;
  onSignOut: () => Promise<void>;
}

export function AdminSecurityTab({
  session,
  onSessionUpdated,
  onLockConsole,
  onSignOut,
}: AdminSecurityTabProps) {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const expiresLabel = session.elevationExpiresAt
    ? new Date(session.elevationExpiresAt).toLocaleTimeString('pt-PT', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Sessão ativa';

  const activeMethodLabel =
    session.elevationMethod === 'webauthn'
      ? 'Impressão Digital / Biometria (WebAuthn)'
      : session.elevationMethod === 'firebase_mfa'
        ? 'Authenticator Firebase MFA'
        : 'Authenticator TOTP (AES-256-GCM)';

  async function handleRemoveCredential(credentialId: string) {
    setRemovingId(credentialId);
    setErrorMsg(null);
    try {
      const res = await adminApi.deleteWebAuthnCredential(credentialId);
      onSessionUpdated?.({
        webauthnCredentials: res.webauthnCredentials,
        webauthnCount: res.webauthnCredentials.length,
        webauthnEnrolled: res.webauthnCredentials.length > 0,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover dispositivo biométrico.');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <section className="bg-surface border border-border-hairline rounded-2xl p-6 space-y-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-2xl bg-success-soft text-success flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Sessão de Administrador Protegida (Conta Única)
            </h2>
            <p className="text-sm font-medium text-muted leading-relaxed">
              O acesso está restrito exclusivamente à conta Google autorizada e exige sempre
              confirmação por <strong>Authenticator</strong> ou <strong>impressão digital</strong>.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="rounded-xl border border-border-hairline bg-ground p-4 space-y-1">
            <dt className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Conta Google Exclusiva
            </dt>
            <dd className="text-sm font-bold text-ink break-all">{session.email}</dd>
          </div>

          <div className="rounded-xl border border-border-hairline bg-ground p-4 space-y-1">
            <dt className="text-[11px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
              {session.elevationMethod === 'webauthn' ? (
                <Fingerprint className="w-3.5 h-3.5 text-primary" />
              ) : (
                <Smartphone className="w-3.5 h-3.5 text-primary" />
              )}
              <span>Verificação desta Sessão</span>
            </dt>
            <dd className="text-sm font-bold text-ink">{activeMethodLabel}</dd>
          </div>

          <div className="rounded-xl border border-border-hairline bg-ground p-4 space-y-1">
            <dt className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Métodos Configurados
            </dt>
            <dd className="text-xs font-bold text-ink space-y-1">
              <p>Authenticator: {session.totpMode === 'none' ? 'Por ativar' : 'Ativo'}</p>
              <p>
                Impressão Digital:{' '}
                {session.webauthnEnrolled
                  ? `${session.webauthnCount} dispositivo(s)`
                  : 'Por ativar'}
              </p>
            </dd>
          </div>

          <div className="rounded-xl border border-border-hairline bg-ground p-4 space-y-1">
            <dt className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Elevação da Sessão
            </dt>
            <dd className="text-sm font-bold text-ink tabular-nums">Válida até {expiresLabel}</dd>
          </div>
        </dl>

        {errorMsg && (
          <p className="text-xs font-semibold text-error bg-error-soft border border-error/25 rounded-xl px-3.5 py-2.5">
            {errorMsg}
          </p>
        )}

        {session.webauthnCredentials.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-border-hairline">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
              Dispositivos com Impressão Digital
            </h3>
            <ul className="divide-y divide-border-hairline rounded-xl border border-border-hairline bg-ground overflow-hidden">
              {session.webauthnCredentials.map((cred) => (
                <li key={cred.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Fingerprint className="w-4 h-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink truncate">{cred.label}</p>
                      <p className="text-[11px] text-muted tabular-nums">
                        Registado em {new Date(cred.createdAt).toLocaleDateString('pt-PT')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={removingId === cred.id}
                    onClick={() => void handleRemoveCredential(cred.id)}
                    aria-label={`Remover dispositivo ${cred.label}`}
                    className="p-2 rounded-lg border border-border-hairline bg-surface text-muted hover:text-error disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border-hairline">
          <button
            type="button"
            onClick={onLockConsole}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-bold text-ink transition-colors"
          >
            <Lock className="w-4 h-4 text-primary" />
            <span>Bloquear Consola (Pedir 2FA / Digital de novo)</span>
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-error/30 bg-error-soft/60 hover:bg-error-soft text-xs font-bold text-error transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Terminar Sessão Completa</span>
          </button>
        </div>
      </section>
    </div>
  );
}
