import { HINTS_NOT_REQUIRED } from './semantics/fileSummary.ts';

/** A broken spec MUST found in file data, mapped to its cited spec line. These are the only red rows. */
export interface FileCheck { code: string; specRef: string; pointer: string; message: string; consequence?: string }

const REQUIRED_REF: Record<string, string> = {
  KHR_node_camera_hint: 'CAM:31',
  KHR_node_visibility_hint: 'NVH:34',
  KHR_mesh_primitive_visibility_hint: 'PVH:32',
};

export function fileChecks(gltf: Record<string, any>): FileCheck[] {
  const checks: FileCheck[] = [];
  if (gltf.extensions != null && typeof gltf.extensions === 'object' && 'KHR_character' in gltf.extensions) {
    checks.push({ code: 'KHR_CHARACTER_LEGACY_OBJECT', specRef: 'CH:39,62', pointer: '/extensions/KHR_character',
      message: 'A root KHR_character object; the designation is the extensionsUsed listing only.' });
  }
  const required: unknown[] = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];
  for (const hint of HINTS_NOT_REQUIRED) {
    if (required.includes(hint)) {
      checks.push({ code: 'PROHIBITED_EXTENSION_REQUIRED', specRef: REQUIRED_REF[hint], pointer: '/extensionsRequired',
        message: `${hint} must not be listed in extensionsRequired.` });
    }
  }
  (Array.isArray(gltf.nodes) ? gltf.nodes : []).forEach((node: any, index: number) => {
    const hint = node?.extensions?.KHR_node_camera_hint;
    if (hint != null && hint.targetNode === index) {
      checks.push({ code: 'KHR_NODE_CAMERA_HINT_SELF_REFERENCE', specRef: 'CAM:68', pointer: `/nodes/${index}/extensions/KHR_node_camera_hint/targetNode`,
        message: `Camera hint on node ${index} names itself as targetNode.`, consequence: 'no subject point' });
    }
  });
  return checks;
}

/** Morph targets on the mesh with the most; three.js packs them into one texture array per mesh. */
export const largestMorphTargetCount = (gltf: Record<string, any>): number =>
  Math.max(0, ...(Array.isArray(gltf.meshes) ? gltf.meshes : []).map((mesh: any) =>
    Math.max(0, ...(mesh?.primitives ?? []).map((p: any) => (Array.isArray(p?.targets) ? p.targets.length : 0)))));
