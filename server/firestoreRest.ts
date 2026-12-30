import { getFirebaseConfig } from './firebaseConfig.ts';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

export interface CommitWrite {
  docPath: string;
  data: Record<string, unknown>;
  serverTimestamps?: string[];
  updateMask?: string[];
  mode: 'set' | 'update' | 'delete';
}

function getBaseUrls() {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}`;
  return {
    root,
    docNamePrefix: `projects/${projectId}/databases/${firestoreDatabaseId}/documents`,
  };
}

function assertSafeDocPath(docPath: string): string {
  const cleaned = docPath.replace(/^\/+|\/+$/g, '');
  const segments = cleaned.split('/');
  if (segments.length === 0 || segments.some((s) => !/^[a-zA-Z0-9_-]{1,128}$/.test(s))) {
    throw new Error('Caminho de documento inválido.');
  }
  return segments.join('/');
}

function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => encodeValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function decodeValue(value: FirestoreValue): unknown {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('stringValue' in value) return value.stringValue;
  if ('arrayValue' in value) {
    return (value.arrayValue.values ?? []).map((v) => decodeValue(v));
  }
  if ('mapValue' in value) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value.mapValue.fields ?? {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return null;
}

function encodeFields(data: Record<string, unknown>, omitKeys: Set<string>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined || omitKeys.has(key)) continue;
    fields[key] = encodeValue(val);
  }
  return fields;
}

function decodeDocument(doc: FirestoreDocument): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeValue(v);
  }
  if (doc.name) {
    const parts = doc.name.split('/');
    out._docId = parts[parts.length - 1];
  }
  return out;
}

export class FirestoreRestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function fsGetDoc<T = Record<string, unknown>>(
  docPath: string,
  idToken: string
): Promise<T | null> {
  const safePath = assertSafeDocPath(docPath);
  const { root } = getBaseUrls();
  const res = await fetch(`${root}/documents/${safePath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    throw new FirestoreRestError(res.status, text || 'Erro ao ler documento.');
  }

  const doc = (await res.json()) as FirestoreDocument;
  return decodeDocument(doc) as T;
}

export async function fsCommit(writes: CommitWrite[], idToken: string): Promise<void> {
  if (writes.length === 0) return;
  const { root, docNamePrefix } = getBaseUrls();

  const bodyWrites = writes.map((w) => {
    const safePath = assertSafeDocPath(w.docPath);
    const fullName = `${docNamePrefix}/${safePath}`;

    if (w.mode === 'delete') {
      return { delete: fullName };
    }

    const serverKeys = new Set(w.serverTimestamps ?? []);
    const fields = encodeFields(w.data, serverKeys);
    const updateTransforms = (w.serverTimestamps ?? []).map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));

    const writeObj: Record<string, unknown> = {
      update: {
        name: fullName,
        fields,
      },
    };

    if (w.mode === 'update') {
      const maskPaths = (w.updateMask ?? []).filter((fp) => !serverKeys.has(fp));
      if (maskPaths.length === 0) {
        throw new Error('Máscara de atualização obrigatória para operações update.');
      }
      writeObj.updateMask = {
        fieldPaths: maskPaths,
      };
    }

    if (updateTransforms.length > 0) {
      writeObj.updateTransforms = updateTransforms;
    }

    return writeObj;
  });

  const res = await fetch(`${root}/documents:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: bodyWrites }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new FirestoreRestError(res.status, text || 'Erro ao gravar no Firestore.');
  }
}

export async function fsRunQuery<T = Record<string, unknown>>(params: {
  parentPath?: string;
  collectionId: string;
  whereField?: string;
  whereValue?: string;
  orderByField?: string;
  orderByDirection?: 'ASCENDING' | 'DESCENDING';
  limit: number;
  idToken: string;
}): Promise<T[]> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(params.collectionId)) {
    throw new Error('Nome de coleção inválido.');
  }
  const { root } = getBaseUrls();
  const safeParent = params.parentPath ? `/${assertSafeDocPath(params.parentPath)}` : '';
  const url = `${root}/documents${safeParent}:runQuery`;

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: params.collectionId }],
    limit: Math.min(100, Math.max(1, Math.floor(params.limit))),
  };

  if (params.whereField && params.whereValue !== undefined) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: params.whereField },
        op: 'EQUAL',
        value: encodeValue(params.whereValue),
      },
    };
  }

  if (params.orderByField) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: params.orderByField },
        direction: params.orderByDirection ?? 'DESCENDING',
      },
    ];
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new FirestoreRestError(res.status, text || 'Erro ao consultar o Firestore.');
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
  const results: T[] = [];
  for (const row of rows) {
    if (row.document) {
      results.push(decodeDocument(row.document) as T);
    }
  }
  return results;
}

export async function fsListCollection<T = Record<string, unknown>>(
  collectionId: string,
  idToken: string,
  pageSize = 100
): Promise<T[]> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(collectionId)) {
    throw new Error('Nome de coleção inválido.');
  }
  const { root } = getBaseUrls();
  const safeSize = Math.min(200, Math.max(1, Math.floor(pageSize)));
  const url = `${root}/documents/${encodeURIComponent(collectionId)}?pageSize=${safeSize}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (res.status === 404) return [];
  if (!res.ok) {
    const text = await res.text();
    throw new FirestoreRestError(res.status, text || 'Erro ao listar coleção no Firestore.');
  }

  const body = (await res.json()) as { documents?: FirestoreDocument[] };
  return (body.documents ?? []).map((doc) => decodeDocument(doc) as T);
}
