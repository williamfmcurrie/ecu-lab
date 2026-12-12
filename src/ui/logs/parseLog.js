/**
 * Real logs, read defensively.
 *
 * Two shapes a player actually has: a CSV or OBD export (the Jazz) and a Link G4 / G4+ /
 * G4X `.llg` (the DC5). Neither is trusted. A file that is not one of those comes back
 * as `{ ok: false, error }` with a reason, and nothing downstream sees a half-parsed row.
 *
 * The Link layout follows the published interoperability notes (magic `lf3` at byte 4,
 * UTF-16 channel names, float32 value/time pairs). A file with the marker but no
 * readable channel is an error, not an empty chart.
 */

/** @typedef {{ t: number, rpm: number|null, mapKpa: number|null, lambda: number|null, afr: number|null, timing: number|null, knock: number|null, duty: number|null }} LogRow */

const ALIASES = {
  rpm: ['rpm', 'engine rpm', 'engine speed', 'eng speed', 'revs'],
  mapKpa: ['map', 'manifold pressure', 'map kpa', 'manifold abs pressure'],
  lambda: ['lambda', 'lambda 1', 'wideband', 'o2 lambda', 'wbo2'],
  afr: ['afr', 'air fuel ratio', 'a/f', 'a/f ratio', 'air/fuel'],
  timing: ['ignition timing', 'ignition advance', 'timing', 'spark', 'spark advance', 'ign adv'],
  knock: ['knock', 'knock count', 'knock level', 'knock level 1', 'knock retard'],
  duty: ['injector duty', 'injector duty cycle', 'duty', 'duty cycle', 'inj duty', 'inj dc'],
};

/**
 * @param {string} header
 * @returns {keyof typeof ALIASES|null}
 */
function canonical(header) {
  const h = header.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\(.*?\)/g, '').trim();
  for (const [key, names] of Object.entries(ALIASES)) {
    if (names.includes(h)) return /** @type {keyof typeof ALIASES} */ (key);
  }
  return null;
}

/**
 * @param {string} text
 * @returns {{ ok: true, source: 'csv', rows: LogRow[], channels: string[] } | { ok: false, error: string }}
 */
export function parseCsvLog(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'The file is empty.' };
  }
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('%'));
  if (lines.length < 2) return { ok: false, error: 'A CSV log needs a header row and at least one sample.' };
  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const headers = splitCsv(lines[0], delimiter);
  const cols = headers.map((h) => canonical(h));
  if (!cols.includes('rpm')) {
    return { ok: false, error: 'No RPM column. Expected a header like RPM, Engine Speed, or Revs.' };
  }
  /** @type {LogRow[]} */
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsv(lines[i], delimiter);
    if (cells.length < 2) continue;
    /** @type {LogRow} */
    const row = { t: rows.length * 0.1, rpm: null, mapKpa: null, lambda: null, afr: null, timing: null, knock: null, duty: null };
    cols.forEach((key, ci) => {
      if (!key) return;
      const n = Number(String(cells[ci] ?? '').replace(',', '.'));
      if (Number.isFinite(n)) row[key] = n;
    });
    if (row.rpm == null) continue;
    if (row.lambda == null && row.afr != null && row.afr > 5) row.lambda = row.afr / 14.7;
    if (row.afr == null && row.lambda != null) row.afr = row.lambda * 14.7;
    rows.push(row);
  }
  if (rows.length < 2) return { ok: false, error: 'The RPM column has no numeric samples.' };
  return { ok: true, source: 'csv', rows, channels: headers.filter((_, i) => cols[i]) };
}

/**
 * @param {string} line
 * @param {string} delimiter
 */
function splitCsv(line, delimiter) {
  /** @type {string[]} */
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') { q = !q; continue; }
    if (ch === delimiter && !q) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {{ ok: true, source: 'llg', rows: LogRow[], channels: string[] } | { ok: false, error: string }}
 */
export function parseLinkLlg(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 32) return { ok: false, error: 'The file is too small to be a Link log.' };
  const magic = String.fromCharCode(bytes[4], bytes[5], bytes[6]);
  if (magic !== 'lf3') {
    return {
      ok: false,
      error: `Not a Link .llg log. Byte 4 should be the marker "lf3"; this file starts "${magic.replace(/[^\x20-\x7e]/g, '?')}". G4, G4+ and G4X logs from PCLink use that marker. A CSV export can be loaded too.`,
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** @type {{ name: string, samples: { t: number, v: number }[] }[]} */
  const found = [];
  const start = Math.min(bytes.byteLength - 16, Math.max(16, view.getUint32(0, true)));
  for (let i = Math.min(start, bytes.byteLength - 420); i < bytes.byteLength - 420; i += 2) {
    if (view.getUint32(i, true) !== 0) continue;
    const id = view.getUint32(i + 4, true);
    if (id === 0 || id > 100000) continue;
    const name = readUtf16(bytes, i + 8, 100);
    const unit = readUtf16(bytes, i + 208, 40);
    if (!name || name.length < 2 || name.length > 48) continue;
    if (/[^\x20-\x7e]/.test(name) || (unit && /[^\x20-\x7e/%°.µ]/.test(unit))) continue;
    const samples = readPairs(view, i + 408);
    if (samples.length < 2) continue;
    found.push({ name, samples });
    i += 400;
  }
  if (!found.length) {
    return { ok: false, error: 'This file has a Link header but no readable channels. It may be truncated, or a newer .llgx log this viewer does not read yet. Export CSV from PCLink and load that.' };
  }
  return alignChannels(found);
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} chars
 */
function readUtf16(bytes, offset, chars) {
  let s = '';
  for (let i = 0; i < chars && offset + i * 2 + 1 < bytes.byteLength; i++) {
    const c = bytes[offset + i * 2] | (bytes[offset + i * 2 + 1] << 8);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
}

/**
 * @param {DataView} view
 * @param {number} offset
 */
function readPairs(view, offset) {
  /** @type {{ t: number, v: number }[]} */
  const out = [];
  let lastT = -Infinity;
  for (let p = offset; p + 8 <= view.byteLength && out.length < 200000; p += 8) {
    const v = view.getFloat32(p, true);
    const t = view.getFloat32(p + 4, true);
    if (!Number.isFinite(v) || !Number.isFinite(t)) break;
    if (t < lastT - 0.05 || t > 100000 || Math.abs(v) > 1e7) break;
    // A channel block ends when the next header's zeros show up as a time of 0 after real data.
    if (out.length > 4 && t === 0 && lastT > 1) break;
    out.push({ t, v });
    lastT = t;
  }
  return out;
}

/**
 * @param {{ name: string, samples: { t: number, v: number }[] }[]} found
 * @returns {{ ok: true, source: 'llg', rows: LogRow[], channels: string[] } | { ok: false, error: string }}
 */
function alignChannels(found) {
  const byKey = {};
  for (const ch of found) {
    const key = canonical(ch.name);
    if (key && !byKey[key]) byKey[key] = ch;
  }
  const rpm = byKey.rpm;
  if (!rpm) {
    return { ok: false, error: `No RPM channel in this Link log. Found: ${found.map((c) => c.name).slice(0, 8).join(', ') || 'none'}.` };
  }
  /** @type {LogRow[]} */
  const rows = rpm.samples.filter((s) => s.v > 0).map((s) => {
    const at = (ch) => (ch ? nearest(ch.samples, s.t) : null);
    const lambda = at(byKey.lambda);
    const afr = at(byKey.afr);
    return {
      t: s.t,
      rpm: s.v,
      mapKpa: at(byKey.mapKpa),
      lambda: lambda ?? (afr != null && afr > 5 ? afr / 14.7 : null),
      afr: afr ?? (lambda != null ? lambda * 14.7 : null),
      timing: at(byKey.timing),
      knock: at(byKey.knock),
      duty: at(byKey.duty),
    };
  });
  if (rows.length < 2) return { ok: false, error: 'The RPM channel has fewer than two samples.' };
  return { ok: true, source: 'llg', rows, channels: found.map((c) => c.name) };
}

/**
 * @param {{ t: number, v: number }[]} samples
 * @param {number} t
 */
function nearest(samples, t) {
  let best = samples[0];
  let bestD = Math.abs(best.t - t);
  for (let i = 1; i < samples.length; i++) {
    const d = Math.abs(samples[i].t - t);
    if (d < bestD) { best = samples[i]; bestD = d; }
    if (samples[i].t > t && d > bestD) break;
  }
  return bestD < 0.5 ? best.v : null;
}

/**
 * @param {string} name
 * @param {ArrayBuffer} buffer
 */
export function parseLogFile(name, buffer) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.llg') || lower.endsWith('.llg5') || lower.endsWith('.llgx')) return parseLinkLlg(buffer);
  if (lower.endsWith('.csv') || lower.endsWith('.txt') || lower.endsWith('.log')) {
    const text = new globalThis.TextDecoder('utf-8', { fatal: false }).decode(buffer);
    return parseCsvLog(text);
  }
  return { ok: false, error: 'Use a Link .llg log or a CSV / OBD text log. Other formats are not read.' };
}
