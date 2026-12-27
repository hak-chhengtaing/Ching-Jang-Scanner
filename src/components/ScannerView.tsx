import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  Zap,
  ZapOff,
} from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import { DEFAULT_EDIT_STATE, type ScannedPage } from '../types/scanner';
import {
  detectDocumentEdges,
  generateId,
  makeThumbnailFromCanvas,
  processUploadedImageFile,
} from '../utils/canvasEngine';

interface ScannerViewProps {
  t: TranslationDict;
  initialTab?: 'camera' | 'upload';
  onFinishPages: (pages: ScannedPage[]) => void;
  onCancel: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function ScannerView({
  t,
  initialTab = 'camera',
  onFinishPages,
  onCancel,
  onNotify,
}: ScannerViewProps) {
  const [activeTab, setActiveTab] = useState<'camera' | 'upload'>(initialTab);
  const [queue, setQueue] = useState<ScannedPage[]>([]);
  const [autoDetectOnAdd, setAutoDetectOnAdd] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Camera state
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [pendingShot, setPendingShot] = useState<{
    dataUrl: string;
    thumbUrl: string;
    width: number;
    height: number;
  } | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(t.scanner.noCamera);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
        setTorchSupported(Boolean(caps?.torch));
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(t.scanner.permissionDenied);
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(t.scanner.noCamera);
        } else {
          setCameraError(t.scanner.cameraError);
        }
      }
    },
    [facingMode, stopCamera, t.scanner.cameraError, t.scanner.noCamera, t.scanner.permissionDenied],
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      onNotify('warning', t.scanner.flashUnavailable);
    }
  };

  const handleSwitchCamera = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      await startCamera(next);
    }
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    setPendingShot({
      dataUrl: canvas.toDataURL('image/jpeg', 0.9),
      thumbUrl: makeThumbnailFromCanvas(canvas),
      width: canvas.width,
      height: canvas.height,
    });
  };

  const handleConfirmShot = async () => {
    if (!pendingShot) return;
    setProcessing(true);
    try {
      let quad = DEFAULT_EDIT_STATE.cropQuad;
      let detectStatus: 'detected' | 'multiple' | 'not-detected' | null = null;
      let confidence = 0;
      if (autoDetectOnAdd) {
        const res = await detectDocumentEdges(pendingShot.dataUrl);
        quad = res.quad;
        detectStatus = res.status;
        confidence = res.confidence;
      }
      const newPage: ScannedPage = {
        id: generateId('page'),
        originalDataUrl: pendingShot.dataUrl,
        thumbnailDataUrl: pendingShot.thumbUrl,
        width: pendingShot.width,
        height: pendingShot.height,
        edits: {
          ...DEFAULT_EDIT_STATE,
          adjustments: { ...DEFAULT_EDIT_STATE.adjustments },
          cropQuad: quad.map((p) => ({ ...p })) as typeof quad,
          cropApplied: false,
          annotations: [],
        },
        createdAt: Date.now(),
      };
      setQueue((prev) => [...prev, newPage]);
      setPendingShot(null);
      if (detectStatus === 'multiple') {
        onNotify('warning', t.editor.crop.multipleDetected);
      } else if (detectStatus === 'detected') {
        onNotify('success', `${t.editor.crop.autoDetected} (${Math.round(confidence * 100)}%)`);
      } else if (detectStatus === 'not-detected') {
        onNotify('info', t.editor.crop.autoDetectFallback);
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleFilesSelected = async (files: File[]) => {
    const valid = files.filter((f) =>
      ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(f.type) ||
      /\.(jpe?g|png|webp)$/i.test(f.name),
    );
    if (valid.length === 0) {
      onNotify('error', t.dashboard.invalidFile);
      return;
    }

    setProcessing(true);
    try {
      const created: ScannedPage[] = [];
      let detectedCount = 0;
      let multipleCount = 0;
      for (const file of valid) {
        const processed = await processUploadedImageFile(file);
        let quad = DEFAULT_EDIT_STATE.cropQuad;
        if (autoDetectOnAdd) {
          const det = await detectDocumentEdges(processed.originalDataUrl);
          if (det.detected) {
            quad = det.quad;
            detectedCount++;
          }
          if (det.status === 'multiple') multipleCount++;
        }
        created.push({
          id: generateId('page'),
          originalDataUrl: processed.originalDataUrl,
          thumbnailDataUrl: processed.thumbnailDataUrl,
          width: processed.width,
          height: processed.height,
          edits: {
            ...DEFAULT_EDIT_STATE,
            adjustments: { ...DEFAULT_EDIT_STATE.adjustments },
            cropQuad: quad.map((p) => ({ ...p })) as typeof quad,
            cropApplied: false,
            annotations: [],
          },
          createdAt: Date.now(),
        });
      }
      setQueue((prev) => [...prev, ...created]);
      if (autoDetectOnAdd) {
        if (multipleCount > 0) {
          onNotify('warning', t.editor.crop.multipleDetected);
        } else if (detectedCount > 0) {
          onNotify('success', `${t.editor.crop.autoDetected} (${detectedCount}/${created.length})`);
        } else {
          onNotify('info', t.editor.crop.autoDetectFallback);
        }
      }
    } catch {
      onNotify('error', t.common.error);
    } finally {
      setProcessing(false);
    }
  };

  const moveQueueItem = (index: number, delta: -1 | 1) => {
    setQueue((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) handleFilesSelected(files);
          e.target.value = '';
        }}
      />

      {/* Header bar */}
      <div className="px-4 sm:px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            aria-label={t.common.back}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.scanner.title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('camera')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'camera'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.scanner.cameraTab}
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setActiveTab('upload');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'upload'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.scanner.uploadTab}
            </button>
          </div>

          <label className="hidden sm:inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 pl-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDetectOnAdd}
              onChange={(e) => setAutoDetectOnAdd(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>{t.scanner.autoDetect}</span>
          </label>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto cj-scroll p-4 sm:p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Capture / Upload Canvas */}
          <div className="lg:col-span-8">
            {activeTab === 'camera' ? (
              <div className="rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 relative">
                {pendingShot ? (
                  <div className="relative aspect-[4/3] bg-slate-950 flex items-center justify-center">
                    <img
                      src={pendingShot.dataUrl}
                      alt="Captured preview"
                      className="max-w-full max-h-full object-contain"
                    />
                    <div className="absolute bottom-4 inset-x-4 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPendingShot(null)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-slate-800/90 hover:bg-slate-700 text-white border border-slate-600"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{t.scanner.retake}</span>
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={handleConfirmShot}
                        className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
                      >
                        {processing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                        <span>{t.scanner.confirmPage}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative aspect-[4/3] bg-slate-950 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                    />

                    {/* Subtle alignment frame overlay when camera active */}
                    {cameraActive && (
                      <div className="absolute inset-6 sm:inset-10 border-2 border-dashed border-white/50 rounded-xl pointer-events-none flex items-end justify-center pb-3">
                        <span className="text-xs font-medium text-white/90 bg-slate-950/60 px-3 py-1 rounded-md">
                          {t.scanner.capturePrompt}
                        </span>
                      </div>
                    )}

                    {!cameraActive && (
                      <div className="p-8 text-center max-w-md">
                        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800 text-slate-300 flex items-center justify-center">
                          <Camera className="w-7 h-7" />
                        </div>
                        <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                          {cameraError || t.scanner.capturePrompt}
                        </p>
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => startCamera()}
                            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                          >
                            <Camera className="w-4 h-4" />
                            <span>{t.scanner.startCamera}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('upload')}
                            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                          >
                            <Upload className="w-4 h-4" />
                            <span>{t.scanner.uploadTab}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {cameraActive && (
                      <div className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-4 px-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSwitchCamera}
                            aria-label={t.scanner.switchCamera}
                            title={`${t.scanner.switchCamera} (${facingMode === 'environment' ? t.scanner.rearCamera : t.scanner.frontCamera})`}
                            className="p-3 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-white/15"
                          >
                            <FlipHorizontal2 className="w-5 h-5" />
                          </button>
                          {torchSupported && (
                            <button
                              type="button"
                              onClick={toggleTorch}
                              aria-label={torchOn ? t.scanner.flashOff : t.scanner.flashOn}
                              className={`p-3 rounded-full border border-white/15 ${
                                torchOn
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-slate-900/80 hover:bg-slate-800 text-white'
                              }`}
                            >
                              {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleCapture}
                          aria-label={t.scanner.capture}
                          className="w-16 h-16 rounded-full bg-white hover:bg-slate-100 active:scale-95 transition-transform flex items-center justify-center ring-4 ring-white/30"
                        >
                          <span className="w-12 h-12 rounded-full border-2 border-slate-900" />
                        </button>

                        <button
                          type="button"
                          onClick={stopCamera}
                          className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900/80 hover:bg-slate-800 text-white border border-white/15"
                        >
                          {t.scanner.stopCamera}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFilesSelected(Array.from(e.dataTransfer.files));
                }}
                className={`min-h-[360px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  {processing ? (
                    <Loader2 className="w-7 h-7 animate-spin" />
                  ) : (
                    <Upload className="w-7 h-7" />
                  )}
                </div>
                <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t.scanner.dropImagesTitle}
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                  {t.scanner.dropImagesSubtitle}
                </p>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.scanner.chooseFiles}</span>
                </button>
              </div>
            )}

            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {t.scanner.cropTip}
            </p>
          </div>

          {/* Captured Queue */}
          <aside className="lg:col-span-4 flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.scanner.capturedPages}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {queue.length} {t.scanner.pagesReady}
                </p>
              </div>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                >
                  {t.scanner.clearQueue}
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-12 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[200px]">
                  {t.scanner.noCapturedYet}
                </p>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3 max-h-[420px] overflow-y-auto cj-scroll pr-1">
                {queue.map((page, idx) => (
                  <div
                    key={page.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800"
                  >
                    <div className="relative aspect-[3/4]">
                      <img
                        src={page.thumbnailDataUrl}
                        alt={`Page ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded bg-slate-900/75 text-white">
                        {idx + 1}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-1.5 py-1 border-t border-slate-200 dark:border-slate-700">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveQueueItem(idx, -1)}
                          aria-label="Move page earlier"
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 dark:hover:text-white"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => moveQueueItem(idx, 1)}
                          aria-label="Move page later"
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 dark:hover:text-white"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQueue((q) => q.filter((p) => p.id !== page.id))}
                        aria-label={t.scanner.removeFromQueue}
                        className="p-1 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.scanner.addMoreImages}
              </button>
              <button
                type="button"
                disabled={queue.length === 0 || processing}
                onClick={() => {
                  stopCamera();
                  onFinishPages(queue);
                }}
                className="w-full py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-45 transition-colors"
              >
                {t.scanner.finishAndEdit}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
