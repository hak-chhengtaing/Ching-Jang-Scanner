import Dexie, { type EntityTable } from 'dexie';
import type {
  AppLanguage,
  DocumentFolder,
  SavedSignature,
  ScanDocument,
  ThemeMode,
} from '../types/scanner';
import { estimateDataUrlBytes } from './canvasEngine';

class ChingJangScannerDB extends Dexie {
  documents!: EntityTable<ScanDocument, 'id'>;
  folders!: EntityTable<DocumentFolder, 'id'>;
  signatures!: EntityTable<SavedSignature, 'id'>;

  constructor() {
    super('ChingJangScannerDB');
    this.version(1).stores({
      documents: 'id, name, folderId, createdAt, updatedAt',
      folders: 'id, name, createdAt',
      signatures: 'id, name, createdAt',
    });
  }
}

export const db = new ChingJangScannerDB();

const PREF_LANG_KEY = 'cj_scanner_lang';
const PREF_THEME_KEY = 'cj_scanner_theme';
const PREF_SEEDED_KEY = 'cj_scanner_seeded_v1';

export function loadLanguagePreference(): AppLanguage {
  try {
    const saved = localStorage.getItem(PREF_LANG_KEY);
    if (saved === 'km' || saved === 'en') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export function saveLanguagePreference(lang: AppLanguage): void {
  try {
    localStorage.setItem(PREF_LANG_KEY, lang);
  } catch {
    // Ignore
  }
}

export function loadThemePreference(): ThemeMode {
  try {
    const saved = localStorage.getItem(PREF_THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveThemePreference(theme: ThemeMode): void {
  try {
    localStorage.setItem(PREF_THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function wasSeeded(): boolean {
  try {
    return localStorage.getItem(PREF_SEEDED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSeeded(): void {
  try {
    localStorage.setItem(PREF_SEEDED_KEY, '1');
  } catch {
    // Ignore
  }
}

export function computeDocumentSizeBytes(doc: Pick<ScanDocument, 'pages'>): number {
  let total = 0;
  for (const p of doc.pages) {
    total += estimateDataUrlBytes(p.originalDataUrl);
    total += estimateDataUrlBytes(p.thumbnailDataUrl);
  }
  return total;
}

export async function saveDocument(doc: ScanDocument): Promise<void> {
  const updated: ScanDocument = {
    ...doc,
    sizeBytes: computeDocumentSizeBytes(doc),
    updatedAt: Date.now(),
  };
  await db.documents.put(updated);
}

export async function getAllDocuments(): Promise<ScanDocument[]> {
  return db.documents.orderBy('updatedAt').reverse().toArray();
}

export async function deleteDocument(id: string): Promise<void> {
  await db.documents.delete(id);
}

export async function getAllFolders(): Promise<DocumentFolder[]> {
  return db.folders.orderBy('createdAt').toArray();
}

export async function saveFolder(folder: DocumentFolder): Promise<void> {
  await db.folders.put(folder);
}

export async function deleteFolderAndUnfileDocs(folderId: string): Promise<void> {
  await db.transaction('rw', db.documents, db.folders, async () => {
    const docs = await db.documents.where('folderId').equals(folderId).toArray();
    for (const d of docs) {
      await db.documents.put({ ...d, folderId: null });
    }
    await db.folders.delete(folderId);
  });
}

export async function getAllSignatures(): Promise<SavedSignature[]> {
  return db.signatures.orderBy('createdAt').reverse().toArray();
}

export async function saveSignature(sig: SavedSignature): Promise<void> {
  await db.signatures.put(sig);
}

export async function deleteSignature(id: string): Promise<void> {
  await db.signatures.delete(id);
}

export interface StorageStats {
  dbBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  docCount: number;
  pageCount: number;
}

export async function getStorageStats(): Promise<StorageStats> {
  const docs = await db.documents.toArray();
  const dbBytes = docs.reduce((s, d) => s + (d.sizeBytes || computeDocumentSizeBytes(d)), 0);
  const pageCount = docs.reduce((s, d) => s + d.pages.length, 0);

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
      usageBytes = est.usage ?? null;
    }
  } catch {
    // Ignore estimate failure
  }

  return {
    dbBytes,
    quotaBytes,
    usageBytes,
    docCount: docs.length,
    pageCount,
  };
}

export interface BackupPayload {
  app: 'Ching Jang Scanner';
  version: 1;
  exportedAt: string;
  folders: DocumentFolder[];
  documents: ScanDocument[];
  signatures: SavedSignature[];
}

export async function buildBackupJson(): Promise<string> {
  const [folders, documents, signatures] = await Promise.all([
    db.folders.toArray(),
    db.documents.toArray(),
    db.signatures.toArray(),
  ]);

  const payload: BackupPayload = {
    app: 'Ching Jang Scanner',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    documents,
    signatures,
  };

  return JSON.stringify(payload);
}

export async function restoreBackupJson(jsonText: string): Promise<{
  documents: number;
  folders: number;
  signatures: number;
}> {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  if (
    parsed.app !== 'Ching Jang Scanner' ||
    !Array.isArray(parsed.documents) ||
    !Array.isArray(parsed.folders)
  ) {
    throw new Error('Invalid backup structure');
  }

  const docs = parsed.documents;
  const folders = parsed.folders;
  const sigs = Array.isArray(parsed.signatures) ? parsed.signatures : [];

  await db.transaction('rw', db.documents, db.folders, db.signatures, async () => {
    await db.folders.bulkPut(folders);
    await db.documents.bulkPut(docs);
    if (sigs.length > 0) {
      await db.signatures.bulkPut(sigs);
    }
  });

  return {
    documents: docs.length,
    folders: folders.length,
    signatures: sigs.length,
  };
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.documents, db.folders, db.signatures, async () => {
    await db.documents.clear();
    await db.folders.clear();
    await db.signatures.clear();
  });
  markSeeded();
}
