import type { GameFormat, GameMode, QuestionItem } from '../shared/types';

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: Array<{
    sheetId: number;
    title: string;
    gid?: string;
    rowCount: number;
    columnCount: number;
  }>;
}

export interface SheetColumnMapping {
  modeCol: number;
  categoryCol: number;
  promptCol: number;
  choiceACol: number;
  choiceBCol: number;
  choiceCCol: number;
  choiceDCol: number;
  correctCol: number;
  pointsCol: number;
  timeCol: number;
  noteCol: number;
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractSheetGid(input: string): string | null {
  const match = input.match(/[?&#]gid=(\d+)/);
  return match?.[1] || null;
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      errBody?.error?.message ||
      `Google Sheets API error (${res.status}). Make sure you have access to this spreadsheet.`;
    throw new Error(msg);
  }
  const data = await res.json();
  return {
    spreadsheetId,
    title: data?.properties?.title || 'Untitled Spreadsheet',
    sheets: (data?.sheets || []).map((s: any) => ({
      sheetId: s?.properties?.sheetId ?? 0,
      title: s?.properties?.title ?? 'Sheet',
      gid:
        s?.properties?.sheetId !== undefined
          ? String(s.properties.sheetId)
          : undefined,
      rowCount: s?.properties?.gridProperties?.rowCount ?? 100,
      columnCount: s?.properties?.gridProperties?.columnCount ?? 12,
    })),
  };
}

export async function fetchSheetValues(
  spreadsheetId: string,
  sheetTitle: string,
  accessToken: string
): Promise<string[][]> {
  const range = `'${sheetTitle.replace(/'/g, "''")}'!A1:Z500`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `Failed to read tab "${sheetTitle}".`
    );
  }
  const data = await res.json();
  return Array.isArray(data.values) ? data.values : [];
}

export interface PublicSheetResponse {
  spreadsheetId: string;
  title: string;
  csv: string;
  tabs: Array<{ gid: string; title: string }>;
  activeGid: string | null;
}

export async function fetchPublicSpreadsheet(
  spreadsheetId: string,
  options?: { gid?: string | null; sheetTitle?: string | null }
): Promise<PublicSheetResponse> {
  const res = await fetch('/api/sheets/public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spreadsheetId,
      gid: options?.gid || undefined,
      sheetTitle: options?.sheetTitle || undefined,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data?.error || 'Could not load public Google Sheet.'
    ) as Error & { requiresAuth?: boolean };
    err.requiresAuth = Boolean(data?.requiresAuth);
    throw err;
  }
  return data as PublicSheetResponse;
}

export function autoDetectColumnMapping(headers: string[]): SheetColumnMapping {
  const norm = headers.map((h) => String(h || '').trim().toLowerCase());
  const used = new Set<number>();

  const findCol = (patterns: RegExp[]): number => {
    const idx = norm.findIndex(
      (h, colIdx) => !used.has(colIdx) && patterns.some((re) => re.test(h))
    );
    if (idx >= 0) {
      used.add(idx);
      return idx;
    }
    return -1;
  };

  // Detect named columns first so none of them collide with choice columns
  const promptCol = findCol([/question/, /prompt/, /clue/, /title/]);
  const categoryCol = findCol([/category/, /topic/, /round/, /subject/]);
  const pointsCol = findCol([/point/, /score/, /value/, /pts/, /dollar/, /\$/]);
  const correctCol = findCol([/correct/, /^answer$/, /solution/, /key/]);
  const modeCol = findCol([/mode/, /type/, /format/, /game/]);
  const timeCol = findCol([/time/, /sec/, /timer/, /duration/]);
  const noteCol = findCol([/note/, /hint/, /host/]);

  const choiceACol = findCol([/^a$/, /choice\s*a/, /option\s*a/, /choice\s*1/, /option\s*1/, /ans\s*1/]);
  const choiceBCol = findCol([/^b$/, /choice\s*b/, /option\s*b/, /choice\s*2/, /option\s*2/, /ans\s*2/]);
  const choiceCCol = findCol([/^c$/, /choice\s*c/, /option\s*c/, /choice\s*3/, /option\s*3/, /ans\s*3/]);
  const choiceDCol = findCol([/^d$/, /choice\s*d/, /option\s*d/, /choice\s*4/, /option\s*4/, /ans\s*4/]);

  return {
    modeCol,
    categoryCol,
    promptCol: promptCol >= 0 ? promptCol : 0,
    choiceACol,
    choiceBCol,
    choiceCCol,
    choiceDCol,
    correctCol,
    pointsCol,
    timeCol,
    noteCol,
  };
}

function normalizeMode(
  raw: string | undefined,
  choices: string[],
  preferredFormat?: GameFormat
): GameMode {
  const val = (raw || '').trim().toLowerCase();
  if (val.includes('buzz') || val.includes('jeopardy')) {
    return 'buzzer';
  }
  if (val.includes('trivia') || val.includes('choice') || val.includes('quiz')) {
    return choices.length >= 2 ? 'trivia' : 'buzzer';
  }
  if (preferredFormat === 'jeopardy') {
    return 'buzzer';
  }
  return choices.length >= 2 ? 'trivia' : 'buzzer';
}

function resolveCorrectIndex(raw: string | undefined, choices: string[]): number | null {
  if (!raw) return null;
  const val = raw.trim();
  if (!val) return null;

  const upper = val.toUpperCase();
  if (upper === 'A' || upper === '1') return choices[0] ? 0 : null;
  if (upper === 'B' || upper === '2') return choices[1] ? 1 : null;
  if (upper === 'C' || upper === '3') return choices[2] ? 2 : null;
  if (upper === 'D' || upper === '4') return choices[3] ? 3 : null;

  const exactIdx = choices.findIndex(
    (c) => c.trim().toLowerCase() === val.toLowerCase()
  );
  if (exactIdx >= 0) return exactIdx;

  return null;
}

export function parseRowsToQuestions(
  rows: string[][],
  mapping: SheetColumnMapping,
  hasHeaderRow = true,
  preferredFormat?: GameFormat
): QuestionItem[] {
  const dataRows = hasHeaderRow ? rows.slice(1) : rows;
  const questions: QuestionItem[] = [];

  dataRows.forEach((row, idx) => {
    const getCell = (col: number) =>
      col >= 0 && col < row.length ? String(row[col] ?? '').trim() : '';

    const prompt = getCell(mapping.promptCol);
    if (!prompt) return;

    const rawChoices = [
      getCell(mapping.choiceACol),
      getCell(mapping.choiceBCol),
      getCell(mapping.choiceCCol),
      getCell(mapping.choiceDCol),
    ].filter((c) => c.length > 0);

    const mode = normalizeMode(getCell(mapping.modeCol), rawChoices, preferredFormat);
    const category = getCell(mapping.categoryCol) || 'General';
    const correctRaw = getCell(mapping.correctCol);
    const correctIndex =
      mode === 'trivia' ? resolveCorrectIndex(correctRaw, rawChoices) : null;

    const pointsRaw = getCell(mapping.pointsCol).replace(/[$,\s]/g, '');
    const parsedPoints = parseInt(pointsRaw, 10);
    const points =
      Number.isFinite(parsedPoints) && parsedPoints > 0
        ? Math.min(5000, parsedPoints)
        : 200;

    const parsedTime = parseInt(getCell(mapping.timeCol), 10);
    const timeLimitSec =
      Number.isFinite(parsedTime) && parsedTime >= 5
        ? Math.min(180, parsedTime)
        : 25;

    const explicitNote = getCell(mapping.noteCol);
    // In Jeopardy / buzzer layout (Category | Points | Question | Correct),
    // the Correct column holds the answer text shown privately to the Host & revealed on stage.
    const hostNote =
      mode === 'buzzer'
        ? explicitNote && correctRaw && explicitNote !== correctRaw
          ? `${correctRaw} — ${explicitNote}`
          : correctRaw || explicitNote
        : explicitNote;

    questions.push({
      id: `sheet-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      mode,
      category,
      prompt,
      choices: mode === 'trivia' ? rawChoices : [],
      correctIndex,
      points,
      timeLimitSec,
      hostNote: hostNote || undefined,
    });
  });

  return questions;
}

export function parseDelimitedText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return [];

  // Detect delimiter from first unquoted line
  const firstLine = cleaned.split(/\r?\n/)[0] || '';
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '"') {
      if (inQuotes && cleaned[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      row.push(current.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }

  row.push(current.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}
