/**
 * The Honda tools, in one row: VTEC, VTC, real logs, tune JSON, bolt-ons.
 *
 * The landing uses it to open the DC5 on that screen. Once a Honda is on the bench
 * the same row is the dock under the status strip, and it only changes page.
 */

import React from 'react';

import { HONDA_TOOLS } from '../hondaGarage.js';

import styles from './HondaToolRail.module.css';

/**
 * @param {object} props
 * @param {(tool: import('../hondaGarage.js').HondaTool) => void} props.onOpen
 * @param {string} [props.launchCar] when set, each name says the tool opens on this car
 * @param {boolean} [props.dock] pad it as the in-app strip
 * @returns {React.ReactElement}
 */
export function HondaToolRail({ onOpen, launchCar, dock = false }) {
  return (
    <div className={dock ? styles.dock : undefined}>
      {dock && <div className={styles.kicker}>Honda tools</div>}
      <div className={styles.rail} role="group" aria-label="Honda tuning tools">
        {HONDA_TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className={styles.tool}
            aria-label={launchCar ? `${tool.label} on the ${launchCar}` : tool.label}
            onClick={() => onOpen(tool)}
          >
            <span className={styles.label}>{tool.label}</span>
            <span className={styles.detail}>{tool.detail}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
