/**
 * DYNO > LOGS. A real Link .llg or a CSV / OBD log, next to the last simulated pull.
 *
 * Parsing lives in logs/parseLog.js and fails closed: a bad file is a sentence, not a
 * chart of NaNs. The log stays in this screen. It does not rewrite the calibration.
 */

import React, { useState } from 'react';

import { FileUp } from 'lucide-react';

import { useSession } from '../../state/StoreProvider.jsx';
import { parseLogFile } from '../../logs/parseLog.js';
import { Note } from '../../primitives/Note.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { T } from '../../theme.js';

/**
 * @param {import('../../logs/parseLog.js').LogRow[]} rows
 * @param {'mapKpa'|'lambda'|'afr'|'timing'|'knock'|'duty'} key
 */
function series(rows, key) {
  return rows.filter((r) => r.rpm != null && r[key] != null && Number.isFinite(r[key]));
}

/**
 * @param {{ pts: { x: number, y: number }[], color: string }} props
 */
function Poly({ pts, color }) {
  if (pts.length < 2) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const W = 360;
  const H = 120;
  const X = (x) => (x1 === x0 ? W / 2 : ((x - x0) / (x1 - x0)) * (W - 8) + 4);
  const Y = (y) => (y1 === y0 ? H / 2 : H - 4 - ((y - y0) / (y1 - y0)) * (H - 8));
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="120" role="img">
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  );
}

/** @param {import('../../logs/parseLog.js').LogRow[]} rows */
function summary(rows) {
  const rpm = rows.map((r) => r.rpm).filter((n) => n != null);
  const knock = rows.map((r) => r.knock).filter((n) => n != null);
  return {
    n: rows.length,
    rpm: rpm.length ? `${Math.round(Math.min(...rpm))}–${Math.round(Math.max(...rpm))}` : '—',
    knock: knock.length ? Math.max(...knock).toFixed(2) : '—',
  };
}

export function LogCompareScreen() {
  const [session] = useSession();
  const [log, setLog] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');

  const onFile = async (file) => {
    setError('');
    setName(file.name);
    if (file.size > 20_000_000) {
      setLog(null);
      setError('That file is over 20 MB. Export a shorter log.');
      return;
    }
    const buf = await file.arrayBuffer();
    const parsed = parseLogFile(file.name, buf);
    if (parsed.ok === false) { setLog(null); setError(parsed.error); return; }
    setLog(parsed);
  };

  const pull = session.result?.points ?? null;
  const stats = log ? summary(log.rows) : null;
  /** @type {['timing'|'lambda'|'mapKpa'|'duty'|'knock', string][]} */
  const channels = [
    ['timing', 'Ignition, °'],
    ['lambda', 'Lambda'],
    ['mapKpa', 'MAP, kPa'],
    ['duty', 'Injector duty, %'],
    ['knock', 'Knock'],
  ];

  return (
    <div>
      <Panel>
        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>Real log</div>
        <div style={{ fontSize: 12.5, color: T.ink2, lineHeight: 1.5, marginBottom: 10 }}>
          Drop a Link G4 / G4+ / G4X <b style={{ color: T.ink }}>.llg</b> from the DC5, or a CSV / OBD log from the Jazz.
          RPM is required. MAP, lambda, AFR, ignition, knock and injector duty are shown when the file has them.
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
          <FileUp size={15} />
          Choose a log
          <input
            type="file"
            accept=".llg,.llg5,.llgx,.csv,.txt,.log"
            aria-label="Log file"
            style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
          />
        </label>
      </Panel>
      {error && <Note tone="warn">{error}</Note>}
      {log && stats && (
        <>
          <div style={{ fontSize: 12, color: T.ink2, margin: '8px 0' }}>
            {name} · {log.source.toUpperCase()} · {stats.n} samples · RPM {stats.rpm} · peak knock {stats.knock}
          </div>
          {channels.map(([key, label]) => {
            const pts = series(log.rows, key).map((r) => ({ x: /** @type {number} */ (r.rpm), y: /** @type {number} */ (r[key]) }));
            const sim = pull && key === 'timing'
              ? pull.filter((p) => Number.isFinite(p.timing)).map((p) => ({ x: p.rpm, y: p.timing }))
              : null;
            if (pts.length < 2) return null;
            return (
              <Panel key={key} tight style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', marginBottom: 4 }}>{label}</div>
                <Poly pts={pts} color={T.acc} />
                {sim && sim.length > 1 && (
                  <>
                    <div style={{ fontSize: 10.5, color: T.ink2 }}>Last dyno pull, same axis</div>
                    <Poly pts={sim} color={T.ok} />
                  </>
                )}
              </Panel>
            );
          })}
          {!pull && <Note>Run a dyno pull to overlay the simulated ignition trace on this log.</Note>}
        </>
      )}
    </div>
  );
}
