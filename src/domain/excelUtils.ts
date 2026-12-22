import type ExcelJS from 'exceljs';
import {
  translatePriority,
  translateStatus,
  translateTeam,
  translateTier,
  type PortalLang,
} from './i18n';
import {
  TEAMS,
  type RequestRecord,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from './types';
import { sanitizeSpreadsheetValue } from './validation';

export interface ParsedExcelRequestRow {
  title: string;
  problem: string;
  team: TeamName;
  requesterName: string;
  priority:
    | 'Not yet assigned'
    | 'Requester scored P1'
    | 'Requester scored P2'
    | 'Requester scored P3';
  visibility: 'team' | 'restricted';
}

export function normalizeTeam(raw: string): TeamName {
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'Ops';
  if (
    lower.includes('operation') ||
    lower.includes('opération') ||
    lower === 'ops'
  ) {
    return 'Ops';
  }
  if (
    lower.includes('logisti')
  ) {
    return 'Logistics';
  }
  if (
    lower.includes('finan')
  ) {
    return 'Finance';
  }
  if (
    lower.includes('business') ||
    lower.includes('développement commercial') ||
    lower.includes('developpement commercial') ||
    lower.includes('dév. commercial') ||
    lower.includes('dev. commercial') ||
    lower.includes('dev commercial') ||
    lower === 'bd'
  ) {
    return 'BD';
  }
  if (
    lower.includes('engineer') ||
    lower.includes('ingénier') ||
    lower.includes('ingenier')
  ) {
    return 'Engineering';
  }
  if (
    lower.includes('conserv') ||
    lower.includes('environnement') ||
    lower.includes('forêt') ||
    lower.includes('foret')
  ) {
    return 'Conservation';
  }
  if (
    lower.includes('product committee') ||
    lower.includes('comité produit') ||
    lower.includes('comite produit')
  ) {
    return 'Product Committee';
  }
  if (lower === 'other' || lower === 'autre') {
    return 'Other';
  }
  for (const t of TEAMS) {
    if (t.toLowerCase() === lower) return t;
  }
  return 'Ops';
}

function normalizePriority(
  raw: string
): ParsedExcelRequestRow['priority'] {
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'Not yet assigned';
  if (/\b(p1|urgent|critical|high|haute|critique)\b/i.test(lower)) {
    return 'Requester scored P1';
  }
  if (/\b(p2|medium|normal|moderate|moyenne)\b/i.test(lower)) {
    return 'Requester scored P2';
  }
  if (/\b(p3|low|minor|basse|faible)\b/i.test(lower)) {
    return 'Requester scored P3';
  }
  return 'Not yet assigned';
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (
    typeof val === 'object' &&
    'richText' in val &&
    Array.isArray((val as { richText?: unknown }).richText)
  ) {
    return (
      val as { richText: Array<{ text?: unknown }> }
    ).richText
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') {
    return val.text.trim();
  }
  if (typeof val === 'object' && 'result' in val && val.result !== undefined) {
    return String(val.result).trim();
  }
  return '';
}

function translateRoadmapStatus(status: string, lang: PortalLang): string {
  if (lang !== 'fr') return status;
  const map: Record<string, string> = {
    Committed: 'Confirmé',
    Planned: 'Planifié',
    'In Progress': 'En cours',
    Shipped: 'Livré',
    Exploring: 'En exploration',
  };
  return map[status] ?? status;
}

function translateTimingType(timingType: string, lang: PortalLang): string {
  if (lang !== 'fr') {
    if (timingType === 'committed') return 'Committed';
    if (timingType === 'provisional') return 'Estimate (provisional)';
    return 'Not estimated';
  }
  if (timingType === 'committed') return 'Confirmée';
  if (timingType === 'provisional') return 'Estimation (provisoire)';
  return 'Non estimée';
}

/**
 * Exports a styled 4-sheet Excel (.xlsx) workbook containing Requests, Roadmap,
 * Vision & Priorities, and Executive KPI Summary with formula-injection protection.
 * Localized to French when lang === 'fr'.
 */
export async function exportPortalWorkbook(
  requests: RequestRecord[],
  roadmap: RoadmapItem[],
  vision: VisionConfig,
  lang: PortalLang = 'en'
): Promise<void> {
  const isFr = lang === 'fr';
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VitaraRequestPortal';
  workbook.created = new Date();

  const reqSheet = workbook.addWorksheet(isFr ? 'Demandes' : 'Requests');
  reqSheet.columns = isFr
    ? [
        { header: 'ID', key: 'displayId', width: 12 },
        { header: 'Titre', key: 'title', width: 44 },
        { header: 'Équipe', key: 'team', width: 18 },
        { header: 'Demandeur', key: 'requester', width: 22 },
        { header: 'Statut', key: 'status', width: 16 },
        { header: 'Priorité', key: 'priority', width: 22 },
        { header: 'Type de délai', key: 'timingType', width: 22 },
        { header: 'Quand l’attendre', key: 'timing', width: 30 },
        { header: 'Prochaine revue', key: 'nextReview', width: 24 },
        { header: 'Score IA', key: 'aiScore', width: 12 },
        { header: 'Niveau IA', key: 'aiTier', width: 14 },
        { header: 'Unités concernées', key: 'units', width: 30 },
        { header: 'Conformité', key: 'compliance', width: 16 },
        { header: 'Dernière mise à jour', key: 'latestUpdate', width: 48 },
        { header: 'Problème', key: 'problem', width: 54 },
      ]
    : [
        { header: 'ID', key: 'displayId', width: 12 },
        { header: 'Title', key: 'title', width: 44 },
        { header: 'Team', key: 'team', width: 16 },
        { header: 'Requester', key: 'requester', width: 22 },
        { header: 'Status', key: 'status', width: 15 },
        { header: 'Priority', key: 'priority', width: 20 },
        { header: 'Timing Type', key: 'timingType', width: 18 },
        { header: 'When to Expect It', key: 'timing', width: 30 },
        { header: 'Next Review', key: 'nextReview', width: 24 },
        { header: 'AI Score', key: 'aiScore', width: 12 },
        { header: 'AI Tier', key: 'aiTier', width: 14 },
        { header: 'Impacted Units', key: 'units', width: 28 },
        { header: 'Compliance Check', key: 'compliance', width: 16 },
        { header: 'Latest Update', key: 'latestUpdate', width: 48 },
        { header: 'Problem', key: 'problem', width: 54 },
      ];

  const headerRow = reqSheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D28' },
  };

  for (const r of requests) {
    reqSheet.addRow({
      displayId: sanitizeSpreadsheetValue(r.displayId),
      title: sanitizeSpreadsheetValue(r.title),
      team: sanitizeSpreadsheetValue(translateTeam(r.team, lang)),
      requester: sanitizeSpreadsheetValue(r.requesterName),
      status: sanitizeSpreadsheetValue(translateStatus(r.status, lang)),
      priority: sanitizeSpreadsheetValue(translatePriority(r.priority, lang)),
      timingType: sanitizeSpreadsheetValue(translateTimingType(r.timingType, lang)),
      timing: sanitizeSpreadsheetValue(
        r.timingType === 'not_estimated'
          ? isFr
            ? 'Non estimée'
            : 'Not estimated'
          : r.timingLabel ?? ''
      ),
      nextReview: sanitizeSpreadsheetValue(r.nextReview ?? ''),
      aiScore: r.aiAssessment?.alignmentScore ?? '',
      aiTier: sanitizeSpreadsheetValue(
        r.aiAssessment ? translateTier(r.aiAssessment.alignmentTier, lang) : ''
      ),
      units: sanitizeSpreadsheetValue(
        r.impactedUnitNames.map((u) => translateTeam(u, lang)).join(', ')
      ),
      compliance: r.complianceCheck
        ? isFr
          ? 'À vérifier'
          : 'Flagged'
        : isFr
          ? 'Conforme'
          : 'Clear',
      latestUpdate: sanitizeSpreadsheetValue(r.latestUpdate),
      problem: sanitizeSpreadsheetValue(r.problem),
    });
  }

  const rmSheet = workbook.addWorksheet(isFr ? 'Feuille de route' : 'Roadmap');
  rmSheet.columns = isFr
    ? [
        { header: 'Code', key: 'code', width: 12 },
        { header: 'Titre', key: 'title', width: 42 },
        { header: 'Trimestre', key: 'quarter', width: 14 },
        { header: 'Équipe', key: 'team', width: 18 },
        { header: 'Statut', key: 'status', width: 16 },
        { header: 'Pilier', key: 'pillar', width: 30 },
        { header: 'Description', key: 'description', width: 50 },
      ]
    : [
        { header: 'Code', key: 'code', width: 12 },
        { header: 'Title', key: 'title', width: 42 },
        { header: 'Quarter', key: 'quarter', width: 14 },
        { header: 'Team', key: 'team', width: 16 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Pillar', key: 'pillar', width: 30 },
        { header: 'Description', key: 'description', width: 50 },
      ];
  rmSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  rmSheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D28' },
  };
  for (const item of roadmap) {
    rmSheet.addRow({
      code: sanitizeSpreadsheetValue(item.code),
      title: sanitizeSpreadsheetValue(item.title),
      quarter: sanitizeSpreadsheetValue(item.quarter),
      team: sanitizeSpreadsheetValue(translateTeam(item.ownerTeam, lang)),
      status: sanitizeSpreadsheetValue(translateRoadmapStatus(item.status, lang)),
      pillar: sanitizeSpreadsheetValue(item.pillar),
      description: sanitizeSpreadsheetValue(item.description),
    });
  }

  const visSheet = workbook.addWorksheet(
    isFr ? 'Vision & Priorités' : 'Vision & Priorities'
  );
  visSheet.columns = isFr
    ? [
        { header: 'Priorité', key: 'title', width: 38 },
        { header: 'Équipe responsable', key: 'ownerTeam', width: 20 },
        { header: 'Poids %', key: 'weight', width: 12 },
        { header: 'Description', key: 'description', width: 56 },
      ]
    : [
        { header: 'Priority', key: 'title', width: 38 },
        { header: 'Owner Team', key: 'ownerTeam', width: 18 },
        { header: 'Weight %', key: 'weight', width: 12 },
        { header: 'Description', key: 'description', width: 56 },
      ];
  visSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  visSheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D28' },
  };
  for (const p of vision.topPriorities) {
    visSheet.addRow({
      title: sanitizeSpreadsheetValue(p.title),
      ownerTeam: sanitizeSpreadsheetValue(translateTeam(p.ownerTeam, lang)),
      weight: p.weight,
      description: sanitizeSpreadsheetValue(p.description),
    });
  }

  const kpiSheet = workbook.addWorksheet(
    isFr ? 'Indicateurs Clés' : 'Summary KPIs'
  );
  kpiSheet.columns = isFr
    ? [
        { header: 'Indicateur', key: 'metric', width: 34 },
        { header: 'Valeur', key: 'value', width: 20 },
      ]
    : [
        { header: 'Metric', key: 'metric', width: 32 },
        { header: 'Value', key: 'value', width: 20 },
      ];
  kpiSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  kpiSheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D28' },
  };
  kpiSheet.addRow({
    metric: isFr ? 'Total des demandes' : 'Total Requests',
    value: requests.length,
  });
  kpiSheet.addRow({
    metric: isFr ? 'Demandes ouvertes' : 'Open Requests',
    value: requests.filter(
      (r) => !['Done', 'Declined', 'Withdrawn'].includes(r.status)
    ).length,
  });
  kpiSheet.addRow({
    metric: isFr ? 'Livraisons confirmées' : 'Committed Delivery Items',
    value: requests.filter((r) => r.timingType === 'committed').length,
  });
  kpiSheet.addRow({
    metric: isFr ? 'Alertes conformité' : 'Compliance Flagged',
    value: requests.filter((r) => r.complianceCheck).length,
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = isFr
    ? `vitara-portail-demandes-${new Date().toISOString().slice(0, 10)}.xlsx`
    : `vitara-request-portal-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  // Defer revocation for Safari download reliability
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Detects whether a CSV file uses semicolons (French/West African Excel default)
 * or commas by counting unquoted delimiters on the header line.
 */
function detectCsvDelimiter(cleanText: string): ',' | ';' {
  const firstLineEnd = cleanText.search(/\r?\n/);
  const headerLine =
    firstLineEnd >= 0 ? cleanText.slice(0, firstLineEnd) : cleanText;
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semicolons += 1;
    }
  }
  return semicolons > commas ? ';' : ',';
}

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas/semicolons,
 * auto-detected `,` vs `;` delimiters (for French Excel), escaped quotes (""),
 * and CRLF/LF newlines inside quotes.
 */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(clean);

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v.length > 0)) rows.push(row);
  }
  return rows;
}

/**
 * Matches spreadsheet headers with priority:
 * 1) Exact match against preferred header names
 * 2) Substring match excluding blocked substrings (e.g., never match "Request ID" or "Requesting Team" as "Title")
 */
export function matchExcelHeaderColumn(
  headerValues: string[],
  exactNames: string[],
  containsPatterns: string[],
  excludePatterns: string[],
  fallback: number
): number {
  const normalized = headerValues.map((h) => (h ? h.trim().toLowerCase() : ''));
  for (const name of exactNames) {
    const idx = normalized.findIndex((h) => h === name);
    if (idx > 0) return idx;
  }
  for (const pat of containsPatterns) {
    const idx = normalized.findIndex(
      (h) =>
        h &&
        h.includes(pat) &&
        !excludePatterns.some((ex) => h.includes(ex))
    );
    if (idx > 0) return idx;
  }
  return fallback;
}

/**
 * Parses an uploaded Excel (.xlsx) or CSV file into normalized request rows.
 */
export async function parseExcelWorkbookFile(
  file: File
): Promise<ParsedExcelRequestRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const name = file.name.toLowerCase();
  const workbook = new ExcelJS.Workbook();

  if (name.endsWith('.csv')) {
    const text = await file.text();
    const csvRows = parseCsvRows(text);
    if (csvRows.length < 2) return [];
    const sheet = workbook.addWorksheet('Import');
    for (const cols of csvRows) {
      sheet.addRow(cols);
    }
  } else {
    const buf = await file.arrayBuffer();
    await workbook.xlsx.load(buf);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) return [];

  const headerValues: string[] = [];
  sheet.getRow(1).eachCell((cell, colNumber) => {
    headerValues[colNumber] = cellText(cell.value).toLowerCase();
  });

  const titleCol = matchExcelHeaderColumn(
    headerValues,
    ['title', 'titre', 'request title', 'subject', 'objet', 'summary'],
    ['title', 'titre', 'subject', 'objet', 'request'],
    ['request id', 'id', 'requesting team', 'requester', 'team', 'demandeur'],
    1
  );
  const problemCol = matchExcelHeaderColumn(
    headerValues,
    ['problem', 'problème', 'description', 'need', 'besoin', 'details'],
    ['problem', 'problème', 'description', 'need', 'besoin', 'details'],
    [],
    0
  );
  const teamCol = matchExcelHeaderColumn(
    headerValues,
    ['team', 'équipe', 'requesting team', 'unit', 'unité', 'department'],
    ['team', 'équipe', 'unit', 'unité', 'department', 'département'],
    ['impacted'],
    0
  );
  const requesterCol = matchExcelHeaderColumn(
    headerValues,
    ['requester', 'demandeur', 'owner', 'submitted by', 'name', 'nom'],
    ['requester', 'demandeur', 'submitted by', 'owner', 'name', 'nom'],
    ['team', 'équipe'],
    0
  );
  const priorityCol = matchExcelHeaderColumn(
    headerValues,
    ['priority', 'priorité', 'urgency', 'urgence'],
    ['priority', 'priorité', 'urgency', 'urgence'],
    [],
    0
  );

  const parsed: ParsedExcelRequestRow[] = [];
  for (let rowIdx = 2; rowIdx <= sheet.rowCount && parsed.length < 50; rowIdx++) {
    const row = sheet.getRow(rowIdx);
    const title = titleCol > 0 ? cellText(row.getCell(titleCol).value) : '';
    const problemRaw =
      problemCol > 0 ? cellText(row.getCell(problemCol).value) : '';
    if (title.length < 5) continue;
    const problem =
      problemRaw.length >= 10
        ? problemRaw
        : `${title} — imported from ${file.name}.`;

    const rawRequester =
      requesterCol > 0 ? cellText(row.getCell(requesterCol).value) : '';
    const safeRequester =
      rawRequester.length >= 2
        ? rawRequester
        : rawRequester.length === 1
          ? `${rawRequester}.`
          : 'Excel Import';

    parsed.push({
      title: title.slice(0, 160),
      problem: problem.slice(0, 3000),
      team: normalizeTeam(
        (teamCol > 0 ? cellText(row.getCell(teamCol).value) : '') || 'Ops'
      ),
      requesterName: safeRequester.slice(0, 80),
      priority: normalizePriority(
        priorityCol > 0 ? cellText(row.getCell(priorityCol).value) : ''
      ),
      visibility: 'team',
    });
  }

  return parsed;
}
