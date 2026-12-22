import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeDeterministicAlignment as serverAlignment } from '../../../functions/src/aiEngine';
import { computeDeterministicAlignment } from '../aiScoring';
import { findRoadmapMatch, resolveSuggestedRoadmap } from '../roadmapMatch';
import { SEED_FRAMEWORK, SEED_ROADMAP, SEED_VISION } from '../seedData';

const match = (text: string) => findRoadmapMatch(text, SEED_ROADMAP)?.code ?? null;

describe('roadmap matching', () => {
  it('stays identical in the client and Cloud Functions', () => {
    expect(readFileSync('src/domain/roadmapMatch.ts', 'utf8')).toBe(
      readFileSync('functions/src/roadmapMatch.ts', 'utf8')
    );
  });

  it.each([
    'Weekly fuel report for warehouse trucks. Drivers write fuel use on paper and the warehouse team retypes it before the end of the week.',
    'Dark mode for the mobile app. Agents say the screen is too bright in the evening.',
    'Export the staff leave calendar. HR needs the data for the full quarter in one report.',
    'Warehouse tag printer jams. The printer stops across inbound shifts and we lose time.',
  ])('does not link unrelated work: %s', (text) => {
    expect(match(text)).toBeNull();
  });

  it.each([
    ['Duplicate QR scans on inbound bags. The same bag tag is scanned twice at the warehouse.', 'L02'],
    ['Farmers need SMS receipts after disbursement. Send an SMS confirmation when a mobile money payout is made.', 'F14'],
    ['Field photo sync fails offline. Inspection photos need a retry queue when there is no network.', 'OPS-09'],
  ])('still finds closely related work: %s', (text, code) => {
    expect(match(text)).toBe(code);
  });

  it('gives the same answer in the client and server engines', () => {
    const input = {
      title: 'Duplicate QR scans on inbound bags',
      problem: 'The same bag tag is scanned twice at the warehouse.',
      team: 'Logistics' as const,
      priority: 'Not yet assigned',
    };
    const client = computeDeterministicAlignment(
      input,
      SEED_VISION,
      SEED_ROADMAP,
      SEED_FRAMEWORK
    );
    const server = serverAlignment(input, SEED_VISION, SEED_ROADMAP, SEED_FRAMEWORK);
    expect(client.roadmapOverlap).toContain('L02');
    expect(server.roadmapOverlap).toBe(client.roadmapOverlap);
  });

  it('ignores a model suggestion that is not a real roadmap item', () => {
    expect(resolveSuggestedRoadmap('F14 · SMS receipts', SEED_ROADMAP)?.code).toBe('F14');
    expect(resolveSuggestedRoadmap('Z99 · Invented item', SEED_ROADMAP)).toBeNull();
    expect(resolveSuggestedRoadmap(null, SEED_ROADMAP)).toBeNull();
  });
});
