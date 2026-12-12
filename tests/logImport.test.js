import { describe, expect, it } from 'vitest';

import { parseCsvLog, parseLinkLlg, parseLogFile } from '../src/ui/logs/parseLog.js';
import { parseTune, exportTune, TUNE_FILE_KIND, TUNE_FILE_VERSION } from '../src/ui/tuneFile.js';

describe('CSV and OBD logs', () => {
  it('reads RPM, MAP, lambda and timing under ordinary headers', () => {
    const text = 'Time,Engine Speed,MAP,Lambda,Ignition Timing,Injector Duty\n0,800,35,1.00,12,2\n0.1,3000,95,0.88,22,40\n';
    const log = parseCsvLog(text);
    expect(log.ok).toBe(true);
    if (!log.ok) return;
    expect(log.rows).toHaveLength(2);
    expect(log.rows[1].rpm).toBe(3000);
    expect(log.rows[1].mapKpa).toBe(95);
    expect(log.rows[1].lambda).toBeCloseTo(0.88);
    expect(log.rows[1].timing).toBe(22);
    expect(log.rows[1].duty).toBe(40);
  });

  it('says when there is no RPM column', () => {
    const log = parseCsvLog('Foo,Bar\n1,2\n');
    expect(log.ok).toBe(false);
    if (log.ok !== false) return;
    expect(log.error).toMatch(/RPM/);
  });
});

describe('Link .llg', () => {
  it('refuses a file that is not a Link log', () => {
    const buf = new Uint8Array(64);
    buf.set([0, 0, 0, 0, 0x58, 0x58, 0x58]);
    const log = parseLinkLlg(buf);
    expect(log.ok).toBe(false);
    if (log.ok !== false) return;
    expect(log.error).toMatch(/lf3/);
  });

  it('reads a minimal lf3 log with an RPM channel', () => {
    const name = 'RPM';
    const header = 0x80;
    const block = header;
    const bytes = new Uint8Array(block + 408 + 8 * 4);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, header, true);
    bytes[4] = 0x6c; bytes[5] = 0x66; bytes[6] = 0x33; // lf3
    view.setUint32(block, 0, true);
    view.setUint32(block + 4, 1, true);
    for (let i = 0; i < name.length; i++) bytes[block + 8 + i * 2] = name.charCodeAt(i);
    const data = block + 408;
    [[0, 800], [0.1, 2000], [0.2, 4000], [0.3, 6000]].forEach(([t, rpm], i) => {
      view.setFloat32(data + i * 8, rpm, true);
      view.setFloat32(data + i * 8 + 4, t, true);
    });
    const log = parseLinkLlg(bytes);
    expect(log.ok).toBe(true);
    if (!log.ok) return;
    expect(log.rows.length).toBeGreaterThanOrEqual(3);
    expect(log.rows[0].rpm).toBeCloseTo(800, 0);
  });

  it('rejects an unknown extension', () => {
    const log = parseLogFile('pull.xlsx', new ArrayBuffer(8));
    expect(log.ok).toBe(false);
  });
});

describe('tune JSON', () => {
  const state = {
    build: { presetId: 'k20a-dc5', boostCurve: [0, 0, 0, 0, 0, 0, 0, 0], mafScalar: 1, engineConfig: { vtec: { crossoverRpm: 6000 }, vtcOffsetDeg: 4 } },
    tune: { ve: [[80, 81]], timing: [[10, 12]], afr: [[14.7, 12.8]], ecu: { idle: {} }, layout: null },
  };

  it('round-trips a tune and refuses something else', () => {
    const text = JSON.stringify(exportTune(state));
    const parsed = parseTune(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.tune.ve).toEqual([[80, 81]]);
    expect(parsed.tune.vtecCrossoverRpm).toBe(6000);
    expect(parsed.tune.vtcOffsetDeg).toBe(4);
    const nope = parseTune(JSON.stringify({ kind: 'other' }));
    expect(nope.ok).toBe(false);
    expect(exportTune(state).kind).toBe(TUNE_FILE_KIND);
    expect(exportTune(state).version).toBe(TUNE_FILE_VERSION);
  });
});
