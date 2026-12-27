import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLanguagePreference, saveLanguagePreference } from './storage';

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
