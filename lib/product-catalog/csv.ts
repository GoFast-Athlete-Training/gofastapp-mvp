import {
  COMMON_CSV_HEADERS,
  csvHeadersForDomain,
  type ProductDomain,
} from "@/lib/product-catalog/domains";

function csvEscape(cell: string): string {
  if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object" && "toFixed" in value && typeof (value as { toFixed: (n: number) => string }).toFixed === "function") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(String).join("|");
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export function productRowsToCsv(
  domain: ProductDomain,
  rows: Record<string, unknown>[],
): string {
  const headers = csvHeadersForDomain(domain);
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(formatCell(row[h]))).join(","));
  }
  return lines.join("\n");
}

export function productCsvTemplate(domain: ProductDomain): string {
  return csvHeadersForDomain(domain).join(",") + "\n";
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

export function extractProductImportCsv(text: string, domain: ProductDomain): string {
  const stripped = text.replace(/```(?:csv)?/gi, "").trim();
  const lines = stripped.split(/\r?\n/);
  const need = COMMON_CSV_HEADERS[1]!.toLowerCase();
  const start = lines.findIndex((line) => {
    const t = line.trim();
    if (!t || t.startsWith("#")) return false;
    const cells = parseCsvLine(t).map((c) => c.trim().toLowerCase());
    return cells.includes("name") && cells.includes(need);
  });
  if (start < 0) return stripped;
  return lines
    .slice(start)
    .filter((line) => {
      const t = line.trim();
      return t.length > 0 && !t.startsWith("#");
    })
    .join("\n");
}

export function parseProductCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]!);
  const out: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? "";
    });
    out.push(row);
  }
  return out;
}

export function csvRecordToProductBody(
  record: Record<string, string>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === "") continue;
    body[k] = v;
  }
  return body;
}