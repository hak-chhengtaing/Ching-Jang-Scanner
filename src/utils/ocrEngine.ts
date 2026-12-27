import { createWorker } from 'tesseract.js';
import type { OcrLanguage } from '../types/scanner';

export interface OcrProgress {
  status: 'init' | 'loading' | 'recognizing';
  progress: number; // 0..100
  rawStatus?: string;
}

/**
 * Run local browser OCR via Tesseract.js.
 * Documents stay on-device; only traineddata language models are fetched when needed.
 */
export async function recognizeImageText(
  imageDataUrl: string,
  language: OcrLanguage,
  onProgress?: (p: OcrProgress) => void,
): Promise<{ text: string; confidence: number }> {
  onProgress?.({ status: 'init', progress: 5 });

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker(language, 1, {
      logger: (msg) => {
        if (!msg || !msg.status) return;
        const pct = typeof msg.progress === 'number' ? Math.round(msg.progress * 100) : 0;
        if (msg.status.includes('loading language')) {
          onProgress?.({ status: 'loading', progress: Math.max(10, Math.min(60, pct * 0.6)), rawStatus: msg.status });
        } else if (msg.status.includes('recognizing')) {
          onProgress?.({
            status: 'recognizing',
            progress: Math.max(20, Math.min(99, 25 + pct * 0.74)),
            rawStatus: msg.status,
          });
        } else if (msg.status.includes('initializing')) {
          onProgress?.({ status: 'loading', progress: 15, rawStatus: msg.status });
        }
      },
    });

    const result = await worker.recognize(imageDataUrl);
    onProgress?.({ status: 'recognizing', progress: 100 });
    return {
      text: (result.data.text || '').trim(),
      confidence: result.data.confidence ?? 0,
    };
  } catch (err) {
    const isKhmer = language === 'khm' || language === 'eng+khm';
    const message = err instanceof Error ? err.message : String(err);
    const wrapped = new Error(isKhmer ? `KHMER_OCR_LOAD_ERROR: ${message}` : message);
    throw wrapped;
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore termination cleanup error
      }
    }
  }
}
