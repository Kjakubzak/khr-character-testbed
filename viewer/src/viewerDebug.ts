// The viewer's side of the debug module: its keys, its own choices (POLICY rows) and message re-tagging.
import { VRMRequiredHumanBoneName } from '@pixiv/three-vrm-core';
import type { DebugFact, MessageRule, PolicyRow, RetargetPolicy } from './khr-character/debug/index.ts';

type KeyLike = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>;
type TargetLike = { tagName: string; isContentEditable: boolean } | null;

/** `D` toggles Debug mode and Shift+H hides its UI, except while typing in a field. */
export function debugKeyAction(event: KeyLike, target: TargetLike): 'toggle' | 'hide' | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (target != null && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return null;
  if (event.key === 'd' || event.key === 'D') return 'toggle';
  if (event.key === 'H' && event.shiftKey) return 'hide';
  return null;
}

/** Every viewer choice the spec leaves to the host; references are relative to src/. */
export const viewerPolicyRows = (camera: { fov: number; near: number; far: number }): PolicyRow[] => [
  { setting: 'Camera', value: `fov ${camera.fov}°, near ${camera.near}, far ${camera.far}; starts at (0, 1, 3) looking at (0, 1, 0)`, ref: { file: 'main.ts', keyword: 'new THREE.PerspectiveCamera(30' }, specRef: 'CAM:121-134' },
  { setting: 'Framing', value: 'the bundled example starts at the authored orbit; every other sample and dropped file is fitted to its bounds, as Frame subject does, with bounds under half a metre treated as half a metre; with the inspector open the view is centred between the panels; near and far widen only when a subject needs it', ref: { file: 'main.ts', keyword: 'function frameSubject' } },
  { setting: 'Lighting', value: 'one directional light, intensity π, no environment map', ref: { file: 'main.ts', keyword: 'new THREE.DirectionalLight(0xffffff, Math.PI)' } },
  { setting: 'Background', value: 'black clear colour', ref: { file: 'main.ts', keyword: 'renderer.setClearColor(0x000000, 1)' } },
  { setting: 'Visibility role logic', value: 'first-person view applies first_person, every other view third_person; no_role_logic applies every standard role', ref: { file: 'main.ts', keyword: "'no_role_logic'" }, specRef: 'NVH:47,49' },
  { setting: 'VRM animation retarget', value: 'reads only vrm1_humanoid; skips leftEye, rightEye and jaw; rest data from a tagged t_pose when present', ref: { file: 'createKHRCharacterVRMHumanoidRestPose.ts', keyword: "get('vrm1_humanoid')" }, specRef: 'RP:142' },
  { setting: 'Ordinary clips', value: 'never played on their own; one plays only when picked under Embedded clip', ref: { file: 'main.ts', keyword: 'clipMixer.clipAction(clip).play()' }, specRef: 'EX:121' },
  { setting: 'Look-at mode', value: 'drives gaze only through VRMC_character_expression_lookat (a vendor extension)', ref: { file: 'main.ts', keyword: "lookAtMode: 'none'" }, specRef: 'LA:63-75' },
  { setting: 'Camera-hint helper', value: 'Camera Hint draws the first first_person hint only', ref: { file: 'main.ts', keyword: "h.role === 'first_person'" }, specRef: 'CAM:121-134' },
  { setting: 'Look through a camera hint', value: 'aspect fitted to the window (orthographic keeps ymag), the file camera\'s near and far, orbit paused; a hint without projection keeps this viewer\'s lens', ref: { file: 'main.ts', keyword: 'function lookThroughHint' }, specRef: 'CAM:123-132' },
  { setting: 'Default sample', value: 'the bundled example, unless ?sample= names another', ref: { file: 'main.ts', keyword: 'requestedSample ?? listedSamples[0]' } },
];

/** The viewer's retarget helper speaks in rule words; these are its own choices, not spec rules. */
export const viewerMessageRules: MessageRule[] = [
  { pattern: /Bone "(leftEye|rightEye|jaw)" must not be included/, cls: 'policy', summary: 'skipped by this viewer\'s retarget; the spec permits this association', specRef: 'SK:68', source: { file: 'createKHRCharacterVRMHumanoidRestPose.ts', keyword: 'must not be included in the "vrmHumanoid" mapping' } },
  { pattern: /Required bone "[^"]+" is missing/, cls: 'policy', summary: 'VRM retarget refused: a VRM-required bone has no role', specRef: 'SK:68', source: { file: 'createKHRCharacterVRMHumanoidRestPose.ts', keyword: 'Invalid VRM humanoid mapping: Required bone' } },
  { pattern: /Skeletal rig mapping "vrm1_humanoid" is not available/, cls: 'policy', summary: 'VRM animation not played: this viewer retargets only vrm1_humanoid', source: { file: 'main.ts', keyword: 'Skeletal rig mapping "vrm1_humanoid" is not available' } },
];

/** This viewer's VRM animation retarget (createKHRCharacterVRMHumanoidRestPose.ts), as the Skel tab reports it. */
export const viewerRetarget: RetargetPolicy = {
  setId: 'vrm1_humanoid',
  skipped: ['leftEye', 'rightEye', 'jaw'],
  required: Object.values(VRMRequiredHumanBoneName),
  label: 'this viewer\'s VRM retarget',
};

/** Runtime facts for the Diag tab; 0 layers means the adapter request failed and three.js fell back to WebGL 2. */
export const deviceFacts = (maxTextureArrayLayers: number): DebugFact[] => [{
  label: 'maxTextureArrayLayers of this WebGPU device (limits morph targets per mesh)',
  value: maxTextureArrayLayers > 0 ? String(maxTextureArrayLayers) : 'unknown: no WebGPU adapter, so three.js renders through its WebGL 2 fallback',
}];
