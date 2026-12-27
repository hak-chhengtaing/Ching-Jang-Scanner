import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  ScanLine,
  X,
} from 'lucide-react';
import { useElementSize } from '../../hooks/useElementSize';
import type { TranslationDict } from '../../i18n/translations';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_EDIT_STATE,
  FULL_QUAD,
  type CropQuad,
  type FilterPreset,
  type PageEditState,
  type ScannedPage,
} from '../../types/scanner';
import {
  detectDocumentEdges,
  generateEditedThumbnail,
  generateId,
  renderEditedPageToCanvas,
} from '../../utils/canvasEngine';
import { isFullQuad, orderQuadCorners } from '../../utils/geometry';
import { fitContainRect, quadArea } from '../../utils/liveDetection';
import { CropQuadOverlay } from './CropQuadOverlay';
import { FilterPicker } from './FilterPicker';

export interface ReviewShot {
  dataUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
  initialQuad: CropQuad | null;
  initialDetected: boolean;
  filter: FilterPreset;
  auto: boolean;
}

interface CaptureReviewProps {
  t: TranslationDict;
  shot: ReviewShot;
  pageNumber: number;
  queuedCount: number;
  onRetake: () => void;
  onAddPage: (page: ScannedPage) => void;
  onFinish: (page: ScannedPage) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const cloneQuad = (quad: CropQuad): CropQuad =>
  quad.map((p) => ({ ...p })) as CropQuad;

/**
 * Post-capture workflow: automatic edge detection → perspective-corrected
 * preview → optional corner editor, enhancement filters and rotation →
 * retake / add another page / finish.
 */
export function CaptureReview({
  t,
  shot,
  pageNumber,
  queuedCount,
  onRetake,
  onAddPage,
  onFinish,
}: CaptureReviewProps) {
  const [quad, setQuad] = useState<CropQuad>(() =>
    shot.initialQuad ? cloneQuad(shot.initialQuad) : cloneQuad(FULL_QUAD),
  );
  const [cropApplied, setCropApplied] = useState<boolean>(
    Boolean(shot.initialDetected && shot.initialQuad),
  );
  const [mode, setMode] = useState<'preview' | 'crop'>('preview');
  const [filter, setFilter] = useState<FilterPreset>(shot.filter);
  const [rotation, setRotation] = useState(0);
  const [detecting, setDetecting] = useState<boolean>(!shot.initialDetected);
  const [edgeStatus, setEdgeStatus] = useState<'detected' | 'multiple' | 'not-detected' | null>(
    shot.initialDetected ? 'detected' : null,
  );
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);

  const userAdjustedRef = useRef(false);
  const cropSnapshotRef = useRef<CropQuad | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cropAreaNode, cropAreaSize] = useElementSize<HTMLDivElement>();

  const effectiveCropApplied = cropApplied && !isFullQuad(quad) && quadArea(quad) > 0.02;
  const editsKey = `${filter}|${rotation}|${effectiveCropApplied ? 1 : 0}|${quad
    .map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)
    .join(';')}`;

  // Refine edges on the full-resolution capture once the review opens.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setDetecting(true);
      try {
        const res = await detectDocumentEdges(shot.dataUrl);
        if (cancelled) return;
        if (res.detected) {
          setEdgeStatus(res.status === 'multiple' ? 'multiple' : 'detected');
          if (!userAdjustedRef.current) {
            const ordered = orderQuadCorners(res.quad);
            setQuad(ordered);
            setCropApplied(!isFullQuad(ordered));
            setMode('preview');
          }
        } else if (shot.initialDetected && shot.initialQuad) {
          // Live detection already found a usable quad; keep it.
          setEdgeStatus('detected');
        } else {
          setEdgeStatus('not-detected');
          if (!userAdjustedRef.current) {
            // No confident edges: let the user align the corners on the raw photo.
            setQuad(cloneQuad(FULL_QUAD));
            setCropApplied(false);
            setMode('crop');
          }
        }
      } catch {
        if (!cancelled) setEdgeStatus('not-detected');
      } finally {
        if (!cancelled) setDetecting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run once per captured shot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot.dataUrl]);

  // Render the perspective-corrected, filtered preview.
  useEffect(() => {
    if (mode !== 'preview') return;
    let cancelled = false;
    setRendering(true);
    const timer = window.setTimeout(async () => {
      try {
        const edits: PageEditState = {
          ...DEFAULT_EDIT_STATE,
          adjustments: { ...DEFAULT_ADJUSTMENTS },
          annotations: [],
          filter,
          rotation,
          cropQuad: quad,
          cropApplied: effectiveCropApplied,
        };
        const out = await renderEditedPageToCanvas(shot.dataUrl, edits, {
          maxEdge: 1400,
          includeAnnotations: false,
          applyCrop: effectiveCropApplied,
        });
        if (cancelled) return;
        const target = previewCanvasRef.current;
        if (!target) return;
        target.width = out.width;
        target.height = out.height;
        const ctx = target.getContext('2d');
        if (ctx) ctx.drawImage(out, 0, 0);
      } catch {
        // Keep the previous preview if rendering fails
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // editsKey captures quad/filter/rotation/crop changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, editsKey, shot.dataUrl]);

  const cropBox = useMemo(
    () =>
      fitContainRect(
        shot.width,
        shot.height,
        Math.max(0, cropAreaSize.width - 24),
        Math.max(0, cropAreaSize.height - 24),
      ),
    [shot.width, shot.height, cropAreaSize.width, cropAreaSize.height],
  );

  const handleQuadChange = (next: CropQuad) => {
    userAdjustedRef.current = true;
    setCropError(null);
    setQuad(next);
  };

  const enterCropMode = () => {
    cropSnapshotRef.current = cloneQuad(quad);
    setCropError(null);
    setMode('crop');
  };

  const cancelCropMode = () => {
    if (cropSnapshotRef.current) {
      setQuad(cloneQuad(cropSnapshotRef.current));
      cropSnapshotRef.current = null;
    }
    setCropError(null);
    setMode('preview');
  };

  const applyCropMode = () => {
    const ordered = orderQuadCorners(quad);
    if (quadArea(ordered) < 0.02) {
      setCropError(t.scanner.review.cropTooSmall);
      return;
    }
    userAdjustedRef.current = true;
    setCropError(null);
    setQuad(ordered);
    setCropApplied(!isFullQuad(ordered));
    cropSnapshotRef.current = null;
    setMode('preview');
  };

  const handleAutoDetect = async () => {
    if (detecting) return;
    setDetecting(true);
    setCropError(null);
    try {
      const res = await detectDocumentEdges(shot.dataUrl);
      if (res.detected) {
        const ordered = orderQuadCorners(res.quad);
        userAdjustedRef.current = true;
        setQuad(ordered);
        setEdgeStatus(res.status === 'multiple' ? 'multiple' : 'detected');
      } else {
        setEdgeStatus('not-detected');
      }
    } finally {
      setDetecting(false);
    }
  };

  const buildPage = useCallback(async (): Promise<ScannedPage> => {
    const ordered = orderQuadCorners(quad);
    const applyCrop = cropApplied && !isFullQuad(ordered) && quadArea(ordered) > 0.02;
    const edits: PageEditState = {
      ...DEFAULT_EDIT_STATE,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      annotations: [],
      filter,
      rotation,
      cropQuad: ordered,
      cropApplied: applyCrop,
    };
    let thumbnailDataUrl = shot.thumbUrl;
    try {
      thumbnailDataUrl = await generateEditedThumbnail(shot.dataUrl, edits);
    } catch {
      // Fall back to the raw capture thumbnail
    }
    return {
      id: generateId('page'),
      originalDataUrl: shot.dataUrl,
      thumbnailDataUrl,
      width: shot.width,
      height: shot.height,
      edits,
      createdAt: Date.now(),
    };
  }, [quad, cropApplied, filter, rotation, shot]);

  const busy = saving || detecting;

  const handleAdd = async () => {
    if (busy) return;
    setSaving(true);
    try {
      const page = await buildPage();
      onAddPage(page);
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    if (busy) return;
    setSaving(true);
    try {
      const page = await buildPage();
      onFinish(page);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="cj-cam-root cj-review-root absolute inset-0 z-50 flex flex-col bg-slate-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t.scanner.review.title}
    >
      {/* Header */}
      <header className="cj-review-header flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-[calc(env(safe-area-inset-top,0px)+10px)] sm:px-5">
        <button
          type="button"
          onClick={onRetake}
          disabled={saving}
          aria-label={t.scanner.retake}
          title={t.scanner.retake}
          className="cj-cam-btn disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <h2 className="truncate text-sm font-semibold sm:text-base">
            {t.scanner.review.title}
          </h2>
          <p className="truncate text-[11px] text-slate-400">
            {t.scanner.review.pageLabel} {pageNumber}
            {queuedCount > 0
              ? ` · ${queuedCount} ${queuedCount === 1 ? t.common.page : t.common.pages}`
              : ''}
          </p>
        </div>
        <span className="w-11 shrink-0" aria-hidden="true" />
      </header>

      {/* Edge detection feedback */}
      <div className="cj-review-feedback flex shrink-0 flex-col items-center gap-2 px-3 pb-2 sm:px-5" role="status">
        {detecting && (
          <div className="flex items-center gap-2 rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1.5 text-xs text-blue-100">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{t.scanner.review.detecting}</span>
          </div>
        )}
        {!detecting && edgeStatus === 'detected' && (
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100">
            <Check className="h-3.5 w-3.5" />
            <span>{t.scanner.review.edgesFound}</span>
          </div>
        )}
        {!detecting && (edgeStatus === 'not-detected' || edgeStatus === 'multiple') && (
          <div className="flex w-full max-w-xl items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-50">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="leading-relaxed">
              {edgeStatus === 'multiple'
                ? t.editor.crop.multipleDetected
                : t.scanner.review.edgesNotFound}
            </span>
          </div>
        )}
      </div>

      {/* Preview / crop editor */}
      {mode === 'preview' ? (
        <div className="cj-review-stage relative flex min-h-0 flex-1 items-center justify-center p-3 sm:p-5">
          <canvas
            ref={previewCanvasRef}
            className="block h-auto max-h-full w-auto max-w-full rounded-lg bg-white shadow-2xl"
            role="img"
            aria-label={t.scanner.review.title}
          />
          {rendering && (
            <span className="pointer-events-none absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-100 backdrop-blur sm:right-5 sm:top-5">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t.scanner.review.processing}
            </span>
          )}
        </div>
      ) : (
        <div ref={cropAreaNode} className="cj-review-stage relative min-h-0 flex-1">
          {cropBox.width > 0 && cropBox.height > 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative" style={{ width: cropBox.width, height: cropBox.height }}>
                <img
                  src={shot.dataUrl}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full select-none"
                />
                <CropQuadOverlay
                  t={t}
                  quad={quad}
                  onChange={handleQuadChange}
                  frameWidth={shot.width}
                  frameHeight={shot.height}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom controls */}
      {mode === 'crop' ? (
        <div className="cj-review-footer shrink-0 border-t border-white/10 bg-slate-900/95 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-3 backdrop-blur sm:px-5">
          {cropError ? (
            <p role="alert" className="mb-2 text-center text-xs font-medium leading-relaxed text-amber-300">
              {cropError}
            </p>
          ) : (
            <p className="mb-2 text-center text-xs leading-relaxed text-slate-300">
              {t.scanner.review.cropHint}
            </p>
          )}
          <div className="mx-auto w-full max-w-xl">
            <div className="mb-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleAutoDetect}
                disabled={detecting}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                {detecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ScanLine className="h-4 w-4" />
                )}
                <span>{t.editor.crop.autoDetect}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  userAdjustedRef.current = true;
                  setQuad(cloneQuad(FULL_QUAD));
                }}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:bg-white/10"
              >
                <Crop className="h-4 w-4" />
                <span>{t.editor.crop.fullImage}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={cancelCropMode}
                className="min-h-12 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={applyCropMode}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                <Check className="h-4 w-4" />
                <span>{t.scanner.review.applyCrop}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="cj-review-footer shrink-0 border-t border-white/10 bg-slate-900/95 px-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-3 backdrop-blur sm:px-5">
          <div className="mx-auto w-full max-w-xl">
            <div className="mb-3">
              <FilterPicker
                t={t}
                sourceDataUrl={shot.dataUrl}
                cropQuad={quad}
                rotation={rotation}
                cropApplied={effectiveCropApplied}
                selected={filter}
                onSelect={setFilter}
              />
            </div>

            <div className="mb-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onRetake}
                disabled={saving}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="text-center leading-tight">{t.scanner.retake}</span>
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                disabled={saving || rendering}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                <RotateCw className="h-4 w-4" />
                <span className="text-center leading-tight">{t.scanner.review.rotate}</span>
              </button>
              <button
                type="button"
                onClick={enterCropMode}
                disabled={busy}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                <Crop className="h-4 w-4" />
                <span className="text-center leading-tight">
                  {t.scanner.review.adjustCorners}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleAdd}
                disabled={busy}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-blue-400/50 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-50 transition-colors hover:bg-blue-500/20 disabled:opacity-50 sm:text-sm"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4 shrink-0" />
                )}
                <span className="text-center leading-tight">
                  {queuedCount > 0
                    ? t.scanner.review.addAnotherPage
                    : t.scanner.review.addPage}
                </span>
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={busy}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 sm:text-sm"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Check className="h-4 w-4 shrink-0" />
                )}
                <span className="text-center leading-tight">
                  {t.scanner.review.finish} ({queuedCount + 1})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
