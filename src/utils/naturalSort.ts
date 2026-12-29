/**
 * Natural sorting & search normalization tailored to Indian EHV / POWERGRID
 * tower numbering schemes:
 *  - Numeric: 1, 2, 10, 100
 *  - Sub-locations / deviations: 42/0, 42/1, 42/2
 *  - Suffixes: 42A, 42B, 42/0A
 *  - Prefixes: Loc 42, T-105, AP-12, Gantry-A, SS-1
 */

export function normalizeTowerKey(input: string): string {
  if (!input) return '';
  return input
    .toUpperCase()
    .replace(/\b(LOC|LOCATION|TOWER|TWR|NO|NUM)\.?\s*/g, '')
    .replace(/[^A-Z0-9/]/g, '')
    .trim();
}

export function normalizeSearchText(input: string): string {
  if (!input) return '';
  return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

const TOKEN_RE = /(\d+)|([a-zA-Z]+)|([/.-])/g;

function tokenize(value: string): (number | string)[] {
  const cleaned = value
    .trim()
    .replace(/^(?:loc(?:ation)?|tower|twr|no\.?)\s*[-:#.]?\s*/i, '');
  const tokens: (number | string)[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(cleaned)) !== null) {
    if (match[1] !== undefined) {
      tokens.push(Number.parseInt(match[1], 10));
    } else if (match[2] !== undefined) {
      tokens.push(match[2].toUpperCase());
    } else if (match[3] !== undefined) {
      tokens.push(match[3]);
    }
  }
  return tokens;
}

/**
 * Comparator giving natural POWERGRID ordering:
 * 1 < 2 < 10 < 42/0 < 42/1 < 42A < AP-2 < AP-12
 */
export function compareTowerLoc(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  const len = Math.max(ta.length, tb.length);

  for (let i = 0; i < len; i++) {
    const va = ta[i];
    const vb = tb[i];
    if (va === undefined) return -1;
    if (vb === undefined) return 1;

    const aIsNum = typeof va === 'number';
    const bIsNum = typeof vb === 'number';

    if (aIsNum && bIsNum) {
      if (va !== vb) return va - vb;
      continue;
    }

    // Numbers sort before letters/prefixes when at the same slot;
    // "/" sub-number separator sorts before letter suffix (42/0 before 42A).
    if (va === '/' && vb !== '/') return -1;
    if (vb === '/' && va !== '/') return 1;
    if (aIsNum && !bIsNum) return -1;
    if (!aIsNum && bIsNum) return 1;

    const cmp = String(va).localeCompare(String(vb));
    if (cmp !== 0) return cmp;
  }

  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Extract a clean display Loc No. from a tower name if no dedicated metadata field exists.
 */
export function extractLocNoFromName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'N/A';

  // Match patterns like "Loc 42/0", "Tower T-105", "AP-12", "42/1A"
  const locMatch = trimmed.match(
    /(?:loc(?:ation)?|tower|twr)\s*(?:no\.?)?\s*[-:#.]?\s*([A-Z0-9]+(?:\/[A-Z0-9]+)?(?:[-][A-Z0-9]+)?)/i
  );
  if (locMatch?.[1]) {
    return locMatch[1].toUpperCase();
  }

  const apMatch = trimmed.match(/\b((?:AP|T|G|SS|LOC)[-_]?\d+[A-Z]?(?:\/\d+[A-Z]?)?)\b/i);
  if (apMatch?.[1]) {
    return apMatch[1].toUpperCase();
  }

  const numSlashMatch = trimmed.match(/\b(\d+\/\d+[A-Z]?)\b/i);
  if (numSlashMatch?.[1]) {
    return numSlashMatch[1].toUpperCase();
  }

  const shortToken = trimmed.match(/^(\d+[A-Z]?)(?:\b|\s|$)/i);
  if (shortToken?.[1]) {
    return shortToken[1].toUpperCase();
  }

  return trimmed.length > 20 ? trimmed.slice(0, 20) : trimmed;
}
