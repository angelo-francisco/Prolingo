import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  EDITOR_LIMITS,
  STARTER_EMPTY_FILE_TEMPLATE,
  STARTER_FAMILIA_CODE,
  STARTER_LISTAS_CODE,
  hasDuplicateName,
  validateFileName,
  validateFolderName,
} from '../src/lib/editor/workspaceModel.ts';
import {
  DEFAULT_COMPILER_SETTINGS,
  sanitizeCompilerSettings,
} from '../src/lib/editor/compilerSettings.ts';
import type { EditorFile, EditorFolder } from '../src/types/domain.ts';
import { isValidId, type AuthedRequest } from './auth.ts';
import { FirestoreRestError, fsCommit, fsGetDoc, fsRunQuery } from './firestoreRest.ts';

export const editorRouter = Router();

interface StoredEditorFolder {
  folderId: string;
  userId: string;
  name: string;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

interface StoredEditorFile {
  fileId: string;
  userId: string;
  folderId: string;
  name: string;
  content: string;
  createdAt?: string;
  updatedAt?: string;
}

const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(EDITOR_LIMITS.maxFolderNameLength),
});

const renameFolderSchema = z.object({
  name: z.string().trim().min(1).max(EDITOR_LIMITS.maxFolderNameLength),
});

const createFileSchema = z.object({
  folderId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(EDITOR_LIMITS.maxFileNameLength),
  content: z.string().max(EDITOR_LIMITS.maxFileContentLength).optional(),
});

const updateFileSchema = z.object({
  folderId: z.string().trim().min(1).max(128).optional(),
  name: z.string().trim().min(1).max(EDITOR_LIMITS.maxFileNameLength).optional(),
  content: z.string().max(EDITOR_LIMITS.maxFileContentLength).optional(),
});

const compilerSettingsSchema = z.object({
  allowLocalFileLoad: z.boolean(),
  allowFileWrite: z.boolean(),
  allowDynamicDb: z.boolean(),
  allowExternalLibraries: z.boolean(),
  strictIso: z.boolean(),
  allowOptimise: z.boolean(),
  quietMode: z.boolean(),
  doubleQuotes: z.enum(['string', 'chars', 'codes']),
  unknownPredicate: z.enum(['error', 'fail', 'warning']),
  occursCheck: z.enum(['false', 'true', 'error']),
  answerDepth: z.enum(['10', '30', 'unlimited']),
  singletonWarnings: z.boolean(),
  discontiguousWarnings: z.boolean(),
  consultEntireFolder: z.boolean(),
  autoConsultBeforeQuery: z.boolean(),
  clearConsoleOnConsult: z.boolean(),
  showTiming: z.boolean(),
});

function genId(prefix: 'fld' | 'fil'): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function toFolderDto(doc: StoredEditorFolder): EditorFolder {
  const now = new Date().toISOString();
  return {
    id: doc.folderId,
    name: doc.name,
    order: typeof doc.order === 'number' ? doc.order : 0,
    createdAt: doc.createdAt ?? now,
    updatedAt: doc.updatedAt ?? doc.createdAt ?? now,
  };
}

function toFileDto(doc: StoredEditorFile): EditorFile {
  const now = new Date().toISOString();
  return {
    id: doc.fileId,
    folderId: doc.folderId,
    name: doc.name,
    content: typeof doc.content === 'string' ? doc.content : '',
    createdAt: doc.createdAt ?? now,
    updatedAt: doc.updatedAt ?? doc.createdAt ?? now,
  };
}

function handleError(res: Response, error: unknown): void {
  if (error instanceof FirestoreRestError) {
    const status = error.status === 403 ? 403 : error.status === 404 ? 404 : 502;
    res.status(status).json({ error: 'Não foi possível comunicar com a base de dados.' });
    return;
  }
  console.error('Editor API error:', error instanceof Error ? error.message : String(error));
  res.status(500).json({ error: 'Erro interno no editor.' });
}

async function listUserFolders(uid: string, idToken: string): Promise<StoredEditorFolder[]> {
  const docs = await fsRunQuery<StoredEditorFolder>({
    parentPath: `users/${uid}`,
    collectionId: 'editor_folders',
    whereField: 'userId',
    whereValue: uid,
    limit: 100,
    idToken,
  });
  return docs.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
}

async function listUserFiles(uid: string, idToken: string): Promise<StoredEditorFile[]> {
  const docs = await fsRunQuery<StoredEditorFile>({
    parentPath: `users/${uid}`,
    collectionId: 'editor_files',
    whereField: 'userId',
    whereValue: uid,
    limit: 100,
    idToken,
  });
  return docs.sort((a, b) => a.name.localeCompare(b.name));
}

async function seedDefaultWorkspaceIfEmpty(
  uid: string,
  idToken: string
): Promise<{ folders: StoredEditorFolder[]; files: StoredEditorFile[] }> {
  const [folders, files] = await Promise.all([
    listUserFolders(uid, idToken),
    listUserFiles(uid, idToken),
  ]);

  if (folders.length > 0) {
    return { folders, files };
  }

  const nowIso = new Date().toISOString();
  const folderId = 'fld_exemplos';
  const starterFolder: StoredEditorFolder = {
    folderId,
    userId: uid,
    name: 'Exemplos',
    order: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Create folder first so Firestore exists() check on files passes cleanly.
  await fsCommit(
    [
      {
        docPath: `users/${uid}/editor_folders/${folderId}`,
        mode: 'set',
        data: {
          folderId,
          userId: uid,
          name: starterFolder.name,
          order: starterFolder.order,
        },
        serverTimestamps: ['createdAt', 'updatedAt'],
      },
    ],
    idToken
  );

  const f1: StoredEditorFile = {
    fileId: 'fil_familia',
    userId: uid,
    folderId,
    name: 'familia.pl',
    content: STARTER_FAMILIA_CODE,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const f2: StoredEditorFile = {
    fileId: 'fil_listas',
    userId: uid,
    folderId,
    name: 'listas.pl',
    content: STARTER_LISTAS_CODE,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await fsCommit(
    [f1, f2].map((f) => ({
      docPath: `users/${uid}/editor_files/${f.fileId}`,
      mode: 'set' as const,
      data: {
        fileId: f.fileId,
        userId: uid,
        folderId: f.folderId,
        name: f.name,
        content: f.content,
      },
      serverTimestamps: ['createdAt', 'updatedAt'],
    })),
    idToken
  );

  return { folders: [starterFolder], files: [f1, f2] };
}

editorRouter.get('/workspace', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const { folders, files } = await seedDefaultWorkspaceIfEmpty(uid, idToken);
    res.json({
      folders: folders.map(toFolderDto),
      files: files.map(toFileDto),
    });
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.post('/folders', async (req: AuthedRequest, res) => {
  const parsed = createFolderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Nome de pasta inválido.' });
    return;
  }
  const checked = validateFolderName(parsed.data.name);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const existing = await listUserFolders(uid, idToken);
    if (existing.length >= EDITOR_LIMITS.maxFoldersPerUser) {
      res.status(400).json({ error: 'Atingiste o limite máximo de pastas.' });
      return;
    }
    if (
      hasDuplicateName(
        existing.map((f) => f.name),
        checked.name
      )
    ) {
      res.status(409).json({ error: 'Já existe uma pasta com esse nome.' });
      return;
    }

    const folderId = genId('fld');
    const nextOrder = existing.reduce((max, f) => Math.max(max, f.order ?? 0), -1) + 1;
    const nowIso = new Date().toISOString();

    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_folders/${folderId}`,
          mode: 'set',
          data: {
            folderId,
            userId: uid,
            name: checked.name,
            order: nextOrder,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
        },
      ],
      idToken
    );

    res.status(201).json(
      toFolderDto({
        folderId,
        userId: uid,
        name: checked.name,
        order: nextOrder,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
    );
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.patch('/folders/:folderId', async (req: AuthedRequest, res) => {
  const folderId = String(req.params.folderId ?? '');
  if (!isValidId(folderId)) {
    res.status(400).json({ error: 'Identificador de pasta inválido.' });
    return;
  }
  const parsed = renameFolderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Nome de pasta inválido.' });
    return;
  }
  const checked = validateFolderName(parsed.data.name);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const existing = await listUserFolders(uid, idToken);
    const target = existing.find((f) => f.folderId === folderId);
    if (!target) {
      res.status(404).json({ error: 'Pasta não encontrada.' });
      return;
    }
    if (
      hasDuplicateName(
        existing.map((f) => f.name),
        checked.name,
        target.name
      )
    ) {
      res.status(409).json({ error: 'Já existe uma pasta com esse nome.' });
      return;
    }

    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_folders/${folderId}`,
          mode: 'update',
          data: {
            name: checked.name,
          },
          updateMask: ['name'],
          serverTimestamps: ['updatedAt'],
        },
      ],
      idToken
    );

    res.json(
      toFolderDto({
        ...target,
        name: checked.name,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.delete('/folders/:folderId', async (req: AuthedRequest, res) => {
  const folderId = String(req.params.folderId ?? '');
  if (!isValidId(folderId)) {
    res.status(400).json({ error: 'Identificador de pasta inválido.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [folder, files] = await Promise.all([
      fsGetDoc<StoredEditorFolder>(`users/${uid}/editor_folders/${folderId}`, idToken),
      listUserFiles(uid, idToken),
    ]);
    if (!folder) {
      res.status(404).json({ error: 'Pasta não encontrada.' });
      return;
    }

    const folderFiles = files.filter((f) => f.folderId === folderId);
    const writes = [
      ...folderFiles.map((f) => ({
        docPath: `users/${uid}/editor_files/${f.fileId}`,
        mode: 'delete' as const,
        data: {},
      })),
      {
        docPath: `users/${uid}/editor_folders/${folderId}`,
        mode: 'delete' as const,
        data: {},
      },
    ];

    await fsCommit(writes, idToken);
    res.json({
      deletedFolderId: folderId,
      deletedFileIds: folderFiles.map((f) => f.fileId),
    });
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.post('/files', async (req: AuthedRequest, res) => {
  const parsed = createFileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do ficheiro inválidos.' });
    return;
  }
  if (!isValidId(parsed.data.folderId)) {
    res.status(400).json({ error: 'Pasta inválida.' });
    return;
  }
  const checked = validateFileName(parsed.data.name);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [folder, existingFiles] = await Promise.all([
      fsGetDoc<StoredEditorFolder>(
        `users/${uid}/editor_folders/${parsed.data.folderId}`,
        idToken
      ),
      listUserFiles(uid, idToken),
    ]);
    if (!folder) {
      res.status(404).json({ error: 'Pasta de destino não encontrada.' });
      return;
    }
    if (existingFiles.length >= EDITOR_LIMITS.maxFilesPerUser) {
      res.status(400).json({ error: 'Atingiste o limite máximo de ficheiros.' });
      return;
    }
    const siblingNames = existingFiles
      .filter((f) => f.folderId === parsed.data.folderId)
      .map((f) => f.name);
    if (hasDuplicateName(siblingNames, checked.name)) {
      res.status(409).json({ error: 'Já existe um ficheiro com esse nome nesta pasta.' });
      return;
    }

    const fileId = genId('fil');
    const content =
      parsed.data.content !== undefined
        ? parsed.data.content
        : STARTER_EMPTY_FILE_TEMPLATE(checked.name);
    const nowIso = new Date().toISOString();

    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_files/${fileId}`,
          mode: 'set',
          data: {
            fileId,
            userId: uid,
            folderId: parsed.data.folderId,
            name: checked.name,
            content,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
        },
      ],
      idToken
    );

    res.status(201).json(
      toFileDto({
        fileId,
        userId: uid,
        folderId: parsed.data.folderId,
        name: checked.name,
        content,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
    );
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.patch('/files/:fileId', async (req: AuthedRequest, res) => {
  const fileId = String(req.params.fileId ?? '');
  if (!isValidId(fileId)) {
    res.status(400).json({ error: 'Identificador de ficheiro inválido.' });
    return;
  }
  const parsed = updateFileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados de atualização inválidos.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const allFiles = await listUserFiles(uid, idToken);
    const target = allFiles.find((f) => f.fileId === fileId);
    if (!target) {
      res.status(404).json({ error: 'Ficheiro não encontrado.' });
      return;
    }

    const nextFolderId = parsed.data.folderId ?? target.folderId;
    if (!isValidId(nextFolderId)) {
      res.status(400).json({ error: 'Pasta de destino inválida.' });
      return;
    }
    if (nextFolderId !== target.folderId) {
      const folder = await fsGetDoc<StoredEditorFolder>(
        `users/${uid}/editor_folders/${nextFolderId}`,
        idToken
      );
      if (!folder) {
        res.status(404).json({ error: 'Pasta de destino não encontrada.' });
        return;
      }
    }

    let nextName = target.name;
    if (parsed.data.name !== undefined) {
      const checked = validateFileName(parsed.data.name);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      nextName = checked.name;
    }

    if (nextName !== target.name || nextFolderId !== target.folderId) {
      const siblingNames = allFiles
        .filter((f) => f.folderId === nextFolderId && f.fileId !== fileId)
        .map((f) => f.name);
      if (hasDuplicateName(siblingNames, nextName)) {
        res.status(409).json({ error: 'Já existe um ficheiro com esse nome nesta pasta.' });
        return;
      }
    }

    const nextContent =
      parsed.data.content !== undefined ? parsed.data.content : target.content;

    const data: Record<string, unknown> = {};
    const updateMask: string[] = [];
    if (parsed.data.folderId !== undefined) {
      data.folderId = nextFolderId;
      updateMask.push('folderId');
    }
    if (parsed.data.name !== undefined) {
      data.name = nextName;
      updateMask.push('name');
    }
    if (parsed.data.content !== undefined) {
      data.content = nextContent;
      updateMask.push('content');
    }

    if (updateMask.length === 0) {
      res.json(toFileDto(target));
      return;
    }

    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_files/${fileId}`,
          mode: 'update',
          data,
          updateMask,
          serverTimestamps: ['updatedAt'],
        },
      ],
      idToken
    );

    res.json(
      toFileDto({
        ...target,
        folderId: nextFolderId,
        name: nextName,
        content: nextContent,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.delete('/files/:fileId', async (req: AuthedRequest, res) => {
  const fileId = String(req.params.fileId ?? '');
  if (!isValidId(fileId)) {
    res.status(400).json({ error: 'Identificador de ficheiro inválido.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const existing = await fsGetDoc<StoredEditorFile>(
      `users/${uid}/editor_files/${fileId}`,
      idToken
    );
    if (!existing) {
      res.status(404).json({ error: 'Ficheiro não encontrado.' });
      return;
    }

    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_files/${fileId}`,
          mode: 'delete',
          data: {},
        },
      ],
      idToken
    );

    res.json({ deletedFileId: fileId });
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.get('/settings', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const doc = await fsGetDoc<Record<string, unknown>>(
      `users/${uid}/editor_settings/compiler`,
      idToken
    );
    if (!doc) {
      res.json({ ...DEFAULT_COMPILER_SETTINGS });
      return;
    }
    res.json(sanitizeCompilerSettings(doc));
  } catch (error) {
    handleError(res, error);
  }
});

editorRouter.patch('/settings', async (req: AuthedRequest, res) => {
  const parsed = compilerSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Configurações do compilador inválidas.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const clean = sanitizeCompilerSettings(parsed.data);
    await fsCommit(
      [
        {
          docPath: `users/${uid}/editor_settings/compiler`,
          mode: 'set',
          data: {
            settingId: 'compiler',
            userId: uid,
            ...clean,
          },
          serverTimestamps: ['updatedAt'],
        },
      ],
      idToken
    );
    res.json(clean);
  } catch (error) {
    handleError(res, error);
  }
});
