import {
  ROADMAP_ITEM_STATUSES,
  ROADMAP_QUARTERS,
  TEAMS,
  type RoadmapItem,
  type RoadmapItemStatus,
  type RoadmapQuarter,
  type TeamName,
} from './types';

function matchQuarter(raw: string): RoadmapQuarter {
  const upper = raw.toUpperCase();
  for (const q of ROADMAP_QUARTERS) {
    if (upper.includes(q.toUpperCase())) return q;
  }
  if (upper.includes('Q4')) return 'Q4 2026';
  if (upper.includes('Q1')) return 'Q1 2027';
  if (upper.includes('Q2')) return 'Q2 2027';
  return 'Later';
}

function matchTeam(raw: string): TeamName {
  const lower = raw.toLowerCase();
  for (const t of TEAMS) {
    if (lower.includes(t.toLowerCase())) return t;
  }
  if (lower.includes('operations')) return 'Ops';
  if (lower.includes('business')) return 'BD';
  return 'Engineering';
}

function matchStatus(raw: string): RoadmapItemStatus {
  const lower = raw.toLowerCase();
  for (const s of ROADMAP_ITEM_STATUSES) {
    if (lower.includes(s.toLowerCase())) return s;
  }
  return 'Planned';
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses either CSV rows (`code,title,quarter,team,status,pillar,description`)
 * or Markdown sections (`## Q1 2027` + `- [RM-01] Title | Team | Status | Description`)
 * into structured RoadmapItem objects ready for Firestore ingestion.
 */
export function parseRoadmapText(
  rawText: string,
  sourceDoc: string,
  now: Date = new Date()
): Omit<RoadmapItem, 'id' | 'linkedRequestIds'>[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const timestamp = now.toISOString();
  const items: Omit<RoadmapItem, 'id' | 'linkedRequestIds'>[] = [];

  // Detect CSV header or comma-separated lines
  const looksCsv =
    lines[0].toLowerCase().includes('title') && lines[0].includes(',');

  if (looksCsv) {
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    for (let idx = 1; idx < lines.length; idx++) {
      const cols = parseCsvLine(lines[idx]);
      if (cols.length < 2) continue;
      const getCol = (name: string, fallbackIdx: number): string => {
        const i = headers.findIndex((h) => h.includes(name));
        return (i >= 0 ? cols[i] : cols[fallbackIdx]) ?? '';
      };
      const title = getCol('title', 1).trim();
      if (title.length < 3) continue;
      const code =
        getCol('code', 0).trim() || `RM-${String(items.length + 1).padStart(2, '0')}`;
      items.push({
        code,
        title,
        quarter: matchQuarter(getCol('quarter', 2)),
        ownerTeam: matchTeam(getCol('team', 3)),
        status: matchStatus(getCol('status', 4)),
        pillar: getCol('pillar', 5).trim() || 'Core Operations',
        description: getCol('description', 6).trim() || title,
        sourceDoc,
        updatedAt: timestamp,
      });
    }
    return items;
  }

  // Markdown / bulleted roadmap parser
  let currentQuarter: RoadmapQuarter = 'Q1 2027';
  let currentPillar = 'Core Platform';

  for (const line of lines) {
    if (line.startsWith('#')) {
      const heading = line.replace(/^#+\s*/, '');
      if (/q[1-4]|202[67]|later/i.test(heading)) {
        currentQuarter = matchQuarter(heading);
      } else if (heading.length > 2) {
        currentPillar = heading;
      }
      continue;
    }

    const bullet = line.replace(/^[-*•]\s*/, '').trim();
    if (bullet.length < 4) continue;

    let code = `RM-${String(items.length + 1).padStart(2, '0')}`;
    let rest = bullet;
    const codeMatch = bullet.match(/^\[?([A-Z]{1,4}-?\d{1,3})\]?\s*[-:]?\s*(.+)$/);
    if (codeMatch) {
      code = codeMatch[1];
      rest = codeMatch[2];
    }

    const parts = rest.split('|').map((p) => p.trim());
    const title = parts[0] || rest;
    const ownerTeam = parts[1] ? matchTeam(parts[1]) : matchTeam(rest);
    const status = parts[2] ? matchStatus(parts[2]) : 'Planned';
    const description = parts[3] || title;

    items.push({
      code,
      title: title.slice(0, 160),
      quarter: currentQuarter,
      ownerTeam,
      status,
      pillar: currentPillar,
      description: description.slice(0, 600),
      sourceDoc,
      updatedAt: timestamp,
    });
  }

  return items;
}
