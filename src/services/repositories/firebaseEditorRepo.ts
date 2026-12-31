import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  EDITOR_LIMITS,
  STARTER_EMPTY_FILE_TEMPLATE,
  STARTER_FAMILIA_CODE,
  STARTER_LISTAS_CODE,
  hasDuplicateName,
  validateFileName,
  validateFolderName,
} from '@/src/lib/editor/workspaceModel';
import {
  DEFAULT_COMPILER_SETTINGS,
  sanitizeCompilerSettings,
  type CompilerSettings,
} from '@/src/lib/editor/compilerSettings';
import { OperationType, auth, db, handleFirestoreError } from '@/src/services/firebase';
import type { EditorFile, EditorFolder } from '@/src/types/domain';
import type { EditorRepository } from './interfaces';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sessão expirada. Inicia sessão novamente.');
  }
  return uid;
}

function generateId(prefix: 'fld' | 'fil'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function toIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

async function listFolders(uid: string): Promise<EditorFolder[]> {
  const path = `users/${uid}/editor_folders`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'editor_folders'), where('userId', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          id: String(raw.folderId ?? d.id),
          name: String(raw.name ?? ''),
          order: typeof raw.order === 'number' ? raw.order : 0,
          createdAt: toIso(raw.createdAt),
          updatedAt: toIso(raw.updatedAt ?? raw.createdAt),
        };
      })
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function listFiles(uid: string): Promise<EditorFile[]> {
  const path = `users/${uid}/editor_files`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'editor_files'), where('userId', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          id: String(raw.fileId ?? d.id),
          folderId: String(raw.folderId ?? ''),
          name: String(raw.name ?? ''),
          content: typeof raw.content === 'string' ? raw.content : '',
          createdAt: toIso(raw.createdAt),
          updatedAt: toIso(raw.updatedAt ?? raw.createdAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function createFirebaseEditorRepository(): EditorRepository {
  return {
    async getWorkspace() {
      const uid = requireUid();
      const [folders, files] = await Promise.all([listFolders(uid), listFiles(uid)]);
      if (folders.length > 0) {
        return { folders, files };
      }

      const nowIso = new Date().toISOString();
      const folderId = 'fld_exemplos';
      try {
        await setDoc(doc(db, 'users', uid, 'editor_folders', folderId), {
          folderId,
          userId: uid,
          name: 'Exemplos',
          order: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${uid}/editor_folders/${folderId}`);
      }

      const starters: EditorFile[] = [
        {
          id: 'fil_familia',
          folderId,
          name: 'familia.pl',
          content: STARTER_FAMILIA_CODE,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: 'fil_listas',
          folderId,
          name: 'listas.pl',
          content: STARTER_LISTAS_CODE,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ];

      try {
        const batch = writeBatch(db);
        for (const f of starters) {
          batch.set(doc(db, 'users', uid, 'editor_files', f.id), {
            fileId: f.id,
            userId: uid,
            folderId: f.folderId,
            name: f.name,
            content: f.content,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/editor_files`);
      }

      return {
        folders: [
          {
            id: folderId,
            name: 'Exemplos',
            order: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ],
        files: starters,
      };
    },

    async createFolder(rawName: string) {
      const checked = validateFolderName(rawName);
      if (!checked.ok) throw new Error(checked.error);
      const uid = requireUid();
      const existing = await listFolders(uid);
      if (existing.length >= EDITOR_LIMITS.maxFoldersPerUser) {
        throw new Error('Atingiste o limite máximo de pastas.');
      }
      if (hasDuplicateName(existing.map((f) => f.name), checked.name)) {
        throw new Error('Já existe uma pasta com esse nome.');
      }
      const folderId = generateId('fld');
      const nextOrder = existing.reduce((m, f) => Math.max(m, f.order), -1) + 1;
      const nowIso = new Date().toISOString();
      try {
        await setDoc(doc(db, 'users', uid, 'editor_folders', folderId), {
          folderId,
          userId: uid,
          name: checked.name,
          order: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${uid}/editor_folders/${folderId}`);
      }
      return {
        id: folderId,
        name: checked.name,
        order: nextOrder,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    },

    async renameFolder(folderId: string, rawName: string) {
      const checked = validateFolderName(rawName);
      if (!checked.ok) throw new Error(checked.error);
      const uid = requireUid();
      const existing = await listFolders(uid);
      const target = existing.find((f) => f.id === folderId);
      if (!target) throw new Error('Pasta não encontrada.');
      if (hasDuplicateName(existing.map((f) => f.name), checked.name, target.name)) {
        throw new Error('Já existe uma pasta com esse nome.');
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'editor_folders', folderId), {
          name: checked.name,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/editor_folders/${folderId}`);
      }
      return { ...target, name: checked.name, updatedAt: new Date().toISOString() };
    },

    async deleteFolder(folderId: string) {
      const uid = requireUid();
      const files = await listFiles(uid);
      const folderFiles = files.filter((f) => f.folderId === folderId);
      try {
        const batch = writeBatch(db);
        for (const f of folderFiles) {
          batch.delete(doc(db, 'users', uid, 'editor_files', f.id));
        }
        batch.delete(doc(db, 'users', uid, 'editor_folders', folderId));
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/editor_folders/${folderId}`);
      }
      return {
        deletedFolderId: folderId,
        deletedFileIds: folderFiles.map((f) => f.id),
      };
    },

    async createFile({ folderId, name, content }) {
      const checked = validateFileName(name);
      if (!checked.ok) throw new Error(checked.error);
      const uid = requireUid();
      const [folderSnap, existingFiles] = await Promise.all([
        getDoc(doc(db, 'users', uid, 'editor_folders', folderId)),
        listFiles(uid),
      ]);
      if (!folderSnap.exists()) throw new Error('Pasta de destino não encontrada.');
      if (existingFiles.length >= EDITOR_LIMITS.maxFilesPerUser) {
        throw new Error('Atingiste o limite máximo de ficheiros.');
      }
      const siblings = existingFiles.filter((f) => f.folderId === folderId).map((f) => f.name);
      if (hasDuplicateName(siblings, checked.name)) {
        throw new Error('Já existe um ficheiro com esse nome nesta pasta.');
      }
      const fileId = generateId('fil');
      const finalContent = (content ?? STARTER_EMPTY_FILE_TEMPLATE(checked.name)).slice(
        0,
        EDITOR_LIMITS.maxFileContentLength
      );
      const nowIso = new Date().toISOString();
      try {
        await setDoc(doc(db, 'users', uid, 'editor_files', fileId), {
          fileId,
          userId: uid,
          folderId,
          name: checked.name,
          content: finalContent,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${uid}/editor_files/${fileId}`);
      }
      return {
        id: fileId,
        folderId,
        name: checked.name,
        content: finalContent,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    },

    async updateFile(fileId, payload) {
      const uid = requireUid();
      const existingFiles = await listFiles(uid);
      const target = existingFiles.find((f) => f.id === fileId);
      if (!target) throw new Error('Ficheiro não encontrado.');

      const nextFolderId = payload.folderId ?? target.folderId;
      let nextName = target.name;
      if (payload.name !== undefined) {
        const checked = validateFileName(payload.name);
        if (!checked.ok) throw new Error(checked.error);
        nextName = checked.name;
      }
      if (nextName !== target.name || nextFolderId !== target.folderId) {
        const siblings = existingFiles
          .filter((f) => f.folderId === nextFolderId && f.id !== fileId)
          .map((f) => f.name);
        if (hasDuplicateName(siblings, nextName)) {
          throw new Error('Já existe um ficheiro com esse nome nesta pasta.');
        }
      }
      const nextContent =
        payload.content !== undefined
          ? payload.content.slice(0, EDITOR_LIMITS.maxFileContentLength)
          : target.content;

      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (payload.folderId !== undefined) patch.folderId = nextFolderId;
      if (payload.name !== undefined) patch.name = nextName;
      if (payload.content !== undefined) patch.content = nextContent;

      try {
        await updateDoc(doc(db, 'users', uid, 'editor_files', fileId), patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/editor_files/${fileId}`);
      }

      return {
        ...target,
        folderId: nextFolderId,
        name: nextName,
        content: nextContent,
        updatedAt: new Date().toISOString(),
      };
    },

    async deleteFile(fileId) {
      const uid = requireUid();
      try {
        await deleteDoc(doc(db, 'users', uid, 'editor_files', fileId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/editor_files/${fileId}`);
      }
      return { deletedFileId: fileId };
    },

    async getCompilerSettings(): Promise<CompilerSettings> {
      const uid = requireUid();
      const path = `users/${uid}/editor_settings/compiler`;
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'editor_settings', 'compiler'));
        if (!snap.exists()) {
          return { ...DEFAULT_COMPILER_SETTINGS };
        }
        return sanitizeCompilerSettings(snap.data());
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    },

    async updateCompilerSettings(settings: CompilerSettings): Promise<CompilerSettings> {
      const uid = requireUid();
      const clean = sanitizeCompilerSettings(settings);
      const path = `users/${uid}/editor_settings/compiler`;
      try {
        await setDoc(doc(db, 'users', uid, 'editor_settings', 'compiler'), {
          settingId: 'compiler',
          userId: uid,
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      return clean;
    },
  };
}
