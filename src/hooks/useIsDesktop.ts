'use client';

import { useSyncExternalStore } from 'react';

/** Matches Tailwind's `md` breakpoint. */
const QUERY = '(min-width: 48rem)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.(QUERY);
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(QUERY).matches ?? true,
    () => true
  );
}
