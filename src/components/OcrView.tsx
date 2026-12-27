import { useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Download,
  Loader2,
  Save,
  ScanText,
  Upload,
} from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import type { OcrLanguage, ScanDocument } from '../types/scanner';
import { processUploadedImageFile, triggerDownload } from '../utils/canvasEngine';
import { type OcrProgress, recognizeImageText } from '../utils/ocrEngine';
import { sanitizeFilename } from '../utils/pdfUtils';

interface OcrViewProps {
  t: TranslationDict;
  documents: ScanDocument[];
  onSaveOcrToPage: (docId: string, pageId: string, text: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function OcrView({ t, documents, onSaveOcrToPage, onNotify }: OcrViewProps) {
  const [sourceMode, setSourceMode] = useState<'library' | 'upload'>(
    documents.length > 0 ? 'library' : 'upload',
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(documents[0]?.id ?? '');
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);
  const [allPagesMode, setAllPagesMode] = useState(false);

  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string>('');
  const [language, setLanguage] = useState<OcrLanguage>('eng');

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDoc = documents.find((d) => d.id === selectedDocId) ?? documents[0];
  const activePage = activeDoc?.pages[selectedPageIdx] ?? activeDoc?.pages[0];

  const handleUpload = async (file: File) => {
    try {
      const processed = await processUploadedImageFile(file);
      setUploadedPreview(processed.originalDataUrl);
      setUploadedName(file.name);
      setErrorMsg(null);
    } catch {
      onNotify('error', t.dashboard.invalidFile);
    }
  };

  const handleRunOcr = async () => {
    setErrorMsg(null);
    const targets: Array<{ url: string; num: number }> = [];

    if (sourceMode === 'upload') {
      if (!uploadedPreview) {
        setErrorMsg(t.ocr.noImageError);
        return;
      }
      targets.push({ url: uploadedPreview, num: 1 });
    } else {
      if (!activeDoc || activeDoc.pages.length === 0) {
        setErrorMsg(t.ocr.noImageError);
        return;
      }
      if (allPagesMode) {
        activeDoc.pages.forEach((p, idx) => targets.push({ url: p.originalDataUrl, num: idx + 1 }));
      } else if (activePage) {
        targets.push({ url: activePage.originalDataUrl, num: selectedPageIdx + 1 });
      }
    }

    setRunning(true);
    try {
      const parts: string[] = [];
      for (const target of targets) {
        const res = await recognizeImageText(target.url, language, (p) => {
          setProgress({
            ...p,
            rawStatus: targets.length > 1 ? `Page ${target.num}/${targets.length}` : p.rawStatus,
          });
        });
        if (targets.length > 1) {
          parts.push(`${t.ocr.pageHeader} ${target.num} ---\n${res.text}`);
        } else {
          parts.push(res.text);
        }
      }
      setExtractedText(parts.join('\n\n').trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('KHMER_OCR_LOAD_ERROR') || language === 'khm' || language === 'eng+khm') {
        setErrorMsg(t.ocr.khmerLoadError);
      } else {
        setErrorMsg(t.ocr.genericError);
      }
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(extractedText);
      onNotify('success', t.common.copied);
    } catch {
      onNotify('warning', t.common.error);
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
    const baseName = (uploadedName || activeDoc?.name || 'ocr-text').replace(/\.[^.]+$/, '');
    triggerDownload(blob, `${sanitizeFilename(baseName, 'ocr-text')}.txt`);
  };

  const charCount = extractedText.length;
  const wordCount = extractedText.trim() ? extractedText.trim().split(/\s+/).length : 0;

  return (
    <div className="flex-1 overflow-y-auto cj-scroll">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
          {t.ocr.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.ocr.subtitle}</p>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Source & Controls */}
          <div className="lg:col-span-5 space-y-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t.ocr.sourceSection}
              </span>
              <div className="inline-flex w-full p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSourceMode('library')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    sourceMode === 'library'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.ocr.useCurrentDoc}
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('upload')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    sourceMode === 'upload'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.ocr.uploadImage}
                </button>
              </div>
            </div>

            {sourceMode === 'library' ? (
              documents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.ocr.emptyDocs}</p>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.ocr.selectDoc}
                    </label>
                    <select
                      value={activeDoc?.id ?? ''}
                      onChange={(e) => {
                        setSelectedDocId(e.target.value);
                        setSelectedPageIdx(0);
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {documents.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.name} ({doc.pages.length})
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeDoc && activeDoc.pages.length > 1 && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allPagesMode}
                          onChange={(e) => setAllPagesMode(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>{t.ocr.allPagesMode}</span>
                      </label>
                      {!allPagesMode && (
                        <select
                          value={selectedPageIdx}
                          onChange={(e) => setSelectedPageIdx(Number(e.target.value))}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        >
                          {activeDoc.pages.map((_, idx) => (
                            <option key={idx} value={idx}>
                              {t.common.page} {idx + 1}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  {activePage && (
                    <div className="aspect-[3/4] max-h-56 mx-auto rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                      <img
                        src={activePage.thumbnailDataUrl}
                        alt={activeDoc?.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 text-sm font-medium rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>{uploadedName || t.ocr.uploadImage}</span>
                </button>
                {uploadedPreview && (
                  <div className="aspect-[3/4] max-h-56 mx-auto rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                    <img
                      src={uploadedPreview}
                      alt={uploadedName}
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            {/* OCR Language */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.ocr.languageLabel}
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as OcrLanguage)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="eng">{t.ocr.langEng}</option>
                <option value="khm">{t.ocr.langKhm}</option>
                <option value="eng+khm">{t.ocr.langBoth}</option>
              </select>
              {(language === 'khm' || language === 'eng+khm') && (
                <p className="mt-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg p-3">
                  {t.ocr.khmerNotice}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={running}
              onClick={handleRunOcr}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-55"
            >
              {running ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ScanText className="w-4 h-4" />
              )}
              <span>{running ? t.ocr.recognizing : t.ocr.startBtn}</span>
            </button>

            {running && progress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    {progress.status === 'init'
                      ? t.ocr.progressInit
                      : progress.status === 'loading'
                        ? t.ocr.progressLoad
                        : t.ocr.progressRecognize}
                  </span>
                  <span className="font-mono tabular-nums">{Math.round(progress.progress)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.max(4, progress.progress))}%` }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Result Text Editor */}
          <div className="lg:col-span-7 flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.ocr.resultTitle}
                </h2>
                <p className="text-xs text-slate-400 tabular-nums">
                  {wordCount} {t.ocr.words} · {charCount} {t.ocr.chars}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!extractedText}
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.ocr.copyText}</span>
                </button>
                <button
                  type="button"
                  disabled={!extractedText}
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.ocr.downloadTxt}</span>
                </button>
                {sourceMode === 'library' && activeDoc && activePage && !allPagesMode && (
                  <button
                    type="button"
                    disabled={!extractedText}
                    onClick={async () => {
                      await onSaveOcrToPage(activeDoc.id, activePage.id, extractedText);
                      onNotify('success', t.ocr.savedToPage);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t.ocr.saveToPage}</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder={t.ocr.resultPlaceholder}
              className="mt-4 flex-1 min-h-[360px] w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
