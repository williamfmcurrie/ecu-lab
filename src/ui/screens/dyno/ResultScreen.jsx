/**
 * DYNO > CURVES (power/torque and AFR/timing traces for the last pull).
 *
 * This is the one DYNO section that also renders WHILE a pull is running — the
 * shell gates it on `running || dynoView === 'result'`, not just the section id,
 * so the player watches the sweep draw live rather than staring at a switcher.
 * That gate lives in EcuLab.jsx, not here: this component only ever renders when
 * it should be visible.
 *
 * `chartData` is the shell's — EcuScreen's own FUEL TRIM chart reads the same
 * memo, so it stays a shell-level computation rather than being repeated per
 * screen. `engineDerived` is the shell's for the same reason (the header's engine
 * label, the audio effect and BUILD's Engine Architecture screen all read it
 * too); `dynoChartMaxRpm` itself has exactly one reader — this screen's two chart
 * axes — so it is computed here off the `engineDerived` prop rather than
 * threaded down as its own value.
 *
 * The ghost lines take each live series' own colour at half opacity rather than a
 * neutral grey. `T.ink3` — what they used to use — was also the axis, tick-label and
 * `afrCommanded` colour, so the previous pull was not too dim to see so much as
 * indistinguishable from the chart's furniture. The axes, tick labels and the
 * `afrCommanded` reference line are now `T.ink2` (issue 79, text contrast): recharts
 * colours a series' legend and tooltip text with its stroke, so a series is text too.
 * Hue now carries series identity and opacity carries time.
 */

import React, { useMemo, useState } from 'react';

import { CartesianGrid, Legend, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { MODEL_DRIVETRAIN_LOSS_PCT, wheelToCrankRounded } from '../../../sim/index.js';
import { resolveBandRpm } from '../../components/eventBands.js';
import { Panel } from '../../primitives/Panel.jsx';
import { useRoadTest } from '../../state/StoreProvider.jsx';
import { T } from '../../theme.js';

import styles from './ResultScreen.module.css';

/** A psi reading, or 0 when the point has none. */
function finitePsi(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Top of the dyno boost axis, psi. A round step so the labels stay whole numbers, with
 * a little headroom over the higher of achieved boost and the target. Zero and NaN
 * still produce a finite axis.
 * @param {number} peakPsi
 * @returns {number}
 */
export function boostChartTop(peakPsi) {
  const peak = finitePsi(peakPsi);
  const step = peak <= 18 ? 5 : 10;
  const top = Math.ceil((Math.max(peak, 0.01) * 1.08) / step) * step;
  return Math.max(step, top);
}

/**
 * One event band. Rendered through `ReferenceArea`'s `shape` so it can carry the
 * focus and ARIA attributes a bare rect cannot.
 *
 * The rect is pointer-transparent on purpose: a click is answered by the chart, from
 * the RPM under the pointer, so where several bands overlap it does not matter which
 * one is uppermost. Keyboard activation has no pointer to read, so it uses the band's
 * own midpoint — by definition inside its span. That transparency is declared here as
 * a presentation attribute (`pointerEvents="none"`), not only in the stylesheet:
 * Vitest applies no CSS, so a CSS-only rule cannot be asserted in a test and every
 * click test would keep passing even if the rule were deleted from the stylesheet.
 * The CSS copy stays too, belt-and-braces, but this attribute is the one that makes
 * the guarantee testable.
 *
 * `onClick` matters for a reason `onKeyDown` alone does not cover: screen readers in
 * browse mode (NVDA, JAWS, VoiceOver) activate a `role="button"` element by
 * dispatching a click, not a keydown. `pointer-events: none` means a real pointer
 * click never reaches this rect — only a programmatic or assistive-technology-
 * dispatched one does — so wiring `onClick` here cannot double-fire with the chart's
 * own click handler.
 *
 * @param {{band: import('../../components/eventBands.js').EventBand,
 *   onSelectRpm: (rpm: number) => void, x?: number, y?: number,
 *   width?: number, height?: number, focusable?: boolean}} props
 * @returns {React.ReactElement}
 */
function Band({ band, onSelectRpm, x, y, width, height, focusable = true }) {
  // `ReferenceArea.render` returns null only when neither `rect` nor `shape` is
  // present; with a `shape` given, a `getRect` that comes back null still reaches
  // here with x/y/width/height all undefined. Rendering that would be a phantom
  // focusable button sitting at the origin.
  if (width == null) return null;
  const activate = () => onSelectRpm(Math.round((band.rpmStart + band.rpmEnd) / 2));
  // A single-point event (rpmStart === rpmEnd) is a real, zero-width span — true to
  // the data — but a zero-width rect is nothing for a sighted mouse user to aim at.
  // Widened here, at paint time only: `eventBands`' span is what the chart-click and
  // log-highlight matching use, and widening it there would make the log highlight
  // RPMs the player never actually clicked.
  const drawnWidth = Math.max(Number(width) || 0, 3);
  const single = band.rpmStart === band.rpmEnd;
  return (
    <rect
      x={x} y={y} width={drawnWidth} height={height}
      className={styles.band} data-tone={band.tone}
      fillOpacity={0.13} strokeOpacity={0.45}
      pointerEvents="none"
      tabIndex={focusable ? 0 : -1} role="button"
      aria-hidden={focusable ? undefined : 'true'}
      aria-label={single
        ? `${band.msg}, at ${band.rpmStart} RPM`
        : `${band.msg}, ${band.rpmStart} to ${band.rpmEnd} RPM`}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        activate();
      }}
    />
  );
}

/**
 * Tooltip for the power chart. Always names wheel and crank, whichever trace is
 * drawn: the plotted line is a view, the row still carries both figures.
 *
 * @param {{active?: boolean, payload?: Array<{payload: object}>, label?: number|string}} props
 * @returns {React.ReactElement|null}
 */
function PowerTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  if (!row) return null;
  return (
    <div className={styles.tip}>
      <div className={styles.tipRpm}>{label} RPM</div>
      <div>Wheel <b>{row.hp}</b> whp</div>
      <div>Crank <b>{row.crankHp}</b> bhp</div>
      <div>Torque <b>{row.torque}</b> lb-ft</div>
      <div>Crank torque <b>{row.crankTorque}</b> lb-ft</div>
    </div>
  );
}

/**
 * @param {object} props
 * @param {Array<object>} props.chartData the shell's, shared with TUNE's ECU screen
 * @param {{redline: number}} props.engineDerived the shell's — see file header
 * @param {string|null} [props.ghostLabel] what to call the comparison series in the
 *   legend, or null/undefined to draw no ghost at all — see `ghostLabel` in runLog.js
 * @param {import('../../components/eventBands.js').EventBand[]} [props.bands]
 * @param {number} [props.wholePullCount] how many findings have no RPM at all
 * @param {(rpm: number|null) => void} [props.onSelectRpm]
 * @param {number} [props.lossPct] drivetrain loss, percent, for the crank trace
 * @returns {React.ReactElement}
 */
export function ResultScreen({
  chartData, engineDerived, ghostLabel, bands = [], wholePullCount = 0, onSelectRpm = () => {},
  lossPct = MODEL_DRIVETRAIN_LOSS_PCT,
}) {
  // Hooks first: the redline read below throws when `engineDerived` is missing,
  // and that throw has to come after every hook so a bad prop cannot change how
  // many hooks ran.
  const roadTest = useRoadTest();
  const [trace, setTrace] = useState(/** @type {'wheel'|'crank'} */ ('wheel'));
  // Wheel is what the sweep stored. Crank is that figure divided by (1 − loss).
  // At 15% the divisor is the model's own DRIVETRAIN_EFF.
  const traced = useMemo(() => chartData.map((p) => ({
    ...p,
    crankHp: p.hp == null ? undefined : wheelToCrankRounded(p.hp, lossPct),
    crankTorque: p.torque == null ? undefined : wheelToCrankRounded(p.torque, lossPct),
    prevCrankHp: p.prevHp == null ? undefined : wheelToCrankRounded(p.prevHp, lossPct),
    prevCrankTorque: p.prevTorque == null ? undefined : wheelToCrankRounded(p.prevTorque, lossPct),
  })), [chartData, lossPct]);
  const wheel = trace === 'wheel';
  // The live tach needle and this chart's RPM axis both used to top out at a
  // hardcoded 7500 — correct only for the one preset whose redline happened to
  // match it. 1.05x redline gives the sweep's last point a little headroom
  // without the axis running away for a low-redline build.
  const dynoChartMaxRpm = engineDerived.redline * 1.05;
  const boostPeak = chartData.reduce((m, p) => Math.max(m, finitePsi(p.boostPsi), finitePsi(p.boostTarget)), 0);
  const boostTop = boostChartTop(boostPeak);
  const boostTicks = [];
  for (let v = 0; v <= boostTop; v += boostTop <= 20 ? 5 : 10) boostTicks.push(v);

  // Shared by both charts below — see `resolveBandRpm`'s own doc for why the decision
  // lives there rather than inline here, and why it resolves by RPM rather than by band.
  const handleChartClick = (state) => {
    const rpm = resolveBandRpm(state?.activeLabel, bands);
    if (rpm !== null) onSelectRpm(rpm);
  };

  return (
    <>
      {roadTest ? (
        <Panel tight className={styles.panel} data-tour="dyno-power">
          <div className={styles.chartLabel}>POWER &amp; TORQUE</div>
          <p className={styles.roadNote}>
            Road test: the wideband and the ECU log everything below, but nothing on a road measures power. A dyno does.
          </p>
        </Panel>
      ) : (
      <Panel tight className={styles.panel} data-tour="dyno-power">
        <div className={styles.chartHead}>
          <div className={styles.chartLabel}>POWER &amp; TORQUE</div>
          <div className={styles.trace} role="group" aria-label="Dyno power trace">
            <button type="button" aria-pressed={wheel} onClick={() => setTrace('wheel')}>Wheel</button>
            <button type="button" aria-pressed={!wheel} onClick={() => setTrace('crank')}>Crank</button>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart
            data={traced} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}
            onClick={handleChartClick}
          >
            <CartesianGrid stroke={T.line} />
            <XAxis dataKey="rpm" stroke={T.ink2} fontSize={10} type="number" domain={[1500, dynoChartMaxRpm]} />
            <YAxis stroke={T.ink2} fontSize={10} />
            <Tooltip content={<PowerTip />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {bands.map((b) => (
              <ReferenceArea
                key={b.id} x1={b.rpmStart} x2={b.rpmEnd}
                shape={(shapeProps) => <Band {...shapeProps} band={b} onSelectRpm={onSelectRpm} />}
              />
            ))}
            {ghostLabel && (
              <Line
                dataKey={wheel ? 'prevHp' : 'prevCrankHp'}
                name={wheel ? `${ghostLabel} WHP` : `${ghostLabel} crank`}
                stroke={T.acc} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.5} dot={false} isAnimationActive={false}
              />
            )}
            {ghostLabel && (
              <Line
                dataKey={wheel ? 'prevTorque' : 'prevCrankTorque'}
                name={wheel ? `${ghostLabel} TQ` : `${ghostLabel} crank lb-ft`}
                stroke={T.cyan} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.5} dot={false} isAnimationActive={false}
              />
            )}
            <Line dataKey={wheel ? 'hp' : 'crankHp'} name={wheel ? 'WHP' : 'Crank bhp'} stroke={T.acc} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey={wheel ? 'torque' : 'crankTorque'} name={wheel ? 'Torque' : 'Crank lb-ft'} stroke={T.cyan} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </Panel>
      )}

      <Panel tight className={styles.panel} data-tour="dyno-afr-timing">
        <div className={styles.chartLabel}>AFR (COMMANDED VS ACTUAL) / TIMING</div>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart
            data={chartData} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}
            onClick={handleChartClick}
          >
            <CartesianGrid stroke={T.line} />
            <XAxis dataKey="rpm" stroke={T.ink2} fontSize={10} type="number" domain={[1500, dynoChartMaxRpm]} />
            <YAxis stroke={T.ink2} fontSize={10} />
            <Tooltip contentStyle={{ background: T.panel2, border: `1px solid ${T.line}`, fontSize: 11 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {bands.map((b) => (
              <ReferenceArea
                key={b.id} x1={b.rpmStart} x2={b.rpmEnd}
                // This chart's bands are the second copy of every event — see the
                // POWER & TORQUE chart above for the first. Both stay visible (the
                // overlap is the intended visual), but only one copy should be a tab
                // stop: two focusable nodes per event with identical accessible names
                // would double every announcement in the a11y tree.
                shape={(shapeProps) => <Band {...shapeProps} band={b} onSelectRpm={onSelectRpm} focusable={false} />}
              />
            ))}
            <Line dataKey="afrCommanded" name="AFR commanded" stroke={T.ink2} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
            {/* Series identity colours, not status: both lines are on screen for
                every pull, so green and amber here reported a health this chart
                never measures. */}
            <Line dataKey="afr" name="AFR actual" stroke={T.cyan} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="timing" name="Timing used" stroke={T.violet} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </Panel>

      {boostPeak > 0.25 && (
        <Panel tight className={styles.panel} data-testid="dyno-boost" data-boost-axis={boostTop}>
          <div className={styles.chartLabel}>BOOST</div>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart
              data={chartData} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}
              onClick={handleChartClick}
            >
              <CartesianGrid stroke={T.line} />
              <XAxis dataKey="rpm" stroke={T.ink2} fontSize={10} type="number" domain={[1500, dynoChartMaxRpm]} />
              <YAxis
                stroke={T.ink2} fontSize={10} width={36} domain={[0, boostTop]} ticks={boostTicks}
                allowDecimals={false} allowDataOverflow={false} unit=""
              />
              <Tooltip contentStyle={{ background: T.panel2, border: `1px solid ${T.line}`, fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line dataKey="boostTarget" name="Target psi" stroke={T.ink2} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
              <Line dataKey="boostPsi" name="Boost psi" stroke={T.violet} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Panel>
      )}

      {wholePullCount > 0 && (
        <button type="button" className={styles.wholePull} onClick={() => onSelectRpm(null)}>
          {/* The verb agrees as well as the noun: pluralising only `finding` left
              the singular reading "1 finding apply to the whole pull". */}
          {wholePullCount === 1
            ? '1 finding applies to the whole pull — open the log'
            : `${wholePullCount} findings apply to the whole pull — open the log`}
        </button>
      )}
    </>
  );
}
