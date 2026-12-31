import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FolderTree } from 'lucide-react';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { PrologIdeWorkspace } from '@/src/components/editor/PrologIdeWorkspace';
import { APP_CONFIG } from '@/src/config/env';
import { ROUTES } from '@/src/types/navigation';
import {
  EDITOR_LIMITS,
  STARTER_EMPTY_FILE_TEMPLATE,
  generateLocalId,
  loadGuestEditorState,
  saveGuestEditorState,
  type GuestEditorState,
} from '@/src/lib/editor/workspaceModel';
import {
  DEFAULT_COMPILER_SETTINGS,
  loadLocalCompilerSettings,
  saveLocalCompilerSettings,
  type CompilerSettings,
} from '@/src/lib/editor/compilerSettings';
import { useUiStore } from '@/src/stores/uiStore';
import type { EditorFile, EditorFolder } from '@/src/types/domain';

const GUEST_VIRTUAL_FOLDER: EditorFolder = {
  id: 'guest-root',
  name: 'Ficheiros',
  order: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function GuestEditorPage() {
  const showToast = useUiStore((s) => s.showToast);
  const [state, setState] = useState<GuestEditorState>(() =>
    loadGuestEditorState(typeof window !== 'undefined' ? window.localStorage : null)
  );
  const [compilerSettings, setCompilerSettings] = useState<CompilerSettings>(() =>
    loadLocalCompilerSettings(typeof window !== 'undefined' ? window.localStorage : null)
  );

  useEffect(() => {
    saveGuestEditorState(typeof window !== 'undefined' ? window.localStorage : null, state);
  }, [state]);

  useEffect(() => {
    saveLocalCompilerSettings(
      typeof window !== 'undefined' ? window.localStorage : null,
      compilerSettings
    );
  }, [compilerSettings]);

  const editorFiles: EditorFile[] = useMemo(
    () =>
      state.files.map((f) => ({
        id: f.id,
        folderId: GUEST_VIRTUAL_FOLDER.id,
        name: f.name,
        content: f.content,
        createdAt: f.updatedAt,
        updatedAt: f.updatedAt,
      })),
    [state.files]
  );

  const activeFile = editorFiles.find((f) => f.id === state.activeFileId) ?? editorFiles[0] ?? null;

  const handleCreateFile = useCallback(
    (_folderId: string, name: string) => {
      if (state.files.length >= EDITOR_LIMITS.maxFilesGuest) {
        throw new Error(`Limite de ${EDITOR_LIMITS.maxFilesGuest} ficheiros atingido neste modo.`);
      }
      const now = new Date().toISOString();
      const id = generateLocalId('guest');
      setState((prev) => ({
        files: [
          ...prev.files,
          { id, name, content: STARTER_EMPTY_FILE_TEMPLATE(name), updatedAt: now },
        ],
        activeFileId: id,
      }));
      showToast(`Ficheiro ${name} criado.`, 'success');
    },
    [state.files.length, showToast]
  );

  const handleRenameFile = useCallback(
    (fileId: string, nextName: string) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => (f.id === fileId ? { ...f, name: nextName, updatedAt: now } : f)),
      }));
      showToast(`Renomeado para ${nextName}.`, 'success');
    },
    [showToast]
  );

  const handleDeleteFile = useCallback(
    (fileId: string) => {
      setState((prev) => {
        const remaining = prev.files.filter((f) => f.id !== fileId);
        return {
          files: remaining,
          activeFileId:
            prev.activeFileId === fileId ? remaining[0]?.id ?? '' : prev.activeFileId,
        };
      });
      showToast('Ficheiro apagado.', 'default');
    },
    [showToast]
  );

  const handleChangeContent = useCallback((fileId: string, nextContent: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      files: prev.files.map((f) =>
        f.id === fileId
          ? { ...f, content: nextContent.slice(0, EDITOR_LIMITS.maxFileContentLength), updatedAt: now }
          : f
      ),
    }));
  }, []);

  return (
    <div className="min-h-screen lg:h-screen bg-ground text-ink flex flex-col">
      <header className="w-full shrink-0 bg-surface/90 backdrop-blur-md border-b border-border-hairline px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={ROUTES.home}
            aria-label="Voltar ao início"
            className="w-9 h-9 rounded-xl bg-surface-subtle hover:bg-primary-soft text-muted hover:text-primary flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <OwlMascot size="sm" />
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold text-ink leading-tight truncate">
              Editor Prolog <span className="text-primary font-semibold hidden sm:inline">· {APP_CONFIG.appName}</span>
            </h1>
            <p className="hidden sm:block text-[11px] font-semibold text-muted truncate">
              Guardado automaticamente neste navegador
            </p>
          </div>
        </div>

        <Link
          to={ROUTES.login}
          className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-xs sm:text-sm px-4 py-2 rounded-2xl whitespace-nowrap shrink-0 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          <FolderTree className="w-4 h-4 hidden sm:inline shrink-0" aria-hidden="true" />
          <span className="sm:hidden">Entrar</span>
          <span className="hidden sm:inline">Entrar para usar pastas</span>
        </Link>
      </header>

      <main className="flex-1 min-h-0 flex flex-col p-0 lg:p-3">
        <PrologIdeWorkspace
          mode="guest"
          folders={[GUEST_VIRTUAL_FOLDER]}
          files={editorFiles}
          activeFileId={activeFile?.id ?? null}
          activeContent={activeFile?.content ?? ''}
          saveStatus="local"
          compilerSettings={compilerSettings}
          settingsSaveStatus="local"
          onPatchCompilerSettings={(patch) =>
            setCompilerSettings((prev) => ({ ...prev, ...patch }))
          }
          onResetCompilerSettings={() => {
            setCompilerSettings({ ...DEFAULT_COMPILER_SETTINGS });
            showToast('Configurações do compilador repostas.', 'default');
          }}
          onSelectFile={(fileId) => setState((prev) => ({ ...prev, activeFileId: fileId }))}
          onChangeContent={handleChangeContent}
          onCreateFile={handleCreateFile}
          onRenameFile={handleRenameFile}
          onDeleteFile={handleDeleteFile}
        />
      </main>
    </div>
  );
}
