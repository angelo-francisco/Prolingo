import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/src/stores/authStore';
import { ROUTES } from '@/src/types/navigation';
import { AppShell } from '@/src/components/layout/AppShell';
import { ToastViewport } from '@/src/components/ui/ToastViewport';
import { ErrorBoundary } from '@/src/components/ui/ErrorBoundary';
import { LoadingScreen } from '@/src/pages/LoadingScreen';
import { LandingPage } from '@/src/pages/LandingPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { RegisterPage } from '@/src/pages/RegisterPage';
import { OnboardingPage } from '@/src/pages/OnboardingPage';
import { LearningMapPage } from '@/src/pages/LearningMapPage';
import { LessonPlayerPage } from '@/src/pages/LessonPlayerPage';
import { ProfilePage } from '@/src/pages/ProfilePage';
import { LeaguesPage } from '@/src/pages/LeaguesPage';
import { MissionsPage } from '@/src/pages/MissionsPage';
import { AchievementsPage } from '@/src/pages/AchievementsPage';
import { SettingsPage } from '@/src/pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const session = useAuthStore((s) => s.session);
  if (!session) {
    return <Navigate to={ROUTES.login} replace />;
  }
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const session = useAuthStore((s) => s.session);
  if (session) {
    return <Navigate to={ROUTES.map} replace />;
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
    if (!session) {
      queryClient.clear();
    }
  }, [session]);

  if (!hydrated) {
    return <LoadingScreen />;
  }

  return (
    <Routes>
      {/* Standalone Auth / Onboarding / Loading Screens */}
      <Route path={ROUTES.loading} element={<LoadingScreen />} />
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
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path={ROUTES.map} element={<LearningMapPage />} />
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
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppRoutes />
          <ToastViewport />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
