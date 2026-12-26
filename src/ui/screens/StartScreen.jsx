/** The first screen: the Honda garage, then the other ways in. */

import React, { useState } from 'react';

import { hondaValveTrain } from '../camCopy.js';
import { HondaToolRail } from '../components/HondaToolRail.jsx';
import {
  HONDA_FEATURED_ID, PHYSICS_CREDIT, hondaCards, otherEngines,
} from '../hondaGarage.js';
import { Button } from '../primitives/Button.jsx';
import { GarageStage } from '../three/GarageStage.jsx';

import styles from './StartScreen.module.css';

/**
 * Career, sandbox and the tutorial stay reachable. They sit under the garage:
 * a newcomer meets the Honda cars first, and a returning player can still open
 * the shop, a blank sandbox, or the five-minute tour.
 */
const WAYS_IN = [
  { key: 'career', label: 'CAREER', variant: 'ghost', caption: 'Run a tuning shop: customers, real faults, your reputation' },
  { key: 'sandbox', label: 'SANDBOX', variant: 'ghost', caption: 'Build and tune anything, no objectives' },
  { key: 'tutorial', label: 'TUTORIAL', variant: 'ghost', caption: 'Tuning and the game, in five minutes' },
];

/**
 * @param {object} props
 * @param {() => void} props.onCareer open the shop
 * @param {() => void} props.onStart open the sandbox with no engine chosen
 * @param {() => void} props.onTutorial
 * @param {(presetId: string, tab: string, section: string) => void} [props.onLaunch]
 *   load that preset and open the screen
 * @param {string} props.version
 * @param {React.ReactNode} [props.dial] decorative dial mark
 * @returns {React.ReactElement}
 */
export function StartScreen({ onCareer, onStart, onTutorial, onLaunch = () => {}, version, dial }) {
  const handlers = { career: onCareer, sandbox: onStart, tutorial: onTutorial };
  const cards = hondaCards();
  const others = otherEngines();
  const [previewId, setPreviewId] = useState(HONDA_FEATURED_ID);
  const preview = cards.find((card) => card.id === previewId) ?? cards[0];
  return (
    <div className={styles.screen}>
      <div className={styles.stripe} aria-hidden="true" />
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.inner}>
        <header className={styles.mast}>
          <div className={styles.wordmark}>
            {dial && <div className={styles.dial}>{dial}</div>}
            <div>
              <div className={styles.eyebrow}>HONDA</div>
              <h1 className={styles.title}>ECU Lab</h1>
            </div>
          </div>
          <p className={styles.blurb}>
            Type R tuning garage. Launch a Honda, set the VTEC crossover and the VTC
            cam, read a real log, and save the tune.
          </p>
        </header>

        <section className={styles.section} aria-labelledby="honda-garage">
          <h2 className={styles.sectionLabel} id="honda-garage">Honda Garage</h2>
          {preview && <GarageStage presetId={preview.id} label={preview.short} />}
          <div className={styles.grid}>
            {cards.map((card) => {
              const featured = card.id === HONDA_FEATURED_ID;
              const hp = card.preset.factory.crankHp;
              const litres = card.preset.factory.displacementL.toFixed(1);
              const train = hondaValveTrain(card.preset);
              return (
                <button
                  key={card.id}
                  type="button"
                  className={styles.card}
                  data-featured={featured ? 'true' : 'false'}
                  aria-label={`Launch ${card.short}`}
                  onMouseEnter={() => setPreviewId(card.id)}
                  onFocus={() => setPreviewId(card.id)}
                  onClick={() => onLaunch(card.id, 'build', 'engine')}
                >
                  {featured && <span className={styles.launch}>Launch</span>}
                  <span className={styles.name}>{card.short}</span>
                  <span className={styles.spec}>
                    {litres} L · {hp} hp{card.preset.induction.turboOn ? ' · turbo' : ''}
                  </span>
                  {train && <span className={styles.train}>{train.label}</span>}
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="honda-tools">
          <h2 className={styles.sectionLabel} id="honda-tools">Honda tools</h2>
          <p className={styles.toolLead}>Each one opens on the DC5.</p>
          <HondaToolRail
            launchCar="DC5"
            onOpen={(tool) => onLaunch(HONDA_FEATURED_ID, tool.tab, tool.section)}
          />
        </section>

        <section className={styles.section} aria-labelledby="also-in-the-lab">
          <h2 className={styles.quietLabel} id="also-in-the-lab">Also in the lab</h2>
          <div className={styles.actions}>
            {WAYS_IN.map((way) => (
              <div key={way.key} className={styles.way}>
                <Button
                  size="lg"
                  block
                  variant={/** @type {'primary'|'ghost'|'quiet'} */ (way.variant)}
                  onClick={handlers[way.key]}
                >
                  {way.label}
                </Button>
                <div className={styles.caption}>{way.caption}</div>
              </div>
            ))}
          </div>
          <details className={styles.others}>
            <summary>Other engines ({others.length})</summary>
            <div className={styles.otherList}>
              {others.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={styles.other}
                  onClick={() => onLaunch(p.id, 'build', 'engine')}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </details>
        </section>

        <footer className={styles.credit}>{PHYSICS_CREDIT}</footer>
        <div className={styles.version}>{version}</div>
      </div>
    </div>
  );
}
