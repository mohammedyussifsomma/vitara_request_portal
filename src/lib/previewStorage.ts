/**
 * Keeps Staging Preview edits in this browser across refreshes, so a submitted
 * request is still there when someone reloads or opens a copied request link.
 * Preview never writes to Firestore.
 */

// Bump the version when the sample data or a stored shape changes
const PREVIEW_STATE_KEY = 'vrp_preview_state_v1';

function sameKind(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b);
  }
  return a !== null && b !== null && typeof a === typeof b;
}

/** Saved values for the known keys; missing or malformed ones use the defaults. */
export function loadPreviewState<T extends object>(defaults: T): T | null {
  try {
    const raw = window.localStorage.getItem(PREVIEW_STATE_KEY);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    const result = { ...defaults };
    for (const key of Object.keys(defaults) as Array<keyof T>) {
      const value = (saved as Partial<T>)[key];
      if (value !== undefined && sameKind(value, defaults[key])) {
        result[key] = value as T[keyof T];
      }
    }
    return result;
  } catch {
    return null;
  }
}

/**
 * Saves the preview, or clears it when nothing differs from the sample data so
 * untouched visitors keep getting the latest samples.
 */
export function savePreviewState<T extends object>(state: T, defaults: T): void {
  try {
    const untouched = (Object.keys(defaults) as Array<keyof T>).every(
      (key) => state[key] === defaults[key]
    );
    if (untouched) {
      window.localStorage.removeItem(PREVIEW_STATE_KEY);
    } else {
      window.localStorage.setItem(PREVIEW_STATE_KEY, JSON.stringify(state));
    }
  } catch {
    // Storage is full or blocked: the preview still works until the next refresh
  }
}
