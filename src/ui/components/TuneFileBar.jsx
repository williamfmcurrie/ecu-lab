/**
 * Save the calibration as JSON, or load one back. The file is the tables; loading it
 * is undoable, and a file that is not a tune is refused with the reason.
 */

import React, { useRef, useState } from 'react';

import { ACTIONS } from '../state/reducer.js';
import { useStore } from '../state/StoreProvider.jsx';
import { exportTune, parseTune, serialiseTune } from '../tuneFile.js';
import { Note } from '../primitives/Note.jsx';
import { T } from '../theme.js';

export function TuneFileBar() {
  const [state, dispatch] = useStore();
  const [error, setError] = useState('');
  const input = useRef(null);

  const save = () => {
    const blob = new Blob([serialiseTune(exportTune(state))], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ecu-lab-tune.json';
    a.click();
    URL.revokeObjectURL(url);
    setError('');
  };

  const load = async (file) => {
    const text = await file.text();
    const parsed = parseTune(text);
    if (parsed.ok === false) { setError(parsed.error); return; }
    setError('');
    dispatch({ type: ACTIONS.LOAD_TUNE, tune: parsed.tune });
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <button type="button" onClick={save} style={btn}>Save tune JSON</button>
      <button type="button" onClick={() => input.current?.click()} style={btn}>Load tune JSON</button>
      <input
        ref={input} type="file" accept="application/json,.json" aria-label="Tune JSON"
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ''; }}
      />
      {error && <div style={{ flexBasis: '100%' }}><Note tone="warn">{error}</Note></div>}
      <span style={{ fontSize: 11, color: T.ink2 }}>VE, spark, fuel, ECU, boost and the VTEC / VTC settings.</span>
    </div>
  );
}

const btn = {
  padding: '7px 10px', borderRadius: 8, fontWeight: 800, fontSize: 11, cursor: 'pointer',
  border: `1px solid ${T.line}`, background: T.panel2, color: T.ink,
};
