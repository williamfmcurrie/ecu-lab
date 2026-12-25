import { describe, expect, it } from 'vitest';

import { chassisFor, HONDA_CHASSIS_IDS } from '../../src/ui/three/chassis.js';
import { canUseWebGL } from '../../src/ui/three/webgl.js';

describe('3D chassis mapping', () => {
  it('gives every Honda garage preset its own chassis family and hardware', () => {
    const dc5 = chassisFor({ presetId: 'k20a-dc5' });
    const turbo = chassisFor({ presetId: 'k20a-turbo' });
    const jazz = chassisFor({ presetId: 'l13z1-jazz' });
    const crx = chassisFor({ presetId: 'd16a9-ed9' });
    const dc2 = chassisFor({ presetId: 'b18c-dc2' });
    const accord = chassisFor({ presetId: 'h22a-euror' });

    expect(HONDA_CHASSIS_IDS).toHaveLength(8);
    expect(dc5.family).toBe('dc5');
    expect(dc5.wing).toBe(true);
    expect(dc5.fmic).toBe(false);
    expect(turbo.family).toBe('dc5');
    expect(turbo.fmic).toBe(true);
    expect(turbo.paint).not.toBe(dc5.paint);
    expect(jazz.silhouette).toBe('tallhatch');
    expect(jazz.doors).toBe(5);
    expect(crx.silhouette).toBe('wedge');
    expect(crx.fmic).toBe(true);
    expect(dc2.family).toBe('dc2');
    expect(dc2.wing).toBe(true);
    expect(accord.silhouette).toBe('saloon');
    expect(accord.doors).toBe(4);
    expect(chassisFor({ presetId: 'b18c-turbo' }).fmic).toBe(true);
    expect(chassisFor({ presetId: 'h22a-turbo' }).fmic).toBe(true);
  });

  it('falls back to a sports chassis for a non-Honda engine', () => {
    const fallback = chassisFor({ presetId: 'vq35de-revup', bodyIdx: 0, driveIdx: 0 });
    expect(fallback.family).toBe('coupe');
    expect(fallback.drive).toBe('rwd');
  });

  it('reports no WebGL in the unit-test environment', () => {
    expect(canUseWebGL()).toBe(false);
  });
});
