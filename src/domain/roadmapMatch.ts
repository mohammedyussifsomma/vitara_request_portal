/**
 * Conservative roadmap matching shared by the client and Cloud Functions.
 *
 * Keep src/domain/roadmapMatch.ts and functions/src/roadmapMatch.ts
 * byte-identical (enforced by roadmapMatch.test.ts).
 *
 * A match is only ever a suggestion for the product team. Showing a requester a
 * roadmap item they are not on implies a commitment nobody made, so this prefers
 * returning nothing over returning a weak match.
 */

export interface RoadmapMatchItem {
  code: string;
  title: string;
  quarter: string;
  description: string;
}

// Function words plus words so common in Vitara requests that sharing them says
// nothing about whether two pieces of work are related.
const IGNORED = new Set(
  (
    'the and for with from that this these those into onto over under before after until ' +
    'when what which while where who why how are was were has have had not but can cannot ' +
    'could should would will may must our their them they you your its per each every all ' +
    'any some more most less than then there here also only just out off new end across ' +
    'between during about against without within via both same other need needs want ' +
    'les des une aux sur par pour dans avec sans que qui est sont pas plus nous vous leur ' +
    'treesyt vitara system tool feature request requests team teams data user users use ' +
    'using work management tracking track support improve automated complete full report ' +
    'reports reporting ops logistics finance conservation engineering product committee'
  ).split(' ')
);

function meaningfulWords(text: string): Set<string> {
  return new Set(
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !IGNORED.has(w))
      .map((w) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))
      .filter((w) => w.length >= 3 || w === 'qr')
  );
}

function countShared(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n += 1;
  return n;
}

/** Formats a roadmap item the way it is stored in `roadmapOverlap`. */
export function formatRoadmapMatch(item: RoadmapMatchItem): string {
  return `${item.code} · ${item.title} (${item.quarter})`;
}

/**
 * Best roadmap candidate for a request, or null when nothing is clearly related.
 * Requires two shared title words, plus a third shared word anywhere.
 */
export function findRoadmapMatch<T extends RoadmapMatchItem>(
  requestText: string,
  roadmap: readonly T[]
): T | null {
  const words = meaningfulWords(requestText);
  let best: { item: T; score: number } | null = null;
  for (const item of roadmap) {
    const titleWords = meaningfulWords(item.title);
    const allWords = meaningfulWords(`${item.title} ${item.description}`);
    const inTitle = countShared(titleWords, words);
    const total = countShared(allWords, words);
    if (inTitle < 2 || total < 3) continue;
    const score = inTitle * 2 + total;
    if (!best || score > best.score) best = { item, score };
  }
  return best?.item ?? null;
}

/** Accepts a model-suggested overlap only if it names a real roadmap item. */
export function resolveSuggestedRoadmap<T extends RoadmapMatchItem>(
  suggestion: string | null,
  roadmap: readonly T[]
): T | null {
  const text = suggestion?.trim().toLowerCase();
  if (!text) return null;
  return (
    roadmap.find((r) => {
      const code = r.code.toLowerCase();
      return text === code || text.startsWith(`${code} `) || text.includes(r.title.toLowerCase());
    }) ?? null
  );
}
