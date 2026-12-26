import { describe, expect, it } from 'vitest';

import { chassisFor, glbFileFor, HONDA_CHASSIS_IDS } from '../../src/ui/three/chassis.js';
import { canUseWebGL } from '../../src/ui/three/webgl.js';

describe('3D chassis mapping', () => {
  it('gives every Honda garage preset its own chassis family and hardware', () => {
    const dc5 = chassisFor({ presetId: 'k20a-dc5' });
    const turbo = chassisFor({ presetId: 'k20a-turbo' });
    const jazz = chassisFor({ presetId: 'l13z1-jazz' });
    const crx = chassisFor({ presetId: 'd16a9-ed9' });
    const dc2 = chassisFor({ presetId: 'b18c-dc2' });
    const accord = chassisFor({ presetId: 'h22a-euror' });

    expect(HONDA_CHASSIS_IDS).toHaveLength(11);
    expect(chassisFor({ presetId: 'h22a-eg6' }).family).toBe('eg6');
    expect(chassisFor({ presetId: 'd16a9-ed9' }).family).toBe('crx');
    expect(chassisFor({ presetId: 'b18c-db8' }).family).toBe('db8');
    expect(chassisFor({ presetId: 'b18c-turbo' }).family).toBe('dc2');
    expect(chassisFor({ presetId: 'f20c-s2000' }).family).toBe('s2000');
    expect(chassisFor({ presetId: 'f20c-s2000' }).drive).toBe('rwd');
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
    expect(glbFileFor('dc5')).toBe('dc5-integra-type-r-jdm.glb');
    expect(glbFileFor('dc2')).toBe('dc2-integra-type-r-1995.glb');
    expect(glbFileFor('jazz')).toBe('jazz-ge8-fit-sport.glb');
    expect(glbFileFor('accord')).toBe('accord-euror-cl7.glb');
    expect(glbFileFor('crx')).toBe('alt-civic-eg6-hatch.glb');
    expect(glbFileFor('db8')).toBe('integra-db8-4door-updated.glb');
    expect(glbFileFor('eg6')).toBe('alt-civic-eg6-hatch.glb');
    expect(glbFileFor('s2000')).toBe('s2000-pandem-widebody.glb');
    expect(glbFileFor('coupe')).toBeNull();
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
