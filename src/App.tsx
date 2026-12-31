import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/src/stores/authStore';
import { useUserProfile } from '@/src/hooks/queries';
import { ROUTES } from '@/src/types/navigation';
import { AppShell } from '@/src/components/layout/AppShell';
import { ToastViewport } from '@/src/components/ui/ToastViewport';
import { LessonTransitionOverlay } from '@/src/components/ui/LessonTransitionOverlay';
import { ErrorBoundary } from '@/src/components/ui/ErrorBoundary';
import { LoadingScreen } from '@/src/pages/LoadingScreen';
import { LandingPage } from '@/src/pages/LandingPage';

const TrialLessonPage = lazy(() =>
  import('@/src/pages/TrialLessonPage').then((m) => ({ default: m.TrialLessonPage }))
);
const LoginPage = lazy(() =>
  import('@/src/pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('@/src/pages/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const OnboardingPage = lazy(() =>
  import('@/src/pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const LearningMapPage = lazy(() =>
  import('@/src/pages/LearningMapPage').then((m) => ({ default: m.LearningMapPage }))
);
const LessonPlayerPage = lazy(() =>
  import('@/src/pages/LessonPlayerPage').then((m) => ({ default: m.LessonPlayerPage }))
);
const ProfilePage = lazy(() =>
  import('@/src/pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const LeaguesPage = lazy(() =>
  import('@/src/pages/LeaguesPage').then((m) => ({ default: m.LeaguesPage }))
);
const MissionsPage = lazy(() =>
  import('@/src/pages/MissionsPage').then((m) => ({ default: m.MissionsPage }))
);
const AchievementsPage = lazy(() =>
  import('@/src/pages/AchievementsPage').then((m) => ({ default: m.AchievementsPage }))
);
const SettingsPage = lazy(() =>
  import('@/src/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const AdminPage = lazy(() =>
  import('@/src/pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const GuestEditorPage = lazy(() =>
  import('@/src/pages/GuestEditorPage').then((m) => ({ default: m.GuestEditorPage }))
);
const WorkspaceEditorPage = lazy(() =>
  import('@/src/pages/WorkspaceEditorPage').then((m) => ({ default: m.WorkspaceEditorPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const hydrated = useAuthStore((s) => s.hydrated);
  const session = useAuthStore((s) => s.session);
  if (!hydrated) {
    return <LoadingScreen />;
  }
  if (!session) {
    return <Navigate to={ROUTES.login} replace />;
  }
  return <>{children}</>;
}

function RequireOnboarded({ children }: { children: ReactNode }) {
  const hint = useAuthStore((s) => s.onboardingCompletedHint);
  const setHint = useAuthStore((s) => s.setOnboardingCompletedHint);
  const { data: profile, isLoading } = useUserProfile();

  useEffect(() => {
    if (profile) {
      setHint(Boolean(profile.onboardingCompleted));
    }
  }, [profile, setHint]);

  if (profile && !profile.onboardingCompleted) {
    return <Navigate to={ROUTES.onboarding} replace />;
  }
  if (!profile && isLoading && hint !== true) {
    return <LoadingScreen />;
  }
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const session = useAuthStore((s) => s.session);
  const isSigningIn = useAuthStore((s) => s.isSigningIn);
  const onboardingCompletedHint = useAuthStore((s) => s.onboardingCompletedHint);
  if (isSigningIn) {
    return <>{children}</>;
  }
  if (session) {
    return (
      <Navigate
        to={onboardingCompletedHint === false ? ROUTES.onboarding : ROUTES.map}
        replace
      />
    );
  }
  return <>{children}</>;
}

function AppRoutes() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const hydrate = useAuthStore((s) => s.hydrate);
  const session = useAuthStore((s) => s.session);

  useEffect(() => {
    const unsubscribe = hydrate();
    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [hydrate]);

  useEffect(() => {
    if (hydrated && !session) {
      queryClient.clear();
    }
  }, [hydrated, session]);

  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        {/* Standalone Auth / Onboarding / Loading Screens */}
        <Route path={ROUTES.loading} element={<LoadingScreen />} />
        <Route
          path={ROUTES.trial}
          element={
            <RedirectIfAuthed>
              <TrialLessonPage />
            </RedirectIfAuthed>
          }
        />
        <Route
          path={ROUTES.login}
          element={
            <RedirectIfAuthed>
              <LoginPage />
            </RedirectIfAuthed>
          }
        />
        <Route
          path={ROUTES.register}
          element={
            <RedirectIfAuthed>
              <RegisterPage />
            </RedirectIfAuthed>
          }
        />
        <Route
          path={ROUTES.onboarding}
          element={
            <RequireAuth>
              <OnboardingPage />
            </RequireAuth>
          }
        />

        {/* Protected Admin Console (enforces Google + Firebase Phone SMS + Authenticator TOTP) */}
        <Route path={ROUTES.admin} element={<AdminPage />} />

        {/* Public Simple Single-Folder Prolog Editor (localStorage for guests) */}
        <Route
          path={ROUTES.editor}
          element={
            session ? <Navigate to={ROUTES.workspace} replace /> : <GuestEditorPage />
          }
        />

        {/* Fullscreen Interactive Lesson Player */}
        <Route
          path={ROUTES.lessonPattern}
          element={
            <RequireAuth>
              <LessonPlayerPage />
            </RequireAuth>
          }
        />

        {/* Main Authenticated App Shell (Mapa, Ligas, Missões, Perfil) */}
        <Route
          element={
            <RequireAuth>
              <RequireOnboarded>
                <AppShell />
              </RequireOnboarded>
            </RequireAuth>
          }
        >
          <Route path={ROUTES.map} element={<LearningMapPage />} />
          <Route path={ROUTES.workspace} element={<WorkspaceEditorPage />} />
          <Route path={ROUTES.leagues} element={<LeaguesPage />} />
          <Route path={ROUTES.missions} element={<MissionsPage />} />
          <Route path={ROUTES.profile} element={<ProfilePage />} />
          <Route path={ROUTES.achievements} element={<AchievementsPage />} />
          <Route path={ROUTES.settings} element={<SettingsPage />} />
        </Route>

        {/* Default entry: unauthenticated visitors see the minimalist landing page */}
        <Route
          path={ROUTES.home}
          element={
            <RedirectIfAuthed>
              <LandingPage />
            </RedirectIfAuthed>
          }
        />
        <Route path="*" element={<Navigate to={session ? ROUTES.map : ROUTES.home} replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppRoutes />
          <LessonTransitionOverlay />
          <ToastViewport />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
