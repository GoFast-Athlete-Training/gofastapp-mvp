import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import { parseCsvRow } from "@/lib/training/parse-plan-week-csv-shared";
import {
  imprintRacePlanBlock,
  parseBandHalfWidthFromCsv,
  targetPaceMidpointFromBand,
} from "@/lib/races/race-plan-pace-imprint";
import { RacePlanParseError, type RacePlanBlock } from "@/lib/races/race-plan-types";

function nonEmptyLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function normalizeHeaderCell(cell: string): string {
  return cell.trim().toLowerCase().replace(/\s+/g, "_");
}

function isMileCsvHeaderLine(line: string): boolean {
  const cells = parseCsvRow(line).map(normalizeHeaderCell);
  return cells.includes("mile_start") && cells.includes("mile_end");
}

/** First data row looks like start,end,... without a header row. */
function isMileCsvDataRow(line: string): boolean {
  const cells = parseCsvRow(line);
  if (cells.length < 2) return false;
  const start = parseFloat(cells[0]!);
  const end = parseFloat(cells[1]!);
  return Number.isFinite(start) && Number.isFinite(end);
}

export function looksLikeRacePlanMileCsv(sourceText: string): boolean {
  const lines = nonEmptyLines(sourceText);
  if (lines.length === 0) return false;
  if (isMileCsvHeaderLine(lines[0]!)) return true;
  return isMileCsvDataRow(lines[0]!);
}

function colIndex(headers: string[], ...names: string[]): number {
  for (const name of names) {
    const i = headers.indexOf(name);
    if (i >= 0) return i;
  }
  return -1;
}

function cellAt(cells: string[], index: number): string {
  if (index < 0 || index >= cells.length) return "";
  return cells[index]!.trim();
}

function paceLooksValid(pace: string): boolean {
  if (!pace.trim()) return false;
  try {
    parsePaceToSecondsPerMile(pace.trim());
    return true;
  } catch {
    return false;
  }
}

function blockFromCsvRow(
  cells: string[],
  headers: string[] | null,
  blockIndex: number
): RacePlanBlock | null {
  let mileStartIdx = 0;
  let mileEndIdx = 1;
  let targetPaceIdx = 2;
  let offsetIdx = 3;
  let paceMinIdx = -1;
  let paceMaxIdx = -1;
  let focusIdx = 4;

  if (headers) {
    mileStartIdx = colIndex(headers, "mile_start");
    mileEndIdx = colIndex(headers, "mile_end");
    targetPaceIdx = colIndex(headers, "target_pace");
    offsetIdx = colIndex(headers, "offset", "band_offset");
    paceMinIdx = colIndex(headers, "pace_min");
    paceMaxIdx = colIndex(headers, "pace_max");
    focusIdx = colIndex(headers, "focus", "cue", "instruction");
    if (mileStartIdx < 0 || mileEndIdx < 0) return null;
  }

  const mileStart = parseFloat(cellAt(cells, mileStartIdx));
  const mileEnd = parseFloat(cellAt(cells, mileEndIdx));
  if (!Number.isFinite(mileStart) || !Number.isFinite(mileEnd) || mileEnd <= mileStart) {
    return null;
  }

  const targetPaceRaw = cellAt(cells, targetPaceIdx);
  const offsetRaw = offsetIdx >= 0 ? cellAt(cells, offsetIdx) : "";
  const paceMinRaw = paceMinIdx >= 0 ? cellAt(cells, paceMinIdx) : "";
  const paceMaxRaw = paceMaxIdx >= 0 ? cellAt(cells, paceMaxIdx) : "";

  const explicitMin = paceLooksValid(paceMinRaw);
  const explicitMax = paceLooksValid(paceMaxRaw);
  const hasExplicitBand = explicitMin || explicitMax;

  let paceLow = explicitMin ? paceMinRaw : "";
  let paceHigh = explicitMax ? paceMaxRaw : "";
  if (hasExplicitBand) {
    if (!explicitMin && explicitMax) paceLow = paceMaxRaw;
    if (!explicitMax && explicitMin) paceHigh = paceMinRaw;
  }

  let targetPace = targetPaceRaw;
  let paceBandHalfWidthSecPerMile = parseBandHalfWidthFromCsv(offsetRaw);

  if (hasExplicitBand) {
    const mid = targetPaceMidpointFromBand(paceLow, paceHigh);
    if (mid && !paceLooksValid(targetPace)) targetPace = mid;
  } else if (paceLooksValid(targetPace)) {
    /* imprint fills low/high below */
  } else {
    return null;
  }

  const focus = cellAt(cells, focusIdx);
  const cue = focus || `Block ${blockIndex + 1}`;

  let block: RacePlanBlock = {
    mileStart,
    mileEnd,
    paceLow,
    paceHigh,
    targetPace: paceLooksValid(targetPace) ? targetPace.trim() : undefined,
    paceBandHalfWidthSecPerMile: hasExplicitBand ? undefined : paceBandHalfWidthSecPerMile,
    effort: "",
    instruction: focus,
    cue,
  };

  if (!hasExplicitBand && block.targetPace) {
    block = imprintRacePlanBlock(block);
  }

  return block;
}

export function parseBlocksFromMileCsv(sourceText: string): RacePlanBlock[] {
  const lines = nonEmptyLines(sourceText);
  if (lines.length === 0) return [];

  let headers: string[] | null = null;
  let startLine = 0;
  if (isMileCsvHeaderLine(lines[0]!)) {
    headers = parseCsvRow(lines[0]!).map(normalizeHeaderCell);
    startLine = 1;
  }

  const blocks: RacePlanBlock[] = [];
  for (let i = startLine; i < lines.length; i++) {
    const cells = parseCsvRow(lines[i]!);
    const block = blockFromCsvRow(cells, headers, blocks.length);
    if (block) blocks.push(block);
  }
  return blocks;
}

export function parseRacePlanFromMileCsv(sourceText: string): {
  goal: string;
  primaryRule: string;
  blocks: RacePlanBlock[];
} {
  const blocks = parseBlocksFromMileCsv(sourceText);
  if (blocks.length === 0) {
    throw new RacePlanParseError(
      "Could not parse mile CSV. Use mile_start, mile_end, target_pace, optional offset (±sec/mi band, default 5), and focus."
    );
  }
  return { goal: "", primaryRule: "", blocks };
}

/** Downloadable CSV template — one row per mile block. */
export function racePlanMileCsvTemplate(): string {
  return `mile_start,mile_end,target_pace,offset,focus
0,1,6:58,5,"Clear congestion, establish rhythm"
1,2,7:07,5,"Rosslyn ascent"
`;
}