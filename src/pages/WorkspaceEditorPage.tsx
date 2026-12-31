import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PrologIdeWorkspace } from '@/src/components/editor/PrologIdeWorkspace';
import {
  useCreateEditorFileMutation,
  useCreateEditorFolderMutation,
  useDeleteEditorFileMutation,
  useDeleteEditorFolderMutation,
  useEditorCompilerSettings,
  useEditorWorkspace,
  useRenameEditorFolderMutation,
  useUpdateEditorCompilerSettingsMutation,
  useUpdateEditorFileMutation,
} from '@/src/hooks/queries';
import {
  DEFAULT_COMPILER_SETTINGS,
  loadLocalCompilerSettings,
  saveLocalCompilerSettings,
  type CompilerSettings,
} from '@/src/lib/editor/compilerSettings';
import { useUiStore } from '@/src/stores/uiStore';

const AUTOSAVE_DEBOUNCE_MS = 1200;

export function WorkspaceEditorPage() {
  const showToast = useUiStore((s) => s.showToast);
  const { data: workspace, isLoading, isError, error, refetch } = useEditorWorkspace();
  const { data: remoteCompilerSettings } = useEditorCompilerSettings();

  const createFolderMut = useCreateEditorFolderMutation();
  const renameFolderMut = useRenameEditorFolderMutation();
  const deleteFolderMut = useDeleteEditorFolderMutation();
  const createFileMut = useCreateEditorFileMutation();
  const updateFileMut = useUpdateEditorFileMutation();
  const deleteFileMut = useDeleteEditorFileMutation();
  const updateSettingsMut = useUpdateEditorCompilerSettingsMutation();

  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dirtyFileIds, setDirtyFileIds] = useState<Set<string>>(() => new Set());
  const [savingFileIds, setSavingFileIds] = useState<Set<string>>(() => new Set());
  const [compilerSettings, setCompilerSettings] = useState<CompilerSettings>(() =>
    loadLocalCompilerSettings(typeof window !== 'undefined' ? window.localStorage : null)
  );
  const [settingsSaving, setSettingsSaving] = useState(false);

  useEffect(() => {
    if (!remoteCompilerSettings) return;
    setCompilerSettings(remoteCompilerSettings);
    saveLocalCompilerSettings(
      typeof window !== 'undefined' ? window.localStorage : null,
      remoteCompilerSettings
    );
  }, [remoteCompilerSettings]);

  const settingsRef = useRef<CompilerSettings>(compilerSettings);
  useEffect(() => {
    settingsRef.current = compilerSettings;
  }, [compilerSettings]);

  const handlePatchCompilerSettings = useCallback(
    (patch: Partial<CompilerSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setCompilerSettings(next);
      saveLocalCompilerSettings(typeof window !== 'undefined' ? window.localStorage : null, next);
      setSettingsSaving(true);
      updateSettingsMut
        .mutateAsync(next)
        .catch((err) => {
          showToast(
            err instanceof Error
              ? err.message
              : 'Não foi possível guardar as configurações na nuvem.',
            'error'
          );
        })
        .finally(() => {
          setSettingsSaving(false);
        });
    },
    [updateSettingsMut, showToast]
  );

  const handleResetCompilerSettings = useCallback(() => {
    handlePatchCompilerSettings({ ...DEFAULT_COMPILER_SETTINGS });
    showToast('Configurações do compilador repostas.', 'default');
  }, [handlePatchCompilerSettings, showToast]);

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const folders = useMemo(() => workspace?.folders ?? [], [workspace]);
  const files = useMemo(() => workspace?.files ?? [], [workspace]);

  // Select first available file when workspace loads or active file disappears.
  useEffect(() => {
    if (files.length === 0) {
      setActiveFileId(null);
      return;
    }
    if (!activeFileId || !files.some((f) => f.id === activeFileId)) {
      setActiveFileId(files[0].id);
    }
  }, [files, activeFileId]);

  const flushTimersRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const timers = saveTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const persistFileContent = useCallback(
    async (fileId: string, content: string) => {
      setSavingFileIds((prev) => new Set(prev).add(fileId));
      try {
        await updateFileMut.mutateAsync({ fileId, payload: { content } });
        setDirtyFileIds((prev) => {
          const next = new Set(prev);
          if (flushTimersRef.current.get(fileId) === content) {
            next.delete(fileId);
            flushTimersRef.current.delete(fileId);
          }
          return next;
        });
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Não foi possível guardar o ficheiro na nuvem.',
          'error'
        );
      } finally {
        setSavingFileIds((prev) => {
          const next = new Set(prev);
          next.delete(fileId);
          return next;
        });
      }
    },
    [updateFileMut, showToast]
  );

  const handleChangeContent = useCallback(
    (fileId: string, nextContent: string) => {
      setDrafts((prev) => ({ ...prev, [fileId]: nextContent }));
      flushTimersRef.current.set(fileId, nextContent);
      setDirtyFileIds((prev) => new Set(prev).add(fileId));

      const existingTimer = saveTimersRef.current.get(fileId);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(() => {
        saveTimersRef.current.delete(fileId);
        void persistFileContent(fileId, nextContent);
      }, AUTOSAVE_DEBOUNCE_MS);
      saveTimersRef.current.set(fileId, timer);
    },
    [persistFileContent]
  );

  const activeFile = files.find((f) => f.id === activeFileId) ?? null;
  const activeContent = activeFile
    ? drafts[activeFile.id] ?? activeFile.content
    : '';

  const saveStatus: 'saved' | 'saving' | 'dirty' = activeFile
    ? savingFileIds.has(activeFile.id)
      ? 'saving'
      : dirtyFileIds.has(activeFile.id)
        ? 'dirty'
        : 'saved'
    : 'saved';

  const mergedFiles = useMemo(
    () =>
      files.map((f) => (drafts[f.id] !== undefined ? { ...f, content: drafts[f.id] } : f)),
    [files, drafts]
  );

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-muted">
        <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-bold">A carregar as tuas pastas Prolog...</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-lg mx-auto px-6 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Não foi possível carregar o editor
        </h1>
        <p className="text-sm font-medium text-muted">
          {error instanceof Error ? error.message : 'Verifica a tua ligação e tenta novamente.'}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="btn-tactile-primary bg-primary hover:bg-primary-hover text-white font-display font-semibold text-sm px-6 py-2.5 rounded-2xl"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 px-0 sm:px-4 pt-3 pb-0 lg:h-screen lg:pb-3 min-h-[calc(100vh-5rem)] lg:min-h-0">
      <div className="flex items-end justify-between gap-3 shrink-0 px-4 sm:px-0">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-ink leading-tight">
            Editor Prolog
          </h1>
          <p className="hidden sm:block text-xs font-medium text-muted">
            Organiza os teus ficheiros em pastas e testa consultas diretamente no console.
          </p>
        </div>
      </div>

      <PrologIdeWorkspace
        mode="workspace"
        folders={folders}
        files={mergedFiles}
        activeFileId={activeFile?.id ?? null}
        activeContent={activeContent}
        saveStatus={saveStatus}
        compilerSettings={compilerSettings}
        settingsSaveStatus={settingsSaving ? 'saving' : 'saved'}
        onPatchCompilerSettings={handlePatchCompilerSettings}
        onResetCompilerSettings={handleResetCompilerSettings}
        onSelectFile={setActiveFileId}
        onChangeContent={handleChangeContent}
        onCreateFile={async (folderId, name) => {
          const created = await createFileMut.mutateAsync({ folderId, name });
          setActiveFileId(created.id);
          showToast(`Ficheiro ${created.name} criado.`, 'success');
        }}
        onRenameFile={async (fileId, name) => {
          const updated = await updateFileMut.mutateAsync({ fileId, payload: { name } });
          showToast(`Renomeado para ${updated.name}.`, 'success');
        }}
        onDeleteFile={async (fileId) => {
          const existingTimer = saveTimersRef.current.get(fileId);
          if (existingTimer) {
            clearTimeout(existingTimer);
            saveTimersRef.current.delete(fileId);
          }
          await deleteFileMut.mutateAsync(fileId);
          setDrafts((prev) => {
            const next = { ...prev };
            delete next[fileId];
            return next;
          });
          setDirtyFileIds((prev) => {
            const next = new Set(prev);
            next.delete(fileId);
            return next;
          });
          showToast('Ficheiro apagado.', 'default');
        }}
        onCreateFolder={async (name) => {
          await createFolderMut.mutateAsync(name);
          showToast(`Pasta "${name}" criada.`, 'success');
        }}
        onRenameFolder={async (folderId, name) => {
          await renameFolderMut.mutateAsync({ folderId, name });
          showToast(`Pasta renomeada para "${name}".`, 'success');
        }}
        onDeleteFolder={async (folderId) => {
          const res = await deleteFolderMut.mutateAsync(folderId);
          for (const fId of res.deletedFileIds) {
            const existingTimer = saveTimersRef.current.get(fId);
            if (existingTimer) {
              clearTimeout(existingTimer);
              saveTimersRef.current.delete(fId);
            }
          }
          setDrafts((prev) => {
            const next = { ...prev };
            for (const fId of res.deletedFileIds) delete next[fId];
            return next;
          });
          showToast('Pasta apagada.', 'default');
        }}
      />
    </div>
  );
}
