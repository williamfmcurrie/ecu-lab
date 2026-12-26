// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StartScreen } from '../../src/ui/screens/StartScreen.jsx';

afterEach(cleanup);

describe('StartScreen', () => {
  /** @param {Record<string, () => void>} on */
  const start = (on = {}) => render(
    <StartScreen
      onCareer={on.onCareer ?? (() => {})}
      onStart={on.onStart ?? (() => {})}
      onTutorial={on.onTutorial ?? (() => {})}
      onLaunch={on.onLaunch ?? (() => {})}
      version="v1.4.0"
    />,
  );

  it('opens the job board', () => {
    const onCareer = vi.fn();
    start({ onCareer });
    fireEvent.click(screen.getByRole('button', { name: 'CAREER' }));
    expect(onCareer).toHaveBeenCalledTimes(1);
  });

  it('opens the sandbox', () => {
    const onStart = vi.fn();
    start({ onStart });
    fireEvent.click(screen.getByRole('button', { name: 'SANDBOX' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('opens the tutorial', () => {
    const onTutorial = vi.fn();
    start({ onTutorial });
    fireEvent.click(screen.getByRole('button', { name: 'TUTORIAL' }));
    expect(onTutorial).toHaveBeenCalledTimes(1);
  });

  it('says what each way in is for, so the first choice is not a guess', () => {
    start();
    expect(screen.getByText('Run a tuning shop: customers, real faults, your reputation')).toBeTruthy();
    expect(screen.getByText('Build and tune anything, no objectives')).toBeTruthy();
  });

  it('shows the build version', () => {
    start();
    expect(screen.getByText('v1.4.0')).toBeTruthy();
  });

  it('opens on the Honda garage, and a tool launches the DC5', () => {
    const onLaunch = vi.fn();
    start({ onLaunch });
    expect(screen.getByRole('heading', { name: 'Honda Garage' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch DC5 Integra Type R' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch Jazz 1.4 i-VTEC' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch ED9 D16A9 Turbo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch DC2 B18C' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch H22A Euro R' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch B18C Street Turbo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch H22A Street Turbo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch K20A Street Turbo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch DB8 B18C GSR' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch EG6 H2B' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Launch S2000 F20C' })).toBeTruthy();
    expect(screen.getByText('Engine physics based on ECU Lab by DNiev, MIT')).toBeTruthy();
    expect(screen.getByText(/Other engines/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'VTEC crossover on the DC5' }));
    expect(onLaunch).toHaveBeenCalledWith('k20a-dc5', 'build', 'engine');
  });
});

// TutorialScreen has its own file now: tests/ui/tutorial.test.jsx.
