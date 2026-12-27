import type { FilterPreset, PageEditState } from '../types/scanner';
import { makeThumbnailFromCanvas, renderEditedPageToCanvas } from './canvasEngine';

/** Filters wired into the camera experience (all are fully implemented in imageFilters). */
export const CAMERA_FILTERS: readonly FilterPreset[] = [
  'original',
  'magic-color',
  'document-clear',
  'bw',
  'grayscale',
];

export interface CapturedFrame {
  dataUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
}

/** Grab the current video frame into a JPEG data URL, capped at maxEdge. */
export function captureVideoFrame(video: HTMLVideoElement, maxEdge = 2400): CapturedFrame | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const scale = Math.min(1, maxEdge / Math.max(vw, vh));
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(video, 0, 0, width, height);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    thumbUrl: makeThumbnailFromCanvas(canvas),
    width,
    height,
  };
}

/** Lightweight still used to generate live filter thumbnails in the camera UI. */
export function captureStillDataUrl(video: HTMLVideoElement, maxEdge = 720): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const scale = Math.min(1, maxEdge / Math.max(vw, vh));
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Render a small preview of a filter applied to a page edit state. */
export async function buildFilterThumbnail(
  sourceDataUrl: string,
  edits: PageEditState,
  maxEdge = 168,
): Promise<string> {
  const canvas = await renderEditedPageToCanvas(sourceDataUrl, edits, {
    maxEdge,
    includeAnnotations: false,
    applyCrop: edits.cropApplied,
  });
  return makeThumbnailFromCanvas(canvas);
}
