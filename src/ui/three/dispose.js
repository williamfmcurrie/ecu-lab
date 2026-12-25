/**
 * Release every GPU resource under a Three.js object. Stages call this on unmount so
 * a player who hops garage → dyno → drag does not leak geometries and materials.
 *
 * @param {import('three').Object3D|null|undefined} root
 */
export function disposeObject(root) {
  if (!root) return;
  root.traverse((node) => {
    const mesh = /** @type {import('three').Mesh} */ (node);
    // Cached GLTF clones share geometry and materials with the loader cache.
    // Disposing those would blank the next preset swap.
    if (mesh.userData?.cachedAsset || node.userData?.cachedAsset) return;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    for (const mat of list) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

/**
 * @param {import('three').WebGLRenderer|null|undefined} renderer
 */
export function disposeRenderer(renderer) {
  if (!renderer) return;
  renderer.dispose();
  renderer.forceContextLoss?.();
}
