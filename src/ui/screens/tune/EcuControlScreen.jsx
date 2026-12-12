/**
 * TUNE's engine management views that have no base table of their own — BOOST, VVT,
 * IDLE, PROTECT and TORQUE — each a live status strip over its settings.
 *
 * The status strip reads the running engine, so a tuner sees what the controller is
 * doing while they change how it does it. Nothing here computes anything: the values
 * come from the ECU's own state in the LIVE model.
 */

import React from 'react';

import { VVT_OPTS, presetById } from '../../../sim/index.js';
import { camWords, fixedCamNote, hondaValveTrain } from '../../camCopy.js';
import { EcuSection } from '../../components/ecu/EcuSection.jsx';
import { Note } from '../../primitives/Note.jsx';
import { StatTile } from '../../primitives/StatTile.jsx';
import { useBuild, useSession } from '../../state/StoreProvider.jsx';

import styles from './EcuControlScreen.module.css';


/**
 * @param {object} props
 * @param {'boost'|'vvt'|'idle'|'protect'|'torque'|'nitrous'} props.section
 * @param {string} props.title
 * @param {React.ElementType} props.icon
 * @param {Record<string, number>|null} props.liveVars
 * @returns {React.ReactElement}
 */
export function EcuControlScreen({ section, title, icon, liveVars }) {
  const [build] = useBuild();
  const [session] = useSession();
  const live = session.live;
  const e = live?.ecu;
  const row = e?.log?.[e.log.length - 1];
  const running = !!(live?.running && row);
  const preset = build.presetId ? presetById(build.presetId) : null;
  const words = camWords(preset);
  const train = hondaValveTrain(preset);
  const vvt = VVT_OPTS.find((o) => o.id === (build.engineConfig?.vvt ?? 'none')) ?? VVT_OPTS[0];

  const tiles = {
    boost: running && build.turboOn ? [
      ['Boost', row.boost.toFixed(1), 'psi'], ['Target', row.boostTarget.toFixed(1), 'psi'],
      ['Wastegate', row.wgDuty.toFixed(0), '%'],
    ] : null,
    vvt: running && vvt.intake ? [
      [words.intakeLive, row.camIn.toFixed(1), '°'], [words.targetLive, row.camInTarget.toFixed(1), '°'],
      ...(vvt.exhaust ? [[words.exhaustLive, row.camEx.toFixed(1), '°']] : []),
    ] : null,
    idle: running ? [
      ['Engine', String(row.rpm), 'rpm'], ['Target', String(row.idleTarget), 'rpm'],
      ['Idle air', row.idleAir.toFixed(1), '%'],
    ] : null,
    protect: running ? [
      ['Active', e.protect.length ? e.protect.join(', ') : 'none', ''],
      ['Limp', e.limp ?? 'no', ''],
    ] : null,
    torque: running ? [
      ['Crank torque', String(row.torque), 'Nm'], ['Spark', row.timing.toFixed(1), '°'],
    ] : null,
    nitrous: running && build.nitrous ? [
      ['Nitrous', row.nitrous.toFixed(2), 'lb/min'], row.bottle > 0 ? ['Bottle', String(row.bottle), 'psi'] : ['Bottle', 'empty', ''],
      ['Spark', row.timing.toFixed(1), '°'],
    ] : null,
  }[section];

  return (
    <div className={styles.wrap}>
      {tiles && (
        <div className={styles.tiles} aria-label="Live">
          {tiles.map(([label, value, unit]) => (
            <StatTile key={label} label={label} value={value} unit={unit} />
          ))}
        </div>
      )}
      {section === 'boost' && !build.turboOn && (
        <div className={styles.note}><Note>{build.blowerId
          ? 'A supercharger has no wastegate for these settings to drive: its boost is set by its pulley, on BUILD → INDUCTION. Overboost protection works against the wastegate target too, so it does not act on a supercharger; knock control and the rev limiter still do.'
          : 'No turbo fitted — these settings take effect once one is, on BUILD → INDUCTION.'}</Note></div>
      )}
      {section === 'nitrous' && !build.nitrous && (
        <div className={styles.note}><Note>No nitrous kit fitted — these settings take effect once one is, on BUILD → INDUCTION.</Note></div>
      )}
      {section === 'vvt' && train && vvt.intake && (
        <div className={styles.note}><Note><b>{train.label}.</b> {train.detail}</Note></div>
      )}
      {section === 'vvt' && !vvt.intake && (
        <div className={styles.note}><Note>{fixedCamNote(preset)}</Note></div>
      )}
      <EcuSection section={section} title={title} icon={icon} liveVars={liveVars} />
    </div>
  );
}
