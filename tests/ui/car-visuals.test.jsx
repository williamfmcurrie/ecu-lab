// @vitest-environment jsdom

/**
 * Honda Forza pictures on the dyno bay and the drag strip. Other engines keep the
 * previous dyno (no bay) and the generic SVG body on the strip.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyPreset, presetById } from '../../src/sim/index.js';
import { DragScreen } from '../../src/ui/screens/drag/DragScreen.jsx';
import { DynoBay } from '../../src/ui/screens/dyno/DynoBay.jsx';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useBuild } from '../../src/ui/state/StoreProvider.jsx';

afterEach(cleanup);

const RESULT = { points: [], events: [], peakHp: 220, peakTq: 150 };

function LoadHonda({ id }) {
  const [, dispatch] = useBuild();
  return (
    <button type="button" onClick={() => dispatch({ type: ACTIONS.APPLY_PRESET, preset: applyPreset(presetById(id)) })}>
      load {id}
    </button>
  );
}

describe('DynoBay', () => {
  it('shows the Forza render on the rollers', () => {
    render(<DynoBay src="./cars/dc5.webp" label="DC5 Integra Type R" staging={{ rearX: 17, frontX: 66, rearBottom: 16, frontBottom: 3 }} />);
    expect(screen.getByTestId('dyno-bay')).toBeTruthy();
    expect(screen.getByTestId('dyno-bay').querySelector('img')?.getAttribute('src')).toBe('./cars/dc5.webp');
    expect(screen.getByTestId('dyno-bay').querySelectorAll('span')).toHaveLength(2);
    expect(screen.getByText('DC5 Integra Type R on the rollers')).toBeTruthy();
  });
});

describe('drag strip car picture', () => {
  it('keeps the generic sprite when no Honda preset is loaded', () => {
    render(
      <StoreProvider>
        <DragScreen section={null} onToggle={() => {}} result={RESULT} engineDerived={{ redline: 7200 }} onRun={() => {}} />
      </StoreProvider>,
    );
    expect(screen.queryByTestId('drag-car-photo')).toBeNull();
  });

  it('puts the Forza 3D render on the strip for a Honda preset', () => {
    render(
      <StoreProvider>
        <LoadHonda id="k20a-dc5" />
        <DragScreen section={null} onToggle={() => {}} result={RESULT} engineDerived={{ redline: 9400 }} onRun={() => {}} />
      </StoreProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'load k20a-dc5' }));
    expect(screen.getByTestId('drag-car-photo').getAttribute('src')).toBe('./cars/dc5.webp');
  });
});
