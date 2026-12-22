import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as seed from '../seedData';
import * as productionSeed from '../seedData.production';
import * as issues from '../seedIssuesData';
import * as productionIssues from '../seedIssuesData.production';

describe('production stand-ins for sample data', () => {
  it('export everything the real modules export', () => {
    expect(Object.keys(productionSeed).sort()).toEqual(Object.keys(seed).sort());
    expect(Object.keys(productionIssues).sort()).toEqual(
      Object.keys(issues).sort()
    );
  });

  it('hold no staff emails, names or requests', () => {
    const source = readFileSync('src/domain/seedData.production.ts', 'utf8');
    expect(source).not.toContain('@vitara.ag');
    for (const user of seed.SEED_USERS) {
      if (user.displayName !== 'Product Lead') {
        expect(source).not.toContain(user.displayName);
      }
    }
    expect(productionSeed.SEED_REQUESTS).toEqual([]);
  });
});
