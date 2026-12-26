/**
 * WebGL availability. jsdom has a canvas but no GL context, so every 3D stage has to
 * ask this before constructing a renderer — otherwise the unit tests throw on mount.
 */

/**
 * @returns {boolean} true when this environment can actually draw with WebGL
 */
export function canUseWebGL() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  // jsdom has no WebGL constructors and its canvas.getContext logs "not implemented".
  // Asking for the constructor first keeps the unit tests quiet and still catches a
  // real browser that has disabled GL.
  if (!window.WebGLRenderingContext && !window.WebGL2RenderingContext) return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2')
      || canvas.getContext('webgl')
      || canvas.getContext('experimental-webgl');
    return !!gl;
  } catch {
    return false;
  }
}
