/**
 * The Honda garage pictures are bundled files, not hotlinks. A missing WebP would
 * still render a card, but the mock the garage is for would be an empty well.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { HONDA_CARD_ORDER, HONDA_DYNO_STAGING, HONDA_FORZA_ART, hondaCarImage, hondaCards, hondaDynoStaging } from '../src/ui/hondaGarage.js';

const CARS = join(dirname(fileURLToPath(import.meta.url)), '../public/cars');

describe('Honda garage Forza pictures', () => {
  it('gives every garage card a bundled thumbnail that is actually on disk', () => {
    for (const card of HONDA_CARD_ORDER) {
      const art = HONDA_FORZA_ART[card.id];
      expect(art, card.id).toBeTruthy();
      expect(hondaCarImage(card.id)).toBe(`./cars/${art.file}.webp`);
      expect(existsSync(join(CARS, `${art.file}.webp`)), art.file).toBe(true);
    }
  });

  it('resolves the eight garage cards with a picture and a Forza name', () => {
    const cards = hondaCards();
    expect(cards).toHaveLength(8);
    for (const card of cards) {
      expect(card.image).toMatch(/^\.\/cars\/.+\.webp$/);
      expect(card.forza).toMatch(/^Forza /);
    }
  });

  it('returns no picture for an engine that is not in the Honda garage', () => {
    expect(hondaCarImage('vq35de')).toBeNull();
    expect(hondaDynoStaging('vq35de')).toBeNull();
  });

  it('gives every garage picture a pair of dyno roller anchors', () => {
    for (const card of HONDA_CARD_ORDER) {
      const staging = hondaDynoStaging(card.id);
      expect(staging, card.id).toBe(HONDA_DYNO_STAGING[HONDA_FORZA_ART[card.id].file]);
      expect(staging.frontX).toBeGreaterThan(staging.rearX);
    }
  });
});
