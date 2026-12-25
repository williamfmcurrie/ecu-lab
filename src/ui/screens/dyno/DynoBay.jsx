/**
 * DYNO > the car on the rollers.
 *
 * The pull itself is the tach and the curves. This bay is the picture of the car
 * those numbers belong to: a Forza 3D garage render, sitting on two rollers, with
 * a contact shadow so the body reads as a solid object rather than a flat sticker.
 * Non-Honda engines have no bundled picture, so the bay stays off and the dyno
 * looks as it did.
 */

import React, { useState } from 'react';

import styles from './DynoBay.module.css';

/**
 * @param {object} props
 * @param {string} props.src bundled Forza render
 * @param {string} props.label car name for the caption
 * @param {boolean} [props.running] rollers spin and the body shakes while a pull is live
 * @param {{rearX: number, frontX: number, rearBottom: number, frontBottom: number}|null} [props.staging]
 *   roller anchors for this 3/4 render, as percentages of the picture
 * @returns {React.ReactElement}
 */
export function DynoBay({ src, label, running = false, staging = null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  const rearX = staging?.rearX ?? 17;
  const frontX = staging?.frontX ?? 66;
  const rearBottom = staging?.rearBottom ?? 16;
  const frontBottom = staging?.frontBottom ?? 3;
  return (
    <figure className={styles.bay} data-running={running ? 'true' : 'false'} data-testid="dyno-bay">
      <div className={styles.cell}>
        <div className={styles.stage}>
          <div className={styles.rollers} aria-hidden="true">
            <span
              className={`${styles.roller} ${styles.rear}`}
              style={{ left: `${rearX}%`, bottom: `${rearBottom}%` }}
            />
            <span
              className={`${styles.roller} ${styles.front}`}
              style={{ left: `${frontX}%`, bottom: `${frontBottom}%` }}
            />
          </div>
          <img
            src={src}
            alt=""
            className={styles.car}
            decoding="async"
            onError={() => setFailed(true)}
          />
        </div>
        <div className={styles.floor} aria-hidden="true" />
      </div>
      <figcaption className={styles.caption}>{label} on the rollers</figcaption>
    </figure>
  );
}
