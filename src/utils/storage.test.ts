import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadLanguagePreference,
  normalizeStoredDocument,
  saveLanguagePreference,
} from './storage';

test('language preference defaults to Khmer and persists explicit choices', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let saved: string | null = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => saved,
      setItem: (_key: string, value: string) => {
        saved = value;
      },
    },
  });

  try {
    assert.equal(loadLanguagePreference(), 'km');
    saveLanguagePreference('en');
    assert.equal(loadLanguagePreference(), 'en');
    saveLanguagePreference('km');
    assert.equal(loadLanguagePreference(), 'km');
  } finally {
    if (original) {
      Object.defineProperty(globalThis, 'localStorage', original);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }
});

test('stored documents keep Clean & Enhance options and source metadata after reload', () => {
  const raw = {
    id: 'doc_1',
    name: 'Receipt',
    folderId: null,
    createdAt: 1000,
    updatedAt: 2000,
    pages: [
      {
        id: 'page_1',
        originalDataUrl: 'data:image/png;base64,AAAA',
        thumbnailDataUrl: 'data:image/jpeg;base64,BBBB',
        width: 1200,
        height: 1600,
        sourceMime: 'image/webp',
        sourceBytes: 51234,
        ocrText: 'hello',
        createdAt: 1500,
        edits: {
          filter: 'magic-color',
          rotation: 90,
          straighten: 2,
          cropApplied: true,
          cropQuad: [
            { x: 0.1, y: 0.1 },
            { x: 0.9, y: 0.1 },
            { x: 0.9, y: 0.9 },
            { x: 0.1, y: 0.9 },
          ],
          annotations: [],
          clean: {
            denoise: true,
            reduceShadows: true,
            whitenPaper: true,
            textClarity: false,
            preserveInk: false,
            strength: 140,
          },
        },
      },
    ],
  };

  const doc = normalizeStoredDocument(raw);
  assert.ok(doc);
  const page = doc.pages[0];
  assert.equal(doc.name, 'Receipt');
  assert.equal(page.sourceMime, 'image/webp');
  assert.equal(page.sourceBytes, 51234);
  assert.equal(page.ocrText, 'hello');
  assert.deepEqual(page.edits.clean, {
    denoise: true,
    reduceShadows: true,
    whitenPaper: true,
    textClarity: false,
    preserveInk: false,
    strength: 100,
  });
  assert.equal(page.edits.filter, 'magic-color');
  assert.equal(page.edits.cropApplied, true);
});

test('documents without clean options still normalize safely', () => {
  const doc = normalizeStoredDocument({
    id: 'doc_2',
    name: 'Plain',
    pages: [
      {
        id: 'p1',
        originalDataUrl: 'data:image/jpeg;base64,AAAA',
        width: 100,
        height: 200,
        edits: {},
      },
    ],
  });
  assert.ok(doc);
  assert.equal(doc.pages[0].edits.clean, undefined);
  assert.equal(doc.pages[0].edits.rotation, 0);
});
