import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { signOut } from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Map,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AdminAuthGate } from '@/src/components/admin/AdminAuthGate';
import { AdminMapEditor } from '@/src/components/admin/AdminMapEditor';
import { AdminLessonEditor } from '@/src/components/admin/AdminLessonEditor';
import { AdminSecurityTab } from '@/src/components/admin/AdminSecurityTab';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { QUERY_KEYS } from '@/src/hooks/queries';
import {
  collectCourseIds,
  createEmptyLessonTemplate,
  flattenCourseLessons,
} from '@/src/lib/cms/courseCms';
import {
  adminApi,
  clearStoredElevationToken,
  type AdminSessionStatus,
} from '@/src/services/adminApi';
import { auth } from '@/src/services/firebaseAuth';
import { ROUTES } from '@/src/types/navigation';
import type { Course, Lesson } from '@/src/types/domain';

type AdminTab = 'map' | 'lessons' | 'security';

export function AdminPage() {
  const queryClient = useQueryClient();
  const [verifiedSession, setVerifiedSession] = useState<AdminSessionStatus | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('map');

  const [course, setCourse] = useState<Course | null>(null);
  const [isSeededInFirestore, setIsSeededInFirestore] = useState(false);
  const [courseDirty, setCourseDirty] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  const [loadingCourse, setLoadingCourse] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const invalidateLearningQueries = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.course });
    await queryClient.invalidateQueries({ queryKey: ['learning', 'lesson'] });
  }, [queryClient]);

  const loadCourseData = useCallback(async () => {
    setLoadingCourse(true);
    try {
      const res = await adminApi.fetchCourse();
      setCourse(res.course);
      setIsSeededInFirestore(res.isSeededInFirestore);
      setCourseDirty(false);
      const firstLesson = flattenCourseLessons(res.course)[0];
      setSelectedLessonId((prev) => prev ?? firstLesson?.id ?? null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível carregar o curso.',
      });
    } finally {
      setLoadingCourse(false);
    }
  }, []);

  useEffect(() => {
    if (verifiedSession) {
      void loadCourseData();
    }
  }, [verifiedSession, loadCourseData]);

  const handleVerified = useCallback((status: AdminSessionStatus) => {
    setVerifiedSession(status);
  }, []);

  function handleChangeCourse(next: Course) {
    setCourse(next);
    setCourseDirty(true);
  }

  async function handleSaveStructure() {
    if (!course) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminApi.saveCourseStructure(course);
      setCourse(res.course);
      setIsSeededInFirestore(res.isSeededInFirestore);
      setCourseDirty(false);
      await invalidateLearningQueries();
      setFeedback({
        kind: 'success',
        text: 'Mapa, capítulos e sequência de lições guardados no Firestore com sucesso.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao guardar estrutura do mapa.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateLesson(chapterId: string, unitId: string) {
    if (!course) return;
    setSaving(true);
    setFeedback(null);
    try {
      let baseCourse = course;
      if (courseDirty) {
        const structRes = await adminApi.saveCourseStructure(course);
        baseCourse = structRes.course;
      }

      const { lessonIds } = collectCourseIds(baseCourse);
      const flat = flattenCourseLessons(baseCourse);
      const template = createEmptyLessonTemplate({
        chapterId,
        unitId,
        existingIds: lessonIds,
        order: flat.length + 1,
      });

      const saved = await adminApi.saveLesson(template);
      setCourse(saved.course);
      setCourseDirty(false);
      setIsSeededInFirestore(true);
      setSelectedLessonId(saved.lesson.id);
      setActiveTab('lessons');
      await invalidateLearningQueries();
      setFeedback({
        kind: 'success',
        text: `Nova lição "${saved.lesson.title}" criada. Edita agora os exercícios abaixo.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao criar nova lição.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveLesson(lesson: Lesson) {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await adminApi.saveLesson(lesson);
      setCourse(saved.course);
      setCourseDirty(false);
      setIsSeededInFirestore(true);
      setSelectedLessonId(saved.lesson.id);
      await invalidateLearningQueries();
      setFeedback({
        kind: 'success',
        text: `Lição "${saved.lesson.title}" atualizada no Firestore.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao guardar lição.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLesson(lessonId: string) {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminApi.deleteLesson(lessonId);
      setCourse(res.course);
      setCourseDirty(false);
      const remaining = flattenCourseLessons(res.course);
      if (selectedLessonId === lessonId) {
        setSelectedLessonId(remaining[0]?.id ?? null);
      }
      await invalidateLearningQueries();
      setFeedback({
        kind: 'success',
        text: 'Lição removida do mapa e do Firestore.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao eliminar lição.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetCourse() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminApi.resetCourse();
      setCourse(res.course);
      setCourseDirty(false);
      setIsSeededInFirestore(true);
      const first = flattenCourseLessons(res.course)[0];
      setSelectedLessonId(first?.id ?? null);
      await invalidateLearningQueries();
      setFeedback({
        kind: 'success',
        text: 'Mapa e lições repostos para a versão padrão oficial do Prolingo.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao repor mapa padrão.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleLockConsole() {
    clearStoredElevationToken();
    setVerifiedSession(null);
    setCourse(null);
    setFeedback(null);
  }

  async function handleFullSignOut() {
    clearStoredElevationToken();
    await signOut(auth);
    setVerifiedSession(null);
    setCourse(null);
    setFeedback(null);
  }

  if (!verifiedSession) {
    return <AdminAuthGate onVerified={handleVerified} />;
  }

  return (
    <div className="min-h-screen bg-ground text-ink flex flex-col">
      {/* Top SaaS Admin Bar */}
      <header className="border-b border-border-hairline bg-surface/85 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <OwlMascot size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                  Prolingo CMS
                </span>
                <span className="text-muted/50 text-xs">/</span>
                <span className="text-xs font-bold text-ink truncate">
                  {activeTab === 'map'
                    ? 'Mapa & Capítulos'
                    : activeTab === 'lessons'
                      ? 'Editor de Lições'
                      : 'Segurança 2FA'}
                </span>
              </div>
              <p className="text-[11px] font-medium text-muted truncate">
                {verifiedSession.email} · {isSeededInFirestore ? 'Sincronizado com Firestore' : 'Catálogo base ativo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to={ROUTES.map}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-bold text-ink transition-colors"
            >
              <span>Ver Mapa Público</span>
              <ExternalLink className="w-3.5 h-3.5 text-primary" />
            </Link>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 border-t border-border-hairline/70">
          {[
            { id: 'map' as const, label: 'Mapa & Capítulos', icon: Map },
            { id: 'lessons' as const, label: 'Editor de Lições', icon: BookOpen },
            { id: 'security' as const, label: 'Segurança 2FA', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition-colors ${
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-3 text-sm font-semibold ${
              feedback.kind === 'success'
                ? 'bg-success-soft/75 border-success/30 text-success'
                : 'bg-error-soft border-error/30 text-error'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-bold opacity-80 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        )}

        {activeTab === 'security' ? (
          <AdminSecurityTab
            session={verifiedSession}
            onSessionUpdated={(patch) =>
              setVerifiedSession((prev) => (prev ? { ...prev, ...patch } : prev))
            }
            onLockConsole={handleLockConsole}
            onSignOut={handleFullSignOut}
          />
        ) : loadingCourse || !course ? (
          <div className="bg-surface border border-border-hairline rounded-2xl p-10 text-center space-y-3">
            <RefreshCw className="w-6 h-6 text-primary animate-spin mx-auto" />
            <p className="text-sm font-bold text-muted">A carregar mapa e lições do Firestore...</p>
          </div>
        ) : activeTab === 'map' ? (
          <AdminMapEditor
            course={course}
            dirty={courseDirty}
            saving={saving}
            onChangeCourse={handleChangeCourse}
            onSaveStructure={handleSaveStructure}
            onSelectLesson={(lessonId) => {
              setSelectedLessonId(lessonId);
              setActiveTab('lessons');
            }}
            onCreateLesson={(chapterId, unitId) => void handleCreateLesson(chapterId, unitId)}
            onDeleteLesson={handleDeleteLesson}
            onResetCourse={handleResetCourse}
          />
        ) : (
          <AdminLessonEditor
            course={course}
            selectedLessonId={selectedLessonId}
            saving={saving}
            onSelectLessonId={setSelectedLessonId}
            onSaveLesson={handleSaveLesson}
            onDeleteLesson={handleDeleteLesson}
            onCreateNewLesson={(chapterId, unitId) => void handleCreateLesson(chapterId, unitId)}
          />
        )}
      </main>
    </div>
  );
}
