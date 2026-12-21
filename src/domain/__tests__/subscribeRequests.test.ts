import { beforeEach, describe, expect, it, vi } from 'vitest';

type SnapshotCallbacks = {
  next: (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void;
  error: (err: unknown) => void;
};

const listeners: SnapshotCallbacks[] = [];

vi.mock('@/lib/firebase', () => ({
  firestoreDb: { __mockDb: true },
  firebaseFunctions: null,
  IS_STAGING: false,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ __col: name })),
  doc: vi.fn((_db, ...parts) => ({ __doc: parts.join('/') })),
  query: vi.fn((...parts) => ({ __query: parts })),
  where: vi.fn((...args) => ({ __where: args })),
  orderBy: vi.fn((...args) => ({ __orderBy: args })),
  limit: vi.fn((n) => ({ __limit: n })),
  Timestamp: class MockTimestamp {},
  onSnapshot: vi.fn(
    (
      _q: unknown,
      next: SnapshotCallbacks['next'],
      error: SnapshotCallbacks['error']
    ) => {
      listeners.push({ next, error });
      return vi.fn();
    }
  ),
}));

import { subscribeToRequests } from '@/lib/api';

describe('subscribeToRequests multi-bucket error deadlock fix', () => {
  beforeEach(() => {
    listeners.length = 0;
  });

  it('calls emitMerged with allBucketsLoaded=true when one bucket loads and the remaining bucket errors', () => {
    const onData = vi.fn();
    const onError = vi.fn();

    const unsub = subscribeToRequests(
      'emp-1',
      'employee',
      null,
      onData,
      onError
    );

    expect(listeners.length).toBe(2); // 'team' and 'mine'

    // Bucket 1 ('team') loads first -> allBucketsLoaded must be false
    listeners[0].next({
      docs: [
        {
          id: 'req-1',
          data: () => ({
            displayId: 'REQ-104',
            title: 'Inventory check',
            problem: 'Manual reconciliation',
            team: 'Ops',
            requesterUid: 'other-user',
            visibility: 'team',
            updatedAt: '2026-12-20T10:00:00Z',
          }),
        },
      ],
    });

    expect(onData).toHaveBeenCalledTimes(1);
    expect(onData.mock.calls[0][0]).toHaveLength(1);
    expect(onData.mock.calls[0][1]).toBe(false);

    // Bucket 2 ('mine') errors -> MUST emit merged with allBucketsLoaded=true so liveRequestsLoaded settles!
    listeners[1].error(new Error('permission-denied'));

    expect(onData).toHaveBeenCalledTimes(2);
    expect(onData.mock.calls[1][0]).toHaveLength(1);
    expect(onData.mock.calls[1][0][0].displayId).toBe('REQ-104');
    expect(onData.mock.calls[1][1]).toBe(true);
    expect(onError).toHaveBeenCalledWith('permission-denied');

    unsub();
  });

  it('resolves allBucketsLoaded=true for unit_lead even if the third (unit) bucket errors', () => {
    const onData = vi.fn();
    const onError = vi.fn();

    const unsub = subscribeToRequests(
      'lead-1',
      'unit_lead',
      'Finance',
      onData,
      onError
    );

    expect(listeners.length).toBe(3); // 'team', 'mine', 'unit'

    listeners[0].next({ docs: [] });
    expect(onData.mock.calls[0][1]).toBe(false);

    listeners[1].next({ docs: [] });
    expect(onData.mock.calls[1][1]).toBe(false);

    listeners[2].error(new Error('Missing index'));
    expect(onData).toHaveBeenCalledTimes(3);
    expect(onData.mock.calls[2][1]).toBe(true);
    expect(onError).toHaveBeenCalledWith('Missing index');

    unsub();
  });
});
