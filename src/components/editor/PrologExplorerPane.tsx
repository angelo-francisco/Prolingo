import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { EditorFile, EditorFolder } from '@/src/types/domain';

export interface PrologExplorerPaneProps {
  mode: 'guest' | 'workspace';
  folders: EditorFolder[];
  files: Array<Pick<EditorFile, 'id' | 'folderId' | 'name'>>;
  activeFileId: string | null;
  onSelectFile: (fileId: string) => void;
  onRequestNewFile: (folderId: string) => void;
  onRequestRenameFile: (fileId: string, currentName: string) => void;
  onRequestDeleteFile: (fileId: string, currentName: string) => void;
  onRequestNewFolder?: () => void;
  onRequestRenameFolder?: (folderId: string, currentName: string) => void;
  onRequestDeleteFolder?: (folderId: string, currentName: string) => void;
}

export function PrologExplorerPane({
  mode,
  folders,
  files,
  activeFileId,
  onSelectFile,
  onRequestNewFile,
  onRequestRenameFile,
  onRequestDeleteFile,
  onRequestNewFolder,
  onRequestRenameFolder,
  onRequestDeleteFolder,
}: PrologExplorerPaneProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const toggleFolder = (folderId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  if (mode === 'guest') {
    const guestFolderId = folders[0]?.id ?? 'guest';
    return (
      <aside
        aria-label="Ficheiros do editor"
        className="bg-[#252526] text-[#cccccc] flex flex-col flex-1 min-h-[calc(100dvh-11rem)] lg:min-h-0 lg:h-full overflow-hidden border-r border-[#2d2d2d] select-none"
      >
        <div className="h-9 px-3 flex items-center justify-between gap-2 border-b border-[#2d2d2d] shrink-0">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#bbbbbb]">
            Explorador
          </h2>
          <button
            type="button"
            onClick={() => onRequestNewFile(guestFolderId)}
            aria-label="Novo ficheiro"
            title="Novo ficheiro"
            className="w-6 h-6 rounded hover:bg-[#37373d] text-[#c5c5c5] hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316]"
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto py-1">
          <div className="px-3 py-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#cccccc]">
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#c5c5c5]" aria-hidden="true" />
            <span className="truncate">Ficheiros</span>
          </div>

          {files.length === 0 ? (
            <p className="text-xs text-[#858585] text-center py-6 px-3">
              Sem ficheiros. Cria um ficheiro .pl.
            </p>
          ) : (
            files.map((file) => {
              const isActive = file.id === activeFileId;
              return (
                <div
                  key={file.id}
                  className={`group flex items-center gap-1 pl-5 pr-1.5 h-7 transition-colors ${
                    isActive
                      ? 'bg-[#37373d] text-white'
                      : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFile(file.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left h-full focus-visible:outline-none"
                  >
                    <FileCode2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#f97316]' : 'text-[#519aba]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-code text-[13px] truncate">{file.name}</span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onRequestRenameFile(file.id, file.name)}
                      aria-label={`Renomear ${file.name}`}
                      className="w-5 h-5 rounded text-[#a0a0a0] hover:text-white hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteFile(file.id, file.name)}
                      aria-label={`Apagar ${file.name}`}
                      className="w-5 h-5 rounded text-[#a0a0a0] hover:text-[#f48771] hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Pastas e ficheiros do projeto"
      className="bg-[#252526] text-[#cccccc] flex flex-col flex-1 min-h-[calc(100dvh-11rem)] lg:min-h-0 lg:h-full overflow-hidden border-r border-[#2d2d2d] select-none"
    >
      <div className="h-9 px-3 flex items-center justify-between gap-2 border-b border-[#2d2d2d] shrink-0">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#bbbbbb]">
          Explorador
        </h2>
        {onRequestNewFolder && (
          <button
            type="button"
            onClick={onRequestNewFolder}
            aria-label="Nova pasta"
            title="Nova pasta"
            className="w-6 h-6 rounded hover:bg-[#37373d] text-[#c5c5c5] hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316]"
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto py-1">
        {folders.length === 0 ? (
          <p className="text-xs text-[#858585] text-center py-6 px-3">
            Cria a tua primeira pasta para organizar os exercícios.
          </p>
        ) : (
          folders.map((folder) => {
            const isCollapsed = collapsedIds.has(folder.id);
            const folderFiles = files.filter((f) => f.folderId === folder.id);
            return (
              <div key={folder.id}>
                <div className="group flex items-center gap-1 pl-2 pr-1.5 h-7 hover:bg-[#2a2d2e] transition-colors">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleFolder(folder.id)}
                    className="flex-1 min-w-0 flex items-center gap-1.5 text-left h-full focus-visible:outline-none"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-[#c5c5c5] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-[#c5c5c5] shrink-0" aria-hidden="true" />
                    )}
                    {isCollapsed ? (
                      <Folder className="w-3.5 h-3.5 text-[#dcb67a] shrink-0" aria-hidden="true" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5 text-[#dcb67a] shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-[13px] font-medium text-[#e0e0e0] truncate">
                      {folder.name}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onRequestNewFile(folder.id)}
                      aria-label={`Novo ficheiro em ${folder.name}`}
                      title={`Novo ficheiro em ${folder.name}`}
                      className="w-5 h-5 rounded text-[#a0a0a0] hover:text-white hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                    >
                      <FilePlus2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                    {onRequestRenameFolder && (
                      <button
                        type="button"
                        onClick={() => onRequestRenameFolder(folder.id, folder.name)}
                        aria-label={`Renomear pasta ${folder.name}`}
                        title={`Renomear pasta ${folder.name}`}
                        className="w-5 h-5 rounded text-[#a0a0a0] hover:text-white hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                    {onRequestDeleteFolder && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteFolder(folder.id, folder.name)}
                        aria-label={`Apagar pasta ${folder.name}`}
                        title={`Apagar pasta ${folder.name}`}
                        className="w-5 h-5 rounded text-[#a0a0a0] hover:text-[#f48771] hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {!isCollapsed && (
                  <div>
                    {folderFiles.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => onRequestNewFile(folder.id)}
                        className="w-full text-left pl-8 pr-2 h-6 text-[11px] text-[#858585] hover:text-[#cccccc] hover:bg-[#2a2d2e] transition-colors"
                      >
                        + Adicionar ficheiro .pl
                      </button>
                    ) : (
                      folderFiles.map((file) => {
                        const isActive = file.id === activeFileId;
                        return (
                          <div
                            key={file.id}
                            className={`group flex items-center gap-1 pl-7 pr-1.5 h-7 transition-colors ${
                              isActive
                                ? 'bg-[#37373d] text-white'
                                : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectFile(file.id)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left h-full focus-visible:outline-none"
                            >
                              <FileCode2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? 'text-[#f97316]' : 'text-[#519aba]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="font-code text-[13px] truncate">{file.name}</span>
                            </button>
                            <div className="flex items-center gap-0.5 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => onRequestRenameFile(file.id, file.name)}
                                aria-label={`Renomear ${file.name}`}
                                className="w-5 h-5 rounded text-[#a0a0a0] hover:text-white hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteFile(file.id, file.name)}
                                aria-label={`Apagar ${file.name}`}
                                className="w-5 h-5 rounded text-[#a0a0a0] hover:text-[#f48771] hover:bg-[#454545] flex items-center justify-center focus-visible:outline-none"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
