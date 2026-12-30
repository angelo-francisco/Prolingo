import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TotpMultiFactorGenerator,
  getMultiFactorResolver,
  multiFactor,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type MultiFactorError,
  type MultiFactorResolver,
  type TotpSecret,
  type User as FirebaseUser,
} from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { auth, googleProvider, hasFirebaseConfig } from '@/src/services/firebaseAuth';
import {
  adminApi,
  clearStoredElevationToken,
  type AdminSessionStatus,
} from '@/src/services/adminApi';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { ROUTES } from '@/src/types/navigation';

const ADMIN_EMAIL = 'ics20080729@gmail.com';

interface AdminAuthGateProps {
  onVerified: (status: AdminSessionStatus) => void;
}

type SecondFactorChoice = 'authenticator' | 'fingerprint';

function base64UrlToBytes(input: string): ArrayBuffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = window.atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function bytesToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function mapFirebaseAuthMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'A janela de início de sessão foi fechada antes de concluir.';
    case 'auth/too-many-requests':
      return 'Demasiadas tentativas seguidas. Aguarda alguns momentos e tenta de novo.';
    case 'auth/operation-not-allowed':
      return 'Este método ainda não está ativo nas definições do Firebase Authentication.';
    case 'auth/unauthorized-domain':
      return 'Este domínio precisa de estar autorizado em Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/requires-recent-login':
      return 'Por segurança, reautentica a tua conta Google antes de concluir esta operação.';
    default:
      return err instanceof Error ? err.message : 'Ocorreu um erro na autenticação.';
  }
}

function mapWebAuthnError(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  const msg = err instanceof Error ? err.message : String(err);
  if (name === 'NotAllowedError') {
    if (msg.toLowerCase().includes('permissions policy')) {
      return 'A biometria está bloqueada nesta pré-visualização incorporada. Usa o Authenticator abaixo ou abre o painel num separador direto do navegador.';
    }
    return 'Validação biométrica cancelada ou tempo esgotado. Tenta novamente ou usa o Authenticator.';
  }
  if (name === 'SecurityError') {
    return 'A impressão digital requer um separador direto HTTPS/localhost. Usa o Authenticator abaixo ou abre o site fora da janela incorporada.';
  }
  if (name === 'InvalidStateError') {
    return 'Este dispositivo já tem uma impressão digital registada para esta conta.';
  }
  if (name === 'NotSupportedError') {
    return 'Este navegador ou dispositivo não suporta validação por impressão digital. Usa o Authenticator.';
  }
  return msg || 'Não foi possível validar a impressão digital.';
}

function detectDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android (Biometria)';
  if (/iPhone|iPad/i.test(ua)) return 'iPhone / iPad (Face/Touch ID)';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Dispositivo Biométrico';
}

export function AdminAuthGate({ onVerified }: AdminAuthGateProps) {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() =>
    hasFirebaseConfig ? auth.currentUser : null
  );
  const [authReady, setAuthReady] = useState(false);
  const [sessionStatus, setSessionStatus] = useState<AdminSessionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [factorChoice, setFactorChoice] = useState<SecondFactorChoice>('authenticator');
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);

  // Firebase MFA login resolver (when Google sign-in hits enrolled 2FA)
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaOtp, setMfaOtp] = useState('');

  // TOTP enrollment & verification state
  const [totpSetupMode, setTotpSetupMode] = useState<'firebase_mfa' | 'server_totp' | null>(null);
  const [firebaseTotpSecret, setFirebaseTotpSecret] = useState<TotpSecret | null>(null);
  const [manualSecret, setManualSecret] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Device label for registering new biometric credential
  const [deviceLabel, setDeviceLabel] = useState(() => detectDeviceLabel());

  useEffect(() => {
    let active = true;
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      setBiometricAvailable(false);
      return;
    }
    void window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
      .then((available) => {
        if (active) setBiometricAvailable(Boolean(available));
      })
      .catch(() => {
        if (active) setBiometricAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadSessionStatus = useCallback(
    async (forceRefresh = false) => {
      if (!hasFirebaseConfig || !auth.currentUser) {
        setSessionStatus(null);
        return;
      }
      setStatusLoading(true);
      setErrorMsg(null);
      try {
        const status = await adminApi.fetchSession(forceRefresh);
        setSessionStatus(status);
        if (status.webauthnEnrolled && status.totpMode === 'none') {
          setFactorChoice('fingerprint');
        }
        if (status.elevated) {
          onVerified(status);
        }
      } catch (err) {
        setSessionStatus(null);
        setErrorMsg(err instanceof Error ? err.message : 'Sem autorização de administrador.');
      } finally {
        setStatusLoading(false);
      }
    },
    [onVerified]
  );

  useEffect(() => {
    if (!hasFirebaseConfig) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        void loadSessionStatus(false);
      } else {
        setSessionStatus(null);
      }
    });
    return () => unsub();
  }, [loadSessionStatus]);

  async function handleGoogleAdminLogin() {
    setBusyAction('google');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      googleProvider.setCustomParameters({
        prompt: 'select_account',
        login_hint: ADMIN_EMAIL,
      });
      await signInWithPopup(auth, googleProvider);
      await loadSessionStatus(true);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/multi-factor-required') {
        const resolver = getMultiFactorResolver(auth, err as MultiFactorError);
        setMfaResolver(resolver);
        setInfoMsg('Conta com 2FA Firebase ativo. Introduz o código do teu Authenticator.');
      } else {
        setErrorMsg(mapFirebaseAuthMessage(err));
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResolveFirebaseMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaResolver) return;
    const totpHint = mfaResolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
    if (!totpHint) {
      setErrorMsg('Nenhum fator Authenticator encontrado neste desafio.');
      return;
    }
    setBusyAction('mfa-resolve');
    setErrorMsg(null);
    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(
        totpHint.uid,
        mfaOtp.replace(/\s+/g, '')
      );
      await mfaResolver.resolveSignIn(assertion);
      setMfaResolver(null);
      setMfaOtp('');
      await loadSessionStatus(true);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartTotpEnrollment() {
    const user = auth.currentUser;
    if (!user) return;
    setBusyAction('setup-totp');
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      // Try native Firebase Identity Platform TOTP MFA first
      try {
        const mfaSession = await multiFactor(user).getSession();
        const secretObj = await TotpMultiFactorGenerator.generateSecret(mfaSession);
        const qrUri = secretObj.generateQrCodeUrl(user.email ?? ADMIN_EMAIL, 'Prolingo Admin');
        const dataUrl = await QRCode.toDataURL(qrUri, { width: 220, margin: 1 });
        setFirebaseTotpSecret(secretObj);
        setManualSecret(secretObj.secretKey);
        setQrDataUrl(dataUrl);
        setTotpSetupMode('firebase_mfa');
        return;
      } catch (fbErr) {
        const code = (fbErr as { code?: string })?.code ?? '';
        if (code === 'auth/requires-recent-login') {
          await reauthenticateWithPopup(user, googleProvider);
          const mfaSession = await multiFactor(user).getSession();
          const secretObj = await TotpMultiFactorGenerator.generateSecret(mfaSession);
          const qrUri = secretObj.generateQrCodeUrl(user.email ?? ADMIN_EMAIL, 'Prolingo Admin');
          const dataUrl = await QRCode.toDataURL(qrUri, { width: 220, margin: 1 });
          setFirebaseTotpSecret(secretObj);
          setManualSecret(secretObj.secretKey);
          setQrDataUrl(dataUrl);
          setTotpSetupMode('firebase_mfa');
          return;
        }
      }

      // Automatic encrypted Server TOTP vault fallback (works on Spark plan)
      const setup = await adminApi.setupServerTotp();
      const dataUrl = await QRCode.toDataURL(setup.otpauthUri, { width: 220, margin: 1 });
      setFirebaseTotpSecret(null);
      setManualSecret(setup.secret);
      setQrDataUrl(dataUrl);
      setTotpSetupMode('server_totp');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitTotp(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    const cleaned = totpCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setErrorMsg('Introduz o código de 6 dígitos do Authenticator.');
      return;
    }

    setBusyAction('verify-totp');
    setErrorMsg(null);
    try {
      if (totpSetupMode === 'firebase_mfa' && firebaseTotpSecret) {
        const assertion = TotpMultiFactorGenerator.assertionForEnrollment(firebaseTotpSecret, cleaned);
        await multiFactor(user).enroll(assertion, 'Authenticator Admin');
        await adminApi.markFirebaseMfaTotp();
      } else if (totpSetupMode === 'server_totp') {
        await adminApi.confirmServerTotp(cleaned);
      } else {
        await adminApi.verifyTotpChallenge({
          code: cleaned,
          mode: sessionStatus?.totpMode === 'firebase_mfa' ? 'firebase_mfa' : 'server_totp',
        });
      }

      const refreshed = await adminApi.fetchSession(true);
      setSessionStatus(refreshed);
      if (refreshed.elevated) {
        onVerified(refreshed);
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReauthFirebaseTotp() {
    const user = auth.currentUser;
    if (!user) return;
    setBusyAction('reauth-mfa');
    setErrorMsg(null);
    try {
      await reauthenticateWithPopup(user, googleProvider);
      await adminApi.verifyTotpChallenge({ mode: 'firebase_mfa' });
      const refreshed = await adminApi.fetchSession(true);
      setSessionStatus(refreshed);
      if (refreshed.elevated) onVerified(refreshed);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/multi-factor-required') {
        setMfaResolver(getMultiFactorResolver(auth, err as MultiFactorError));
      } else {
        setErrorMsg(mapFirebaseAuthMessage(err));
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegisterFingerprint() {
    setBusyAction('register-biometric');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (!window.PublicKeyCredential) {
        throw new Error('Este navegador não suporta validação por impressão digital.');
      }

      const opts = await adminApi.getWebAuthnRegisterOptions();
      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge: base64UrlToBytes(opts.challenge),
          rp: opts.rp,
          user: {
            id: base64UrlToBytes(opts.user.id),
            name: opts.user.name,
            displayName: opts.user.displayName,
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 }, // ES256 (Touch ID, Windows Hello, Android)
            { type: 'public-key', alg: -257 }, // RS256 fallback
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 60_000,
          attestation: 'none',
          excludeCredentials: opts.excludeCredentials.map((c) => ({
            type: 'public-key' as const,
            id: base64UrlToBytes(c.id),
          })),
        },
      })) as PublicKeyCredential | null;

      if (!credential) {
        throw new Error('Registo biométrico cancelado.');
      }

      const response = credential.response as AuthenticatorAttestationResponse;
      if (
        typeof response.getPublicKey !== 'function' ||
        typeof response.getPublicKeyAlgorithm !== 'function' ||
        typeof response.getAuthenticatorData !== 'function'
      ) {
        throw new Error(
          'O teu navegador é antigo e não expõe chave pública WebAuthn. Atualiza o navegador ou usa o Authenticator.'
        );
      }

      const spki = response.getPublicKey();
      if (!spki) {
        throw new Error('Não foi possível ler a chave pública biométrica deste dispositivo.');
      }

      await adminApi.confirmWebAuthnRegister({
        credentialId: bytesToBase64Url(credential.rawId),
        clientDataJSON: bytesToBase64Url(response.clientDataJSON),
        authenticatorData: bytesToBase64Url(response.getAuthenticatorData()),
        publicKeySpki: bytesToBase64Url(spki),
        alg: response.getPublicKeyAlgorithm(),
        label: deviceLabel.trim() || detectDeviceLabel(),
      });

      const refreshed = await adminApi.fetchSession(true);
      setSessionStatus(refreshed);
      if (refreshed.elevated) {
        onVerified(refreshed);
      }
    } catch (err) {
      setErrorMsg(mapWebAuthnError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleVerifyFingerprint() {
    setBusyAction('verify-biometric');
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (!window.PublicKeyCredential) {
        throw new Error('Este navegador não suporta validação por impressão digital.');
      }

      const opts = await adminApi.getWebAuthnAuthOptions();
      const credential = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToBytes(opts.challenge),
          rpId: opts.rpId,
          allowCredentials: opts.allowCredentials.map((c) => ({
            type: 'public-key' as const,
            id: base64UrlToBytes(c.id),
          })),
          userVerification: 'required',
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;

      if (!credential) {
        throw new Error('Validação por impressão digital cancelada.');
      }

      const response = credential.response as AuthenticatorAssertionResponse;
      await adminApi.verifyWebAuthn({
        credentialId: bytesToBase64Url(credential.rawId),
        clientDataJSON: bytesToBase64Url(response.clientDataJSON),
        authenticatorData: bytesToBase64Url(response.authenticatorData),
        signature: bytesToBase64Url(response.signature),
      });

      const refreshed = await adminApi.fetchSession(true);
      setSessionStatus(refreshed);
      if (refreshed.elevated) {
        onVerified(refreshed);
      }
    } catch (err) {
      setErrorMsg(mapWebAuthnError(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignOut() {
    clearStoredElevationToken();
    await signOut(auth);
    setSessionStatus(null);
    setTotpSetupMode(null);
    setQrDataUrl('');
    setManualSecret('');
    setTotpCode('');
    setErrorMsg(null);
    setInfoMsg(null);
  }

  function handleCopySecret() {
    if (!manualSecret) return;
    void navigator.clipboard.writeText(manualSecret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 1800);
  }

  const step1Done = Boolean(fbUser && sessionStatus?.email);
  const step2Done = Boolean(step1Done && sessionStatus?.elevated);

  return (
    <div className="min-h-screen bg-ground text-ink flex flex-col">
      <header className="border-b border-border-hairline bg-surface/80 backdrop-blur-sm px-4 sm:px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <OwlMascot size="sm" />
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                Consola Segura
              </p>
              <h1 className="font-display text-lg font-bold text-ink leading-tight truncate">
                Administração Prolingo
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {fbUser && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-hairline bg-surface text-xs font-bold text-muted hover:text-ink transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Terminar sessão</span>
              </button>
            )}
            <Link
              to={ROUTES.home}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border border-border-hairline bg-surface text-xs font-bold text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Voltar</span>
              <span className="hidden sm:inline">Voltar ao Prolingo</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-8 sm:py-12">
        <div className="max-w-xl mx-auto space-y-6">
          {/* 2-Step Progress Bar */}
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { idx: 1, shortLabel: 'Google Admin', label: 'Conta Google Admin', done: step1Done },
              {
                idx: 2,
                shortLabel: '2FA / Digital',
                label: 'Authenticator ou Digital',
                done: step2Done,
              },
            ].map((s) => (
              <div
                key={s.idx}
                className={`rounded-2xl border px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-center sm:justify-start gap-2.5 ${
                  s.done
                    ? 'bg-success-soft/70 border-success/30 text-success'
                    : 'bg-surface border-border-hairline text-ink'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 ${
                    s.done ? 'bg-success text-white' : 'bg-surface-subtle text-muted'
                  }`}
                >
                  {s.done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : s.idx}
                </span>
                <span className="text-xs font-bold sm:hidden whitespace-nowrap">{s.shortLabel}</span>
                <span className="text-xs font-bold hidden sm:inline truncate">{s.label}</span>
              </div>
            ))}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-error/30 bg-error-soft px-4 py-3.5 flex items-start gap-3 text-sm text-error"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="font-semibold leading-snug">{errorMsg}</p>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-2xl border border-primary/25 bg-primary-soft/60 px-4 py-3.5 text-sm font-semibold text-primary-soft-ink">
              {infoMsg}
            </div>
          )}

          {!authReady || statusLoading ? (
            <div className="bg-surface border border-border-hairline rounded-3xl p-8 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-primary animate-spin mx-auto" />
              <p className="text-sm font-bold text-muted">A verificar credenciais Google...</p>
            </div>
          ) : mfaResolver ? (
            <form
              onSubmit={handleResolveFirebaseMfa}
              className="bg-surface border border-border-hairline rounded-3xl p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">
                    Verificação Firebase 2FA
                  </h2>
                  <p className="text-xs font-medium text-muted">
                    Introduz o código de 6 dígitos da tua app Authenticator.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="mfa-resolve-otp"
                  className="block text-xs font-extrabold uppercase tracking-wider text-muted mb-2"
                >
                  Código Authenticator
                </label>
                <input
                  id="mfa-resolve-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={mfaOtp}
                  onChange={(e) => setMfaOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-12 rounded-2xl border border-border-hairline bg-ground px-4 font-code text-lg font-bold tracking-[0.35em] text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <button
                type="submit"
                disabled={busyAction === 'mfa-resolve' || mfaOtp.length !== 6}
                className="w-full h-12 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-display font-bold text-sm transition-colors"
              >
                {busyAction === 'mfa-resolve' ? 'A confirmar...' : 'Confirmar código'}
              </button>
            </form>
          ) : !step1Done ? (
            /* STEP 1: Single Google Account Sign-In */
            <section className="bg-surface border border-border-hairline rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-bold text-ink">
                    1. Entra com a conta Google Admin
                  </h2>
                  <p className="text-sm font-medium text-muted leading-relaxed">
                    Acesso exclusivo para <strong className="font-code text-ink">{ADMIN_EMAIL}</strong>.
                    De seguida será obrigatório validar com <strong>Authenticator</strong> ou{' '}
                    <strong>impressão digital</strong>.
                  </p>
                </div>
              </div>

              {fbUser && !sessionStatus && (
                <div className="rounded-2xl border border-border-hairline bg-surface-subtle p-4 text-xs font-semibold text-ink space-y-1">
                  <p>
                    Sessão atual: <span className="font-code">{fbUser.email}</span>
                  </p>
                  <p className="text-muted">
                    Apenas a conta Google <span className="font-code">{ADMIN_EMAIL}</span> tem
                    permissão para abrir esta consola.
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={busyAction === 'google'}
                onClick={() => void handleGoogleAdminLogin()}
                className="w-full h-13 rounded-2xl bg-ink hover:bg-ink/90 disabled:opacity-50 text-white font-display font-bold text-sm flex items-center justify-center gap-2.5 transition-colors"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>
                  {busyAction === 'google'
                    ? 'A autenticar no Google...'
                    : 'Entrar com Google (Admin)'}
                </span>
              </button>
            </section>
          ) : (
            /* STEP 2: Mandatory Authenticator OR Fingerprint */
            <section className="bg-surface border border-border-hairline rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-bold text-success flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>Conta Google verificada ({sessionStatus?.email})</span>
                </p>
                <h2 className="font-display text-xl font-bold text-ink">
                  2. Confirma a tua identidade
                </h2>
                <p className="text-sm font-medium text-muted leading-relaxed">
                  Escolhe um dos métodos obrigatórios abaixo para desbloquear o painel de
                  administração.
                </p>
              </div>

              {/* Method Switcher */}
              <div
                role="tablist"
                aria-label="Método de verificação obrigatória"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-surface-subtle border border-border-hairline"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={factorChoice === 'authenticator'}
                  onClick={() => {
                    setFactorChoice('authenticator');
                    setErrorMsg(null);
                  }}
                  className={`h-11 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                    factorChoice === 'authenticator'
                      ? 'bg-surface text-ink shadow-sm border border-border-hairline'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>Authenticator</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={factorChoice === 'fingerprint'}
                  onClick={() => {
                    setFactorChoice('fingerprint');
                    setErrorMsg(null);
                  }}
                  className={`h-11 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                    factorChoice === 'fingerprint'
                      ? 'bg-surface text-ink shadow-sm border border-border-hairline'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Fingerprint className="w-4 h-4 shrink-0" />
                  <span>Impressão Digital</span>
                </button>
              </div>

              {factorChoice === 'authenticator' ? (
                <div className="space-y-4">
                  {sessionStatus?.totpMode === 'none' && !totpSetupMode ? (
                    <div className="space-y-3">
                      <p className="text-xs font-medium text-muted bg-ground border border-border-hairline rounded-2xl p-4 leading-relaxed">
                        Ainda não configuraste uma app Authenticator (Google Authenticator, Authy ou
                        Microsoft Authenticator). Gera um QR Code para ativar.
                      </p>
                      <button
                        type="button"
                        disabled={busyAction === 'setup-totp'}
                        onClick={() => void handleStartTotpEnrollment()}
                        className="w-full h-12 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>
                          {busyAction === 'setup-totp'
                            ? 'A gerar chave Authenticator...'
                            : 'Configurar Authenticator (QR Code)'}
                        </span>
                      </button>
                    </div>
                  ) : sessionStatus?.totpMode === 'firebase_mfa' && !totpSetupMode ? (
                    <div className="space-y-4">
                      <p className="text-xs font-semibold text-muted bg-ground border border-border-hairline rounded-2xl p-4">
                        A tua conta usa Authenticator MFA nativo do Firebase. Confirma o código para
                        entrar.
                      </p>
                      <button
                        type="button"
                        disabled={busyAction === 'reauth-mfa'}
                        onClick={() => void handleReauthFirebaseTotp()}
                        className="w-full h-12 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-display font-bold text-sm transition-colors"
                      >
                        {busyAction === 'reauth-mfa'
                          ? 'A abrir verificação...'
                          : 'Validar com Authenticator'}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitTotp} className="space-y-5">
                      {qrDataUrl && (
                        <div className="rounded-2xl border border-border-hairline bg-ground p-5 flex flex-col sm:flex-row items-center gap-5">
                          <img
                            src={qrDataUrl}
                            alt="Código QR para configurar Authenticator"
                            className="w-44 h-44 rounded-xl border border-border-hairline bg-white p-2 shrink-0"
                          />
                          <div className="space-y-2.5 min-w-0 text-center sm:text-left">
                            <p className="text-xs font-extrabold uppercase tracking-wider text-primary">
                              Lê este QR no Authenticator
                            </p>
                            <p className="text-xs font-medium text-muted leading-relaxed">
                              Abre Google Authenticator, Authy ou 1Password e lê o código ao lado (ou
                              copia a chave manual abaixo).
                            </p>
                            <div className="flex items-center gap-2 justify-center sm:justify-start">
                              <code className="px-2.5 py-1.5 rounded-lg bg-surface border border-border-hairline font-code text-[11px] font-bold text-ink select-all break-all">
                                {manualSecret}
                              </code>
                              <button
                                type="button"
                                onClick={handleCopySecret}
                                aria-label="Copiar chave secreta"
                                className="p-2 rounded-lg border border-border-hairline bg-surface text-ink hover:bg-surface-subtle shrink-0"
                              >
                                {copiedSecret ? (
                                  <Check className="w-3.5 h-3.5 text-success" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="admin-totp-code"
                          className="block text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5"
                        >
                          Código de 6 dígitos do Authenticator
                        </label>
                        <input
                          id="admin-totp-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={totpCode}
                          onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="w-full h-12 rounded-2xl border border-border-hairline bg-ground px-4 font-code text-lg font-bold tracking-[0.35em] text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busyAction === 'verify-totp' || totpCode.length !== 6}
                        className="w-full h-12 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-display font-bold text-sm transition-colors"
                      >
                        {busyAction === 'verify-totp'
                          ? 'A verificar...'
                          : totpSetupMode
                            ? 'Ativar Authenticator e Entrar'
                            : 'Desbloquear Painel Admin'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                /* FINGERPRINT / BIOMETRIC TAB (WebAuthn Platform Passkey) */
                <div className="space-y-4">
                  {biometricAvailable === false && (
                    <div className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs font-semibold text-ink">
                      Este navegador ou dispositivo não detetou sensor biométrico ativo (Touch ID,
                      Windows Hello ou Impressão Digital). Podes usar o separador{' '}
                      <strong>Authenticator</strong>.
                    </div>
                  )}

                  {sessionStatus?.webauthnEnrolled && (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-border-hairline bg-ground p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                          <Fingerprint className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink">
                            {sessionStatus.webauthnCount === 1
                              ? '1 dispositivo biométrico registado'
                              : `${sessionStatus.webauthnCount} dispositivos biométricos registados`}
                          </p>
                          <p className="text-[11px] font-medium text-muted truncate">
                            {sessionStatus.webauthnCredentials.map((c) => c.label).join(' · ')}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyAction === 'verify-biometric'}
                        onClick={() => void handleVerifyFingerprint()}
                        className="w-full h-12 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <Fingerprint className="w-5 h-5" />
                        <span>
                          {busyAction === 'verify-biometric'
                            ? 'A aguardar impressão digital...'
                            : 'Validar com Impressão Digital'}
                        </span>
                      </button>
                    </div>
                  )}

                  <div className="rounded-2xl border border-border-hairline bg-ground p-4 space-y-3">
                    <p className="text-xs font-bold text-ink">
                      {sessionStatus?.webauthnEnrolled
                        ? 'Registar outro dispositivo biométrico'
                        : 'Ativar impressão digital neste dispositivo'}
                    </p>
                    <p className="text-xs font-medium text-muted leading-relaxed">
                      Usa o leitor de impressão digital, Face ID / Touch ID ou Windows Hello deste
                      equipamento. A chave biométrica nunca sai do teu dispositivo.
                    </p>
                    <div>
                      <label
                        htmlFor="biometric-device-label"
                        className="block text-[11px] font-extrabold uppercase tracking-wider text-muted mb-1"
                      >
                        Nome deste dispositivo
                      </label>
                      <input
                        id="biometric-device-label"
                        type="text"
                        maxLength={60}
                        value={deviceLabel}
                        onChange={(e) => setDeviceLabel(e.target.value)}
                        placeholder="Ex.: Telemóvel Pessoal"
                        className="w-full h-10 rounded-xl border border-border-hairline bg-surface px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={
                        busyAction === 'register-biometric' ||
                        biometricAvailable === false ||
                        (sessionStatus?.webauthnCount ?? 0) >= 5
                      }
                      onClick={() => void handleRegisterFingerprint()}
                      className={`w-full h-11 rounded-xl font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                        sessionStatus?.webauthnEnrolled
                          ? 'border border-border-hairline bg-surface text-ink hover:bg-surface-subtle'
                          : 'bg-primary hover:bg-primary-hover text-white'
                      }`}
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>
                        {busyAction === 'register-biometric'
                          ? 'A registar biometria...'
                          : 'Registar Impressão Digital e Entrar'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
