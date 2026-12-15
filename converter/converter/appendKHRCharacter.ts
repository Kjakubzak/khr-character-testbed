import type { GLTF } from '@gltf-transform/core';

/**
 * Designate a character asset by listing `KHR_character` in `extensionsUsed`, without changing its scene hierarchy.
 * The extension defines no extension object, so a legacy one is removed.
 */
export function appendKHRCharacter(gltf: GLTF.IGLTF): void {
  gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), 'KHR_character'])];
  if (gltf.extensions != null) {
    delete gltf.extensions['KHR_character'];
    if (Object.keys(gltf.extensions).length === 0) delete gltf.extensions;
  }
}
