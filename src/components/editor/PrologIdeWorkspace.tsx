import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Code2, FolderOpen, Terminal } from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { Button } from '@/src/components/ui/Button';
import {
  hasDuplicateName,
  validateFileName,
  validateFolderName,
} from '@/src/lib/editor/workspaceModel';
import { sharedSwiplEngine, type PrologSourceFile } from '@/src/lib/editor/swiplRuntime';
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';
import type { EditorFile, EditorFolder } from '@/src/types/domain';
import { PrologExplorerPane } from './PrologExplorerPane';
import { PrologCodePane } from './PrologCodePane';
import { PrologConsolePane, type ConsoleEntry } from './PrologConsolePane';

type MobileTab = 'files' | 'code' | 'console';

type DialogState =
  | null
  | { type: 'new_file'; folderId: string }
  | { type: 'rename_file'; fileId: string; currentName: string; folderId: string }
  | { type: 'delete_file'; fileId: string; currentName: string }
  | { type: 'new_folder' }
  | { type: 'rename_folder'; folderId: string; currentName: string }
  | { type: 'delete_folder'; folderId: string; currentName: string; fileCount: number };

export interface PrologIdeWorkspaceProps {
  mode: 'guest' | 'workspace';
  folders: EditorFolder[];
  files: EditorFile[];
  activeFileId: string | null;
  activeContent: string;
  saveStatus: 'saved' | 'saving' | 'dirty' | 'local';
  compilerSettings: CompilerSettings;
  settingsSaveStatus: 'saved' | 'saving' | 'local';
  onPatchCompilerSettings: (patch: Partial<CompilerSettings>) => void;
  onResetCompilerSettings: () => void;
  onSelectFile: (fileId: string) => void;
  onChangeContent: (fileId: string, nextContent: string) => void;
  onCreateFile: (folderId: string, name: string) => Promise<void> | void;
  onRenameFile: (fileId: string, nextName: string) => Promise<void> | void;
  onDeleteFile: (fileId: string) => Promise<void> | void;
  onCreateFolder?: (name: string) => Promise<void> | void;
  onRenameFolder?: (folderId: string, nextName: string) => Promise<void> | void;
  onDeleteFolder?: (folderId: string) => Promise<void> | void;
}

function nextEntryId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function PrologIdeWorkspace({
  mode,
  folders,
  files,
  activeFileId,
  activeContent,
  saveStatus,
  compilerSettings,
  settingsSaveStatus,
  onPatchCompilerSettings,
  onResetCompilerSettings,
  onSelectFile,
  onChangeContent,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: PrologIdeWorkspaceProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('code');
  const [engineState, setEngineState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    sharedSwiplEngine.isReady() ? 'ready' : 'idle'
  );
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isConsulting, setIsConsulting] = useState(false);
  const [isRunningQuery, setIsRunningQuery] = useState(false);
  const [hasMoreSolutions, setHasMoreSolutions] = useState(false);
  const [consultedSignature, setConsultedSignature] = useState<string | null>(null);
  const [entries, setEntries] = useState<ConsoleEntry[]>([]);
  const [queryInput, setQueryInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogInput, setDialogInput] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogSubmitting, setDialogSubmitting] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sharedSwiplEngine.closeActiveQuery();
    };
  }, []);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? null,
    [files, activeFileId]
  );

  const activeFolder = useMemo(
    () => (activeFile ? folders.find((d) => d.id === activeFile.folderId) ?? null : null),
    [folders, activeFile]
  );

  const workspaceSources = useMemo(
    () =>
      files
        .filter((f) => !activeFolder || f.folderId === activeFolder.id)
        .map((f) => (f.id === activeFileId ? activeContent : f.content)),
    [files, activeFolder, activeFileId, activeContent]
  );

  const currentFileSignature = useMemo(() => {
    if (!activeFile) return null;
    if (compilerSettings.consultEntireFolder && activeFolder) {
      const siblingSig = files
        .filter((f) => f.folderId === activeFolder.id)
        .map((f) => `${f.id}:${f.name}:${f.id === activeFileId ? activeContent : f.content}`)
        .join('|');
      return `folder:${activeFolder.id}:${siblingSig}`;
    }
    return `${activeFile.id}:${activeFile.name}:${activeContent}`;
  }, [compilerSettings.consultEntireFolder, activeFile, activeFolder, files, activeFileId, activeContent]);

  const appendEntries = useCallback((next: Omit<ConsoleEntry, 'id'>[]) => {
    if (next.length === 0) return;
    setEntries((prev) => [
      ...prev.slice(-220),
      ...next.map((item) => ({ ...item, id: nextEntryId(item.kind) })),
    ]);
  }, []);

  const bootEngine = useCallback(async () => {
    if (sharedSwiplEngine.isReady()) {
      setEngineState('ready');
      setEngineError(null);
      return true;
    }
    setEngineState('loading');
    setEngineError(null);
    try {
      await sharedSwiplEngine.ensureReady();
      if (!mountedRef.current) return false;
      setEngineState('ready');
      return true;
    } catch (err) {
      if (!mountedRef.current) return false;
      setEngineState('error');
      setEngineError(
        err instanceof Error ? err.message : 'Falha ao iniciar o terminal Prolog.'
      );
      return false;
    }
  }, []);

  useEffect(() => {
    void bootEngine();
  }, [bootEngine]);

  useEffect(() => {
    void sharedSwiplEngine.applySettings(compilerSettings);
  }, [compilerSettings]);

  const consultCurrentContext = useCallback(
    async (announce = true) => {
      if (!activeFile) return true;
      const ready = await bootEngine();
      if (!ready) return false;

      const sources: PrologSourceFile[] =
        compilerSettings.consultEntireFolder && activeFolder
          ? files
              .filter((f) => f.folderId === activeFolder.id)
              .map((f) => ({
                id: f.id,
                name: f.name,
                content: f.id === activeFileId ? activeContent : f.content,
              }))
          : [{ id: activeFile.id, name: activeFile.name, content: activeContent }];

      setIsConsulting(true);
      setHasMoreSolutions(false);
      if (compilerSettings.clearConsoleOnConsult) {
        setEntries([]);
      }
      try {
        await sharedSwiplEngine.applySettings(compilerSettings);
        const result = await sharedSwiplEngine.consultFiles(sources);
        if (!mountedRef.current) return false;

        const out: Omit<ConsoleEntry, 'id'>[] = [];
        for (const line of result.stdout) out.push({ kind: 'output', text: line });
        for (const line of result.stderr) out.push({ kind: 'error', text: line });

        if (result.ok) {
          setConsultedSignature(currentFileSignature);
          if (announce) {
            out.push({
              kind: 'info',
              text: `% ${result.consultedFiles.join(', ')} carregado.`,
            });
          }
        } else {
          out.push({
            kind: 'error',
            text: result.error ?? 'Erro ao carregar o ficheiro.',
          });
        }
        appendEntries(out);
        return result.ok;
      } finally {
        if (mountedRef.current) setIsConsulting(false);
      }
    },
    [
      compilerSettings,
      activeFile,
      activeFolder,
      activeFileId,
      activeContent,
      files,
      currentFileSignature,
      bootEngine,
      appendEntries,
    ]
  );

  const handleRunQuery = useCallback(
    async (override?: string) => {
      const raw = (override ?? queryInput).trim();
      if (!raw) return;

      const ready = await bootEngine();
      if (!ready) return;

      setMobileTab('console');
      setIsRunningQuery(true);
      setHasMoreSolutions(false);

      try {
        if (
          compilerSettings.autoConsultBeforeQuery &&
          activeFile &&
          consultedSignature !== currentFileSignature
        ) {
          const ok = await consultCurrentContext(true);
          if (!ok && mountedRef.current) {
            return;
          }
        }

        const displayQuery = raw.replace(/^\?-\s*/, '');
        appendEntries([{ kind: 'query', text: `?- ${displayQuery}` }]);
        setHistory((prev) => [raw, ...prev.filter((item) => item !== raw)].slice(0, 30));
        setHistoryIndex(-1);

        await sharedSwiplEngine.applySettings(compilerSettings);
        const result = await sharedSwiplEngine.runQuery(raw);
        if (!mountedRef.current) return;

        const out: Omit<ConsoleEntry, 'id'>[] = [];
        for (const line of result.stdout) out.push({ kind: 'output', text: line });
        for (const line of result.stderr) out.push({ kind: 'error', text: line });

        if (result.status === 'error') {
          out.push({ kind: 'error', text: result.error ?? 'Erro ao executar a consulta.' });
        } else if (result.status === 'false') {
          out.push({ kind: 'false', text: 'false.' });
        } else if (result.status === 'true') {
          out.push({ kind: 'true', text: result.hasMore ? 'true ;' : 'true.' });
        } else {
          out.push({
            kind: 'solution',
            text: `${result.bindingsText ?? 'true'}${result.hasMore ? ' ;' : '.'}`,
          });
        }

        if (compilerSettings.showTiming && typeof result.durationMs === 'number') {
          out.push({
            kind: 'info',
            text: `% ${result.durationMs.toFixed(1)} ms`,
          });
        }

        appendEntries(out);
        setHasMoreSolutions(result.hasMore);
      } finally {
        if (mountedRef.current) setIsRunningQuery(false);
      }
    },
    [
      queryInput,
      bootEngine,
      compilerSettings,
      activeFile,
      consultedSignature,
      currentFileSignature,
      consultCurrentContext,
      appendEntries,
    ]
  );

  const handleImportLocalFile = useCallback(
    async (fileName: string, content: string) => {
      const ready = await bootEngine();
      if (!ready) return;
      setMobileTab('console');
      setIsConsulting(true);
      try {
        await sharedSwiplEngine.applySettings(compilerSettings);
        const result = await sharedSwiplEngine.consultLocalFile(fileName, content);
        if (!mountedRef.current) return;
        const out: Omit<ConsoleEntry, 'id'>[] = [];
        for (const line of result.stdout) out.push({ kind: 'output', text: line });
        for (const line of result.stderr) out.push({ kind: 'error', text: line });
        if (result.ok) {
          out.push({ kind: 'info', text: `% Ficheiro local ${fileName} carregado no motor.` });
        } else {
          out.push({ kind: 'error', text: result.error ?? 'Erro ao carregar ficheiro local.' });
        }
        appendEntries(out);
      } finally {
        if (mountedRef.current) setIsConsulting(false);
      }
    },
    [bootEngine, compilerSettings, appendEntries]
  );

  const handleNextSolution = useCallback(() => {
    if (!sharedSwiplEngine.hasActiveQuery()) {
      setHasMoreSolutions(false);
      return;
    }
    const result = sharedSwiplEngine.nextSolution();
    const out: Omit<ConsoleEntry, 'id'>[] = [];
    for (const line of result.stdout) out.push({ kind: 'output', text: line });
    for (const line of result.stderr) out.push({ kind: 'error', text: line });

    if (result.status === 'error') {
      out.push({ kind: 'error', text: result.error ?? 'Erro ao procurar próxima solução.' });
    } else if (result.status === 'false') {
      out.push({ kind: 'false', text: 'false.' });
    } else if (result.status === 'true') {
      out.push({ kind: 'true', text: result.hasMore ? 'true ;' : 'true.' });
    } else {
      out.push({
        kind: 'solution',
        text: `${result.bindingsText ?? 'true'}${result.hasMore ? ' ;' : '.'}`,
      });
    }
    appendEntries(out);
    setHasMoreSolutions(result.hasMore);
  }, [appendEntries]);

  const handleAcceptAndCloseQuery = useCallback(() => {
    sharedSwiplEngine.closeActiveQuery();
    setHasMoreSolutions(false);
    appendEntries([{ kind: 'true', text: '.' }]);
  }, [appendEntries]);

  const handleRestartEngine = useCallback(async () => {
    setEngineState('loading');
    setHasMoreSolutions(false);
    setConsultedSignature(null);
    try {
      await sharedSwiplEngine.reset();
      if (!mountedRef.current) return;
      setEngineState('ready');
      setEngineError(null);
      appendEntries([{ kind: 'info', text: '% Terminal reiniciado.' }]);
    } catch (err) {
      if (!mountedRef.current) return;
      setEngineState('error');
      setEngineError(err instanceof Error ? err.message : 'Erro ao reiniciar o terminal.');
    }
  }, [appendEntries]);

  const handleHistoryNav = useCallback(
    (direction: 'up' | 'down') => {
      if (history.length === 0) return;
      if (direction === 'up') {
        const nextIdx = Math.min(history.length - 1, historyIndex + 1);
        setHistoryIndex(nextIdx);
        setQueryInput(history[nextIdx]);
      } else {
        const nextIdx = historyIndex - 1;
        if (nextIdx < 0) {
          setHistoryIndex(-1);
          setQueryInput('');
        } else {
          setHistoryIndex(nextIdx);
          setQueryInput(history[nextIdx]);
        }
      }
    },
    [history, historyIndex]
  );

  const openDialog = (next: DialogState, initial = '') => {
    setDialog(next);
    setDialogInput(initial);
    setDialogError(null);
  };

  const closeDialog = () => {
    if (dialogSubmitting) return;
    setDialog(null);
    setDialogError(null);
  };

  const handleDialogSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dialog) return;

    setDialogSubmitting(true);
    setDialogError(null);
    try {
      if (dialog.type === 'new_file') {
        const checked = validateFileName(dialogInput);
        if (!checked.ok) {
          setDialogError(checked.error);
          return;
        }
        const siblingNames = files
          .filter((f) => f.folderId === dialog.folderId)
          .map((f) => f.name);
        if (hasDuplicateName(siblingNames, checked.name)) {
          setDialogError('Já existe um ficheiro com esse nome aqui.');
          return;
        }
        await onCreateFile(dialog.folderId, checked.name);
        setMobileTab('code');
      } else if (dialog.type === 'rename_file') {
        const checked = validateFileName(dialogInput);
        if (!checked.ok) {
          setDialogError(checked.error);
          return;
        }
        const siblingNames = files
          .filter((f) => f.folderId === dialog.folderId)
          .map((f) => f.name);
        if (hasDuplicateName(siblingNames, checked.name, dialog.currentName)) {
          setDialogError('Já existe um ficheiro com esse nome aqui.');
          return;
        }
        await onRenameFile(dialog.fileId, checked.name);
      } else if (dialog.type === 'delete_file') {
        await onDeleteFile(dialog.fileId);
      } else if (dialog.type === 'new_folder' && onCreateFolder) {
        const checked = validateFolderName(dialogInput);
        if (!checked.ok) {
          setDialogError(checked.error);
          return;
        }
        if (hasDuplicateName(folders.map((f) => f.name), checked.name)) {
          setDialogError('Já existe uma pasta com esse nome.');
          return;
        }
        await onCreateFolder(checked.name);
      } else if (dialog.type === 'rename_folder' && onRenameFolder) {
        const checked = validateFolderName(dialogInput);
        if (!checked.ok) {
          setDialogError(checked.error);
          return;
        }
        if (hasDuplicateName(folders.map((f) => f.name), checked.name, dialog.currentName)) {
          setDialogError('Já existe uma pasta com esse nome.');
          return;
        }
        await onRenameFolder(dialog.folderId, checked.name);
      } else if (dialog.type === 'delete_folder' && onDeleteFolder) {
        await onDeleteFolder(dialog.folderId);
      }
      setDialog(null);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Ocorreu um erro. Tenta novamente.');
    } finally {
      setDialogSubmitting(false);
    }
  };

  const isBusy = isConsulting || isRunningQuery;

  const dialogTitle =
    dialog?.type === 'new_file'
      ? 'Novo ficheiro Prolog'
      : dialog?.type === 'rename_file'
        ? 'Renomear ficheiro'
        : dialog?.type === 'delete_file'
          ? 'Apagar ficheiro'
          : dialog?.type === 'new_folder'
            ? 'Nova pasta'
            : dialog?.type === 'rename_folder'
              ? 'Renomear pasta'
              : dialog?.type === 'delete_folder'
                ? 'Apagar pasta'
                : '';

  const isDeleteDialog = dialog?.type === 'delete_file' || dialog?.type === 'delete_folder';

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Mobile Tab Switcher */}
      <div
        role="tablist"
        aria-label="Painéis do editor"
        className="lg:hidden grid grid-cols-3 bg-[#252526] border-b border-[#2d2d2d] shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'files'}
          onClick={() => setMobileTab('files')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors border-b-2 ${
            mobileTab === 'files'
              ? 'text-white border-[#f97316] bg-[#1e1e1e]'
              : 'text-[#9a9a9a] border-transparent hover:text-white'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{mode === 'workspace' ? 'Pastas' : 'Ficheiros'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'code'}
          onClick={() => setMobileTab('code')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors border-b-2 ${
            mobileTab === 'code'
              ? 'text-white border-[#f97316] bg-[#1e1e1e]'
              : 'text-[#9a9a9a] border-transparent hover:text-white'
          }`}
        >
          <Code2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Código</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'console'}
          onClick={() => setMobileTab('console')}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors border-b-2 ${
            mobileTab === 'console'
              ? 'text-white border-[#f97316] bg-[#1e1e1e]'
              : 'text-[#9a9a9a] border-transparent hover:text-white'
          }`}
        >
          <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Console</span>
        </button>
      </div>

      {/* Unified Seamless VS Code Workbench Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1.25fr)_minmax(0,0.95fr)] bg-[#1e1e1e] overflow-hidden border-t lg:border border-[#2d2d2d] lg:rounded-xl shadow-soft">
        <div className={`${mobileTab === 'files' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <PrologExplorerPane
            mode={mode}
            folders={folders}
            files={files}
            activeFileId={activeFileId}
            onSelectFile={(fileId) => {
              onSelectFile(fileId);
              setMobileTab('code');
            }}
            onRequestNewFile={(folderId) => openDialog({ type: 'new_file', folderId }, '')}
            onRequestRenameFile={(fileId, currentName) => {
              const target = files.find((f) => f.id === fileId);
              openDialog(
                { type: 'rename_file', fileId, currentName, folderId: target?.folderId ?? '' },
                currentName
              );
            }}
            onRequestDeleteFile={(fileId, currentName) =>
              openDialog({ type: 'delete_file', fileId, currentName })
            }
            onRequestNewFolder={
              mode === 'workspace' && onCreateFolder
                ? () => openDialog({ type: 'new_folder' }, '')
                : undefined
            }
            onRequestRenameFolder={
              mode === 'workspace' && onRenameFolder
                ? (folderId, currentName) =>
                    openDialog({ type: 'rename_folder', folderId, currentName }, currentName)
                : undefined
            }
            onRequestDeleteFolder={
              mode === 'workspace' && onDeleteFolder
                ? (folderId, currentName) =>
                    openDialog({
                      type: 'delete_folder',
                      folderId,
                      currentName,
                      fileCount: files.filter((f) => f.folderId === folderId).length,
                    })
                : undefined
            }
          />
        </div>

        <div className={`${mobileTab === 'code' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <PrologCodePane
            fileName={activeFile?.name ?? null}
            folderName={mode === 'workspace' ? activeFolder?.name ?? null : null}
            content={activeContent}
            workspaceSources={workspaceSources}
            saveStatus={saveStatus}
            onChange={(next) => {
              if (activeFileId) onChangeContent(activeFileId, next);
            }}
            onConsultSilent={() => {
              setMobileTab('console');
              void consultCurrentContext(true);
            }}
          />
        </div>

        <div className={`${mobileTab === 'console' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <PrologConsolePane
            entries={entries}
            queryInput={queryInput}
            hasMoreSolutions={hasMoreSolutions}
            isBusy={isBusy}
            engineState={engineState}
            engineError={engineError}
            compilerSettings={compilerSettings}
            settingsSaveStatus={settingsSaveStatus}
            onPatchCompilerSettings={onPatchCompilerSettings}
            onResetCompilerSettings={onResetCompilerSettings}
            onImportLocalFile={(fileName, content) => void handleImportLocalFile(fileName, content)}
            onQueryInputChange={setQueryInput}
            onRunQuery={(override) => void handleRunQuery(override)}
            onNextSolution={handleNextSolution}
            onAcceptAndCloseQuery={handleAcceptAndCloseQuery}
            onClearConsole={() => {
              setEntries([]);
              setHasMoreSolutions(false);
            }}
            onRestartEngine={() => void handleRestartEngine()}
            onHistoryNav={handleHistoryNav}
          />
        </div>
      </div>

      {/* Create / Rename / Delete Modal */}
      <Modal open={dialog !== null} title={dialogTitle} onClose={closeDialog} maxWidthClass="max-w-sm">
        <form onSubmit={(e) => void handleDialogSubmit(e)} className="flex flex-col gap-4">
          {isDeleteDialog ? (
            <p className="text-sm font-medium text-muted leading-relaxed">
              {dialog?.type === 'delete_folder'
                ? `Tens a certeza que queres apagar a pasta "${dialog.currentName}"${
                    dialog.fileCount > 0
                      ? ` e os seus ${dialog.fileCount} ficheiro${dialog.fileCount === 1 ? '' : 's'}`
                      : ''
                  }?`
                : `Tens a certeza que queres apagar "${dialog?.currentName}"?`}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="editor-dialog-input" className="text-xs font-bold text-ink">
                {dialog?.type === 'new_folder' || dialog?.type === 'rename_folder'
                  ? 'Nome da pasta'
                  : 'Nome do ficheiro (.pl)'}
              </label>
              <input
                id="editor-dialog-input"
                type="text"
                autoFocus
                value={dialogInput}
                onChange={(e) => {
                  setDialogInput(e.target.value);
                  setDialogError(null);
                }}
                placeholder={
                  dialog?.type === 'new_folder' || dialog?.type === 'rename_folder'
                    ? 'Ex.: Ficha 1'
                    : 'Ex.: exercicio1.pl'
                }
                className="w-full rounded-2xl border border-border-hairline bg-surface-subtle px-4 py-2.5 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          )}

          {dialogError && (
            <p role="alert" className="text-xs font-bold text-rose-600">
              {dialogError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="surface" onClick={closeDialog} disabled={dialogSubmitting}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant={isDeleteDialog ? 'danger' : 'primary'}
              disabled={dialogSubmitting}
            >
              {dialogSubmitting
                ? 'A guardar...'
                : isDeleteDialog
                  ? 'Apagar'
                  : 'Confirmar'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
