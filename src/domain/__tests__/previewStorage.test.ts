// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPreviewState, savePreviewState } from '@/lib/previewStorage';

const KEY = 'vrp_preview_state_v1';
const store = new Map<string, string>();
vi.stubGlobal('localStorage', undefined);
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

const defaults = { requests: [{ id: 'seed-1' }], nextSeq: 108 };

describe('preview storage', () => {
  beforeEach(() => store.clear());

  it('restores a submitted preview request after a refresh', () => {
    const edited = {
      requests: [{ id: 'sandbox-1' }, ...defaults.requests],
      nextSeq: 109,
    };
    savePreviewState(edited, defaults);
    expect(loadPreviewState(defaults)).toEqual(edited);
  });

  it('stores nothing while the samples are untouched, and clears on reset', () => {
    savePreviewState({ ...defaults, nextSeq: 109 }, defaults);
    expect(store.has(KEY)).toBe(true);
    savePreviewState({ ...defaults }, defaults);
    expect(store.has(KEY)).toBe(false);
    expect(loadPreviewState(defaults)).toBeNull();
  });

  it('falls back to the samples when saved data is damaged', () => {
    store.set(KEY, '{not json');
    expect(loadPreviewState(defaults)).toBeNull();
    store.set(KEY, JSON.stringify({ requests: 'oops', nextSeq: 120 }));
    expect(loadPreviewState(defaults)).toEqual({ ...defaults, nextSeq: 120 });
  });
});
