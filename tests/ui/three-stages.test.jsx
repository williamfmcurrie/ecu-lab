// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { StartScreen } from '../../src/ui/screens/StartScreen.jsx';
import { DynoStage } from '../../src/ui/three/DynoStage.jsx';
import { GarageStage } from '../../src/ui/three/GarageStage.jsx';

afterEach(cleanup);

describe('3D stages without WebGL', () => {
  it('keeps the garage usable when the test environment has no GL context', () => {
    render(
      <StartScreen
        onCareer={() => {}}
        onStart={() => {}}
        onTutorial={() => {}}
        version="v1.4.0"
      />,
    );
    expect(screen.getByTestId('garage-3d')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch DC5 Integra Type R' })).toBeTruthy();
  });

  it('renders a dyno fallback instead of throwing', () => {
    render(
      <DynoStage presetId="k20a-dc5" rpm={3200} running={false} />,
    );
    expect(screen.getByTestId('dyno-3d')).toBeTruthy();
    expect(screen.getByText('Chassis dyno')).toBeTruthy();
  });

  it('renders the garage fallback label', () => {
    render(<GarageStage presetId="l13z1-jazz" label="Jazz 1.4 i-VTEC" />);
    expect(screen.getByText('Jazz 1.4 i-VTEC')).toBeTruthy();
  });
});
