/**
 * A Forza garage thumbnail on a dark well. The picture is decorative: the button
 * around it already names the car. If the file is missing the well stays, so a
 * broken image never collapses the card or shows a browser icon.
 */

import React, { useState } from 'react';

import styles from './CarThumb.module.css';

/**
 * @param {object} props
 * @param {string|null|undefined} props.src
 * @param {boolean} [props.featured]
 * @param {boolean} [props.compact]
 * @returns {React.ReactElement}
 */
export function CarThumb({ src, featured = false, compact = false }) {
  const [failed, setFailed] = useState(false);
  const well = featured ? styles.featured : compact ? styles.compact : styles.well;
  if (!src || failed) {
    return <span className={well} aria-hidden="true" />;
  }
  return (
    <span className={well}>
      <img
        src={src}
        alt=""
        className={styles.img}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
