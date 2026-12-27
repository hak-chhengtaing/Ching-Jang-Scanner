import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Copy,
  FileDown,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  MoreVertical,
  Pencil,
  Search,
  SortAsc,
  SortDesc,
  Trash2,
  Upload,
} from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import type {
  DocumentFolder,
  ScanDocument,
  SortDirection,
  SortField,
} from '../types/scanner';
import { formatBytes } from '../utils/pdfUtils';
import { BrandLogo } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';

interface DashboardViewProps {
  t: TranslationDict;
  documents: ScanDocument[];
  folders: DocumentFolder[];
  selectedFolderId: string | 'all' | 'unfiled';
  onSelectFolder: (folderId: string | 'all' | 'unfiled') => void;
  onOpenScanner: (tab: 'camera' | 'upload') => void;
  onQuickUploadImages: (files: File[]) => void;
  onQuickImportPdf: (file: File) => void;
  onOpenDocument: (docId: string) => void;
  onRenameDocument: (docId: string, newName: string) => void;
  onDuplicateDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  onMoveDocument: (docId: string, folderId: string | null) => void;
  onExportDocumentPdf: (doc: ScanDocument) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
}

export function DashboardView({
  t,
  documents,
  folders,
  selectedFolderId,
  onSelectFolder,
  onOpenScanner,
  onQuickUploadImages,
  onQuickImportPdf,
  onOpenDocument,
  onRenameDocument,
  onDuplicateDocument,
  onDeleteDocument,
  onMoveDocument,
  onExportDocumentPdf,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [isDragging, setIsDragging] = useState(false);

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderVal, setRenameFolderVal] = useState('');

  const [activeMenuDocId, setActiveMenuDocId] = useState<string | null>(null);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDocVal, setRenameDocVal] = useState('');
  const [movingDocId, setMovingDocId] = useState<string | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<ScanDocument | null>(null);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<DocumentFolder | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = documents.filter((doc) => {
      if (selectedFolderId === 'unfiled' && doc.folderId !== null) return false;
      if (selectedFolderId !== 'all' && selectedFolderId !== 'unfiled' && doc.folderId !== selectedFolderId) {
        return false;
      }
      if (q && !doc.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortField === 'createdAt') {
        cmp = a.createdAt - b.createdAt;
      } else {
        cmp = a.updatedAt - b.updatedAt;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [documents, selectedFolderId, searchQuery, sortField, sortDir]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (pdf) {
      onQuickImportPdf(pdf);
      return;
    }
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (imgs.length > 0) {
      onQuickUploadImages(imgs);
    }
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleRenameDocSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingDocId && renameDocVal.trim()) {
      onRenameDocument(renamingDocId, renameDocVal.trim());
    }
    setRenamingDocId(null);
  };

  const formatDate = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  const activeFolderLabel =
    selectedFolderId === 'all'
      ? t.dashboard.allFiles
      : selectedFolderId === 'unfiled'
        ? t.dashboard.unfiled
        : folders.find((f) => f.id === selectedFolderId)?.name ?? t.dashboard.allFiles;

  return (
    <div
      className="relative flex-1 overflow-y-auto cj-scroll"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
      onClick={() => setActiveMenuDocId(null)}
    >
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) onQuickUploadImages(files);
          e.target.value = '';
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onQuickImportPdf(file);
          e.target.value = '';
        }}
      />

      {isDragging && (
        <div className="absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/90 dark:bg-blue-950/85 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="text-center px-6">
            <Upload className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
            <p className="mt-3 text-base font-semibold text-blue-900 dark:text-blue-100">
              {t.dashboard.dropHint}
            </p>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {/* Page Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo
              size="sm"
              alt={t.brand.officialAlt}
              className="w-10 h-10 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="cj-page-title font-bold text-slate-950 dark:text-white truncate">
                {activeFolderLabel}
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredDocs.length}{' '}
                {filteredDocs.length === 1
                  ? t.dashboard.documentCountOne
                  : t.dashboard.documentCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenScanner('camera')}
              className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t.dashboard.cameraScanner}</span>
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-3.5 text-sm font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>{t.dashboard.uploadImages}</span>
            </button>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-3.5 text-sm font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>{t.dashboard.importPdf}</span>
            </button>
          </div>
        </div>

        {/* Folders Strip */}
        <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1 cj-scroll">
          <button
            type="button"
            onClick={() => onSelectFolder('all')}
            className={`min-h-10 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedFolderId === 'all'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.dashboard.allFiles}
          </button>
          <button
            type="button"
            onClick={() => onSelectFolder('unfiled')}
            className={`min-h-10 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedFolderId === 'unfiled'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.dashboard.unfiled}
          </button>
          {folders.map((folder) => {
            const isSelected = selectedFolderId === folder.id;
            if (renamingFolderId === folder.id) {
              return (
                <form
                  key={folder.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameFolderVal.trim()) onRenameFolder(folder.id, renameFolderVal.trim());
                    setRenamingFolderId(null);
                  }}
                  className="flex items-center gap-1 shrink-0"
                >
                  <input
                    autoFocus
                    type="text"
                    value={renameFolderVal}
                    onChange={(e) => setRenameFolderVal(e.target.value)}
                    onBlur={() => setRenamingFolderId(null)}
                    className="w-36 px-2.5 py-1 text-sm rounded-lg border border-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </form>
              );
            }
            return (
              <div key={folder.id} className="inline-flex items-center shrink-0 group">
                <button
                  type="button"
                  onClick={() => onSelectFolder(folder.id)}
                  className={`inline-flex min-h-10 items-center gap-1.5 px-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <span>{folder.name}</span>
                </button>
                {isSelected && (
                  <div className="ml-1 inline-flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setRenameFolderVal(folder.name);
                      }}
                      title={t.dashboard.renameFolder}
                      aria-label={t.dashboard.renameFolder}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFolder(folder)}
                      title={t.dashboard.deleteFolder}
                      aria-label={t.dashboard.deleteFolder}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {creatingFolder ? (
            <form onSubmit={handleCreateFolderSubmit} className="flex items-center gap-1.5 shrink-0">
              <input
                autoFocus
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={t.dashboard.folderNamePlaceholder}
                className="w-40 px-2.5 py-1.5 text-sm rounded-lg border border-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
              >
                {t.common.create}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }}
                className="px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
              >
                {t.common.cancel}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingFolder(true)}
              className="inline-flex min-h-10 items-center gap-1.5 px-3 text-sm font-medium rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-4 h-4 shrink-0" />
              <span>{t.dashboard.newFolder}</span>
            </button>
          )}
        </div>

        {/* Search & Sort Toolbar */}
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.dashboard.searchPlaceholder}
              aria-label={t.common.search}
              className="min-h-11 w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 sm:ml-auto">
            <label htmlFor="cj-sort-select" className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.dashboard.sortBy}
            </label>
            <select
              id="cj-sort-select"
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              className="min-h-11 px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            >
              <option value="updatedAt">{t.dashboard.sortModified}</option>
              <option value="createdAt">{t.dashboard.sortCreated}</option>
              <option value="name">{t.dashboard.sortName}</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={sortDir === 'asc' ? 'Ascending' : 'Descending'}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {sortDir === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Document Grid or Empty State */}
        {filteredDocs.length === 0 ? (
          <div className="mt-16 text-center max-w-md mx-auto">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <FileText className="w-7 h-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {searchQuery ? t.common.noResults : t.dashboard.emptyTitle}
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {selectedFolderId !== 'all' && !searchQuery
                ? t.dashboard.emptyFolderDesc
                : t.dashboard.emptyDesc}
            </p>
            {!searchQuery && (
              <div className="mt-6 flex items-center justify-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenScanner('camera')}
                  className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t.dashboard.newScan}</span>
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.dashboard.uploadImages}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
            {filteredDocs.map((doc) => {
              const cover = doc.pages[0]?.thumbnailDataUrl;
              const folderName = doc.folderId
                ? folders.find((f) => f.id === doc.folderId)?.name
                : null;
              const menuOpen = activeMenuDocId === doc.id;

              return (
                <article
                  key={doc.id}
                  className="group relative flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc.id)}
                    aria-label={`${doc.name} (${doc.pages.length} ${doc.pages.length === 1 ? t.common.page : t.common.pages})`}
                    className="relative aspect-[3/4] w-full overflow-hidden rounded-t-[11px] bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={doc.name}
                        loading="lazy"
                        className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <FileText className="w-8 h-8" />
                      </div>
                    )}
                  </button>

                  <div className="p-3 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="block w-full text-left text-sm font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                      >
                        {doc.name}
                      </button>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        <span>
                          {doc.pages.length} {doc.pages.length === 1 ? t.common.page : t.common.pages}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatDate(doc.updatedAt)}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500 tabular-nums truncate">
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        {folderName && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{folderName}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={`More actions for ${doc.name}`}
                        onClick={() => setActiveMenuDocId(menuOpen ? null : doc.id)}
                        className="flex h-10 w-10 -mr-1.5 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {menuOpen && (
                        <div className="absolute right-0 bottom-full mb-1 w-48 z-30 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 text-sm">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingDocId(doc.id);
                              setRenameDocVal(doc.name);
                              setActiveMenuDocId(null);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-4 h-4 text-slate-400" />
                            <span>{t.common.rename}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMovingDocId(doc.id);
                              setActiveMenuDocId(null);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <FolderInput className="w-4 h-4 text-slate-400" />
                            <span>{t.dashboard.moveToFolder}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDuplicateDocument(doc.id);
                              setActiveMenuDocId(null);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Copy className="w-4 h-4 text-slate-400" />
                            <span>{t.common.duplicate}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onExportDocumentPdf(doc);
                              setActiveMenuDocId(null);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <FileDown className="w-4 h-4 text-slate-400" />
                            <span>{t.pdfExport.exportBtn}</span>
                          </button>
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDoc(doc);
                              setActiveMenuDocId(null);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>{t.common.delete}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Rename Document Modal */}
      {renamingDocId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRenamingDocId(null)}
        >
          <form
            onSubmit={handleRenameDocSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6"
          >
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.renameDoc}
            </h2>
            <input
              autoFocus
              type="text"
              value={renameDocVal}
              onChange={(e) => setRenameDocVal(e.target.value)}
              className="mt-4 min-h-11 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingDocId(null)}
                className="min-h-11 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="min-h-11 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Move to Folder Modal */}
      {movingDocId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setMovingDocId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6"
          >
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.moveToFolder}
            </h2>
            <div className="mt-4 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  onMoveDocument(movingDocId, null);
                  setMovingDocId(null);
                }}
                className="min-h-11 rounded-lg px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.dashboard.unfiled}
              </button>
              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onMoveDocument(movingDocId, f.id);
                    setMovingDocId(null);
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Folder className="w-4 h-4 text-slate-400" />
                  <span>{f.name}</span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setMovingDocId(null)}
                className="min-h-11 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteDoc)}
        title={t.common.delete}
        message={t.dashboard.deleteDocConfirm}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        onCancel={() => setConfirmDeleteDoc(null)}
        onConfirm={() => {
          if (confirmDeleteDoc) onDeleteDocument(confirmDeleteDoc.id);
          setConfirmDeleteDoc(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteFolder)}
        title={t.dashboard.deleteFolder}
        message={t.dashboard.deleteFolderConfirm}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        onCancel={() => setConfirmDeleteFolder(null)}
        onConfirm={() => {
          if (confirmDeleteFolder) onDeleteFolder(confirmDeleteFolder.id);
          setConfirmDeleteFolder(null);
        }}
      />
    </div>
  );
}
