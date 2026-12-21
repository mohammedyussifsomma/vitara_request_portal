import type ExcelJS from 'exceljs';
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

function normalizeTeam(raw: string): TeamName {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('operation') || lower === 'ops') return 'Ops';
  if (lower.includes('business') || lower === 'bd') return 'BD';
  for (const t of TEAMS) {
    if (t.toLowerCase() === lower) return t;
  }
  return 'Ops';
}

function normalizePriority(
  raw: string
): ParsedExcelRequestRow['priority'] {
  const upper = raw.toUpperCase();
  if (upper.includes('P1')) return 'Requester scored P1';
  if (upper.includes('P2')) return 'Requester scored P2';
  if (upper.includes('P3')) return 'Requester scored P3';
  return 'Not yet assigned';
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') {
    return val.text.trim();
  }
  if (typeof val === 'object' && 'result' in val && val.result !== undefined) {
    return String(val.result).trim();
  }
  return '';
}

/**
 * Exports a styled 4-sheet Excel (.xlsx) workbook containing Requests, Roadmap,
 * Vision & Priorities, and Executive KPI Summary with formula-injection protection.
 */
export async function exportPortalWorkbook(
  requests: RequestRecord[],
  roadmap: RoadmapItem[],
  vision: VisionConfig
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VitaraRequestPortal';
  workbook.created = new Date();

  const reqSheet = workbook.addWorksheet('Requests');
  reqSheet.columns = [
    { header: 'ID', key: 'displayId', width: 12 },
    { header: 'Title', key: 'title', width: 44 },
    { header: 'Team', key: 'team', width: 16 },
    { header: 'Requester', key: 'requester', width: 22 },
    { header: 'Status', key: 'status', width: 15 },
    { header: 'Priority', key: 'priority', width: 20 },
    { header: 'Timing Type', key: 'timingType', width: 16 },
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
      team: sanitizeSpreadsheetValue(r.team),
      requester: sanitizeSpreadsheetValue(r.requesterName),
      status: sanitizeSpreadsheetValue(r.status),
      priority: sanitizeSpreadsheetValue(r.priority),
      timingType: sanitizeSpreadsheetValue(r.timingType),
      timing: sanitizeSpreadsheetValue(
        r.timingType === 'not_estimated'
          ? 'Not estimated'
          : r.timingLabel ?? ''
      ),
      nextReview: sanitizeSpreadsheetValue(r.nextReview ?? ''),
      aiScore: r.aiAssessment?.alignmentScore ?? '',
      aiTier: sanitizeSpreadsheetValue(r.aiAssessment?.alignmentTier ?? ''),
      units: sanitizeSpreadsheetValue(r.impactedUnitNames.join(', ')),
      compliance: r.complianceCheck ? 'Flagged' : 'Clear',
      latestUpdate: sanitizeSpreadsheetValue(r.latestUpdate),
      problem: sanitizeSpreadsheetValue(r.problem),
    });
  }

  const rmSheet = workbook.addWorksheet('Roadmap');
  rmSheet.columns = [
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
      team: sanitizeSpreadsheetValue(item.ownerTeam),
      status: sanitizeSpreadsheetValue(item.status),
      pillar: sanitizeSpreadsheetValue(item.pillar),
      description: sanitizeSpreadsheetValue(item.description),
    });
  }

  const visSheet = workbook.addWorksheet('Vision & Priorities');
  visSheet.columns = [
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
      ownerTeam: sanitizeSpreadsheetValue(p.ownerTeam),
      weight: p.weight,
      description: sanitizeSpreadsheetValue(p.description),
    });
  }

  const kpiSheet = workbook.addWorksheet('Summary KPIs');
  kpiSheet.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 20 },
  ];
  kpiSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  kpiSheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F3D28' },
  };
  kpiSheet.addRow({ metric: 'Total Requests', value: requests.length });
  kpiSheet.addRow({
    metric: 'Open Requests',
    value: requests.filter(
      (r) => !['Done', 'Declined', 'Withdrawn'].includes(r.status)
    ).length,
  });
  kpiSheet.addRow({
    metric: 'Committed Delivery Items',
    value: requests.filter((r) => r.timingType === 'committed').length,
  });
  kpiSheet.addRow({
    metric: 'Compliance Flagged',
    value: requests.filter((r) => r.complianceCheck).length,
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vitara-request-portal-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Parses an uploaded .xlsx or .csv file into validated bulk request preview rows.
/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas, escaped quotes (""),
 * and CRLF/LF newlines inside quotes.
 */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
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
    } else if (ch === ',') {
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

  const findCol = (patterns: string[], fallback: number): number => {
    const idx = headerValues.findIndex(
      (h) => h && patterns.some((p) => h.includes(p))
    );
    return idx > 0 ? idx : fallback;
  };

  const titleCol = findCol(['title', 'request', 'subject'], 1);
  const problemCol = findCol(['problem', 'description', 'need', 'details'], 0);
  const teamCol = findCol(['team', 'unit', 'department'], 0);
  const requesterCol = findCol(['requester', 'owner', 'submitted by', 'name'], 0);
  const priorityCol = findCol(['priority', 'urgency'], 0);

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

    parsed.push({
      title: title.slice(0, 160),
      problem: problem.slice(0, 3000),
      team: normalizeTeam(
        (teamCol > 0 ? cellText(row.getCell(teamCol).value) : '') || 'Ops'
      ),
      requesterName: (
        (requesterCol > 0 ? cellText(row.getCell(requesterCol).value) : '') ||
        'Excel Import'
      ).slice(0, 80),
      priority: normalizePriority(
        priorityCol > 0 ? cellText(row.getCell(priorityCol).value) : ''
      ),
      visibility: 'team',
    });
  }

  return parsed;
}
