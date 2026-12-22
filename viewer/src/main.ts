import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import './style.css';
import sampleGltf from './assets/khr-character-example.glb?url';
import { VRMAnimation } from '@pixiv/three-vrm-animation';
import { loadGLTF } from './loadGLTF';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { KHRCharacterExpressionManager } from './khr-character/expressions/KHRCharacterExpressionManager';
import { VRMUtils } from '@pixiv/three-vrm';
import type { VRMCCharacterExpressionLookat } from './khr-character/lookat/VRMCCharacterExpressionLookat';
import { createKHRCharacterHumanoidAnimationTracks } from './createKHRCharacterHumanoidAnimationTracks';
import { createKHRCharacterVRMHumanoidRestPose } from './createKHRCharacterVRMHumanoidRestPose';
import type { KHRCharacterVRMHumanoidRestPose } from './KHRCharacterVRMHumanoidRestPose';
import smartphoneVrma from './assets/smartphone.vrma?url';
import { handleDragAndDrop } from './utils/handleDragAndDrop';
import { getInitialCameraFrame, type KHRNodeCameraHint } from './khr-character/camera-hint/KHRNodeCameraHint';
import { KHRNodeCameraHintHelper } from './khr-character/camera-hint/KHRNodeCameraHintHelper';
import { checkMaxTextureArrayLayers } from './utils/checkMaxTextureArrayLayers';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { KHRCharacterSkeletonMappingHelper } from './KHRCharacterSkeletonMappingHelper';
import type { KHRMeshPrimitiveVisibilityHint } from './khr-character/mesh-primitive-visibility-hint/KHRMeshPrimitiveVisibilityHint';
import type { KHRNodeVisibilityHint } from './khr-character/node-visibility-hint/KHRNodeVisibilityHint';
import type { VisibilityRoleOptions } from './khr-character/visibility-hint/isVisibilityHintRoleVisible';
import type { KHRCharacterReferencePose } from './khr-character/reference-pose/KHRCharacterReferencePose';
import type { KHRNodeLookatTargetMarker } from './khr-character/lookat-target/KHRNodeLookatTarget';
import { KHRNodeLookatTargetHelper } from './khr-character/lookat-target/KHRNodeLookatTargetHelper';
import catalog from './samples/catalog.json' with { type: 'json' };
import tokens from './khr-character/debug/tokens.json' with { type: 'json' };
import { findSampleByHash, listSamples, type SampleEntry } from './samples/catalog';
import { canHash, createExclusiveQueue, createLoadSequencer, isAbortError, isSamplePresent, loadSampleBytes, sha256Hex } from './samples/loadSample';
import { parseViewerParams } from './viewerParams';
import { conformanceEntries } from './samples/conformance';
import conformanceSource from '../tests/fixtures/conformance/SOURCE.json' with { type: 'json' };
import { parseGltfJson } from './khr-character/debug/semantics/gltfJson';
import { sampleFeatures, summarizeFile, type FileSummary } from './khr-character/debug/semantics/fileSummary';
import { SamplePicker } from './ui/samplePicker';
import { CreditsFooter, type ExtraCredit } from './ui/credits';
import { applyVariables, lilGuiVariables, panelCssVariables } from './ui/theme';
import { captureConsole, createKHRCharacterDebug, type KHRCharacterDebug, type KHRCharacterDebugSource, type LoadMessage, type LookThroughView, type OverlayName, type RetargetActivity } from './khr-character/debug/index';
import { debugKeyAction, deviceFacts, viewerMessageRules, viewerPolicyRows, viewerRetarget } from './viewerDebug';
import { fitOrbit, freeViewport } from './viewerFraming';

// == basic Three.js stuff =========================================================================
const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const css2DElement = document.getElementById('css2d-element') as HTMLDivElement;

const maxTextureArrayLayers = await checkMaxTextureArrayLayers();
console.log(maxTextureArrayLayers);

const renderer = new WebGPURenderer({
  canvas,
  antialias: true,
  requiredLimits: {
    maxTextureArrayLayers,
  },
});
renderer.setClearColor(0x000000, 1);
renderer.setSize(window.innerWidth, window.innerHeight);
await renderer.init();

const css2dRenderer = new CSS2DRenderer({
  element: css2DElement,
});
css2dRenderer.setSize(window.innerWidth, window.innerHeight);

const gui = new GUI();
applyVariables(document.documentElement, panelCssVariables(tokens.panel));
applyVariables(gui.domElement, lilGuiVariables(tokens.panel));
const paramsDebug = { debugMode: false };
const debugModeController = gui.add(paramsDebug, 'debugMode').name('Debug mode').onChange((value: boolean) => setDebugMode(value));

const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 20);
camera.position.set(0, 1, 3);

const controls = new OrbitControls(camera, renderer.domElement);
// The orbit camera is the default view; Debug mode's "Look through" swaps in a camera built from a hint.
let renderCamera: THREE.Camera = camera;
canvas.dataset.view = 'orbit';

function lookThroughHint(view: LookThroughView): void {
  const aspect = window.innerWidth / window.innerHeight;
  const source = view.projection ?? camera;
  // Copy without children: a camera node from the file may carry descendants we must not render twice.
  type HintCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;
  const hintCamera = new (source.constructor as new () => HintCamera)().copy(source as never, false) as HintCamera;
  hintCamera.removeFromParent();
  if ((hintCamera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    (hintCamera as THREE.PerspectiveCamera).aspect = aspect;
  } else {
    const ortho = hintCamera as THREE.OrthographicCamera;
    const halfHeight = (ortho.top - ortho.bottom) / 2;
    ortho.left = -halfHeight * aspect; ortho.right = halfHeight * aspect;
  }
  hintCamera.clearViewOffset();
  hintCamera.updateProjectionMatrix();
  hintCamera.matrixAutoUpdate = false;
  hintCamera.matrix.copy(view.frame);
  if (view.aim != null) {
    const position = new THREE.Vector3().setFromMatrixPosition(view.frame);
    const up = new THREE.Vector3().setFromMatrixColumn(view.frame, 1);
    hintCamera.matrix.lookAt(position, view.aim, up).setPosition(position);
  }
  hintCamera.updateMatrixWorld(true);
  renderCamera = hintCamera;
  debug?.setCamera(hintCamera);
  controls.enabled = false;
  canvas.dataset.view = `hint ${view.node}`;
}

function backToOrbit(): void {
  renderCamera = camera;
  controls.enabled = true;
  canvas.dataset.view = 'orbit';
  debug?.setCamera(camera);
  debug?.notifyOrbit();
}
const ORBIT_START = { position: new THREE.Vector3(0, 1, 3), target: new THREE.Vector3(0, 1, 0), near: 0.1, far: 20 };
controls.target.copy(ORBIT_START.target);
controls.update();

function applyOrbit(position: THREE.Vector3, target: THREE.Vector3, near: number, far: number): void {
  backToOrbit();
  camera.position.copy(position);
  controls.target.copy(target);
  camera.near = near; camera.far = far;
  camera.updateProjectionMatrix();
  controls.update();
}

/** The model's bounds, or its node positions when it has no geometry; extra points widen them. */
function subjectBox(extra: THREE.Vector3[] = []): THREE.Box3 {
  const box = new THREE.Box3();
  if (currentGLTF == null) return box.setFromPoints(extra);
  currentGLTF.scene.updateMatrixWorld(true);
  box.setFromObject(currentGLTF.scene);
  if (box.isEmpty()) currentGLTF.scene.traverse((o) => box.expandByPoint(o.getWorldPosition(new THREE.Vector3())));
  for (const point of extra) box.expandByPoint(point);
  return box;
}

// While the inspector is open, the orbit view is centred, and framing fitted, between the drawer and the Controls panel.
function viewportInsets(): { left: number; right: number } {
  const drawer = document.getElementById('debug-drawer');
  if (!paramsDebug.debugMode || debugHidden || drawer == null) return { left: 0, right: 0 };
  return { left: drawer.getBoundingClientRect().right, right: window.innerWidth - gui.domElement.getBoundingClientRect().left };
}

function applyViewOffset(): { aspect: number } {
  const { shift, aspect } = freeViewport(window.innerWidth, window.innerHeight, viewportInsets());
  if (shift === 0) camera.clearViewOffset();
  else camera.setViewOffset(window.innerWidth, window.innerHeight, -shift, 0, window.innerWidth, window.innerHeight);
  camera.updateProjectionMatrix();
  return { aspect };
}

// Fitting is this viewer's choice; the bundled example keeps the authored start so its first frame never changes.
function frameSubject(extra: THREE.Vector3[] = []): void {
  const box = subjectBox(extra);
  const direction = camera.position.clone().sub(controls.target);
  if (direction.lengthSq() === 0) direction.set(0, 0, 1);
  const { aspect } = applyViewOffset();
  const fit = fitOrbit({ min: box.min.toArray(), max: box.max.toArray() }, direction.toArray(), camera.fov, aspect, ORBIT_START);
  if (fit != null) applyOrbit(new THREE.Vector3(...fit.position), new THREE.Vector3(...fit.target), fit.near, fit.far);
}

function resetOrbit(): void {
  applyOrbit(ORBIT_START.position, ORBIT_START.target, ORBIT_START.near, ORBIT_START.far);
}
(document.getElementById('frame-subject') as HTMLButtonElement).addEventListener('click', () => frameSubject());

const scene = new THREE.Scene();

const light = new THREE.DirectionalLight(0xffffff, Math.PI);
light.position.set(1, 2, 3);
scene.add(light);

// == gui for skeletons ============================================================================
const paramsSkeleton: Record<string, any> = {
  'vrmAnimation': 'none',
  'showHelper': false,
};
const guiSkeletons = gui.addFolder('Skeleton');

const SMARTPHONE_CREDIT: ExtraCredit = {
  text: 'Motion source: 使いどころに困るモーションセット by へすい/rerofumi',
  href: 'https://booth.pm/ja/items/5527394',
};
const vrmAnimationController = guiSkeletons.add(paramsSkeleton, 'vrmAnimation', [ 'none', 'smartphone' ]).onChange((value) => {
  if (value === 'smartphone') {
    loadVRMAnimation(smartphoneVrma, 'smartphone', [SMARTPHONE_CREDIT]).catch((error) => console.error(error));
  } else {
    stopVRMAnimation();
  }
});

guiSkeletons.add(paramsSkeleton, 'showHelper').onChange(() => {
  updateSkeletonMappingHelperVisibility();
});

// == gui for visibility ===========================================================================
const paramsVisibility = {
  view: 'third_person',
};
const guiVisibility = gui.addFolder('Visibility');
// The viewer's role logic: first-person view applies `first_person`, every other
// view applies `third_person`. `no_role_logic` models an application without
// visibility-role logic, where every standard role applies in every view.
guiVisibility.add(paramsVisibility, 'view', ['third_person', 'first_person', 'no_role_logic']).onChange(() => {
  updateVisibility();
});

// == gui for expressions ==========================================================================
const paramsExpressions: Record<string, number> = {};
const guiExpressions = gui.addFolder('Expressions');

const paramsLookat = {
  lookAtMode: 'none' as 'none' | 'camera',
};
const guiLookat = gui.addFolder('Look-at');
guiLookat.add(paramsLookat, 'lookAtMode', [ 'none', 'camera' ]).onChange((value) => {
  if (value !== 'none' && currentLookat == null) {
    console.warn('VRMC_character_expression_lookat extension is not available in this model.');
  }

  if (value === 'none' && currentLookat != null && currentExpressionManager != null) {
    // reset
    currentLookat.target = null;
    currentLookat.applyFromYawPitchToExpressionManager(currentExpressionManager, 0.0, 0.0);
  }
});

function setupExpressionsGUI() {
  for (const controller of guiExpressions.controllersRecursive()) controller.destroy();
  for (const label of Object.keys(paramsExpressions)) delete paramsExpressions[label];

  // add expression parameters to the GUI
  for (const expression of currentExpressionManager?.expressions ?? []) {
    const label = `${expression.expressionName} (${expression.index})`;
    paramsExpressions[label] = expression.weight;
    guiExpressions.add(paramsExpressions, label, 0, 1).onChange((value) => {
      currentExpressionManager?.setValue(expression.index, value);
    });
  }
}

// == gui for camera hint ==========================================================================
const paramsCameraHint = {
  showCameraHint: false,
};
const guiCameraHint = gui.addFolder('Camera Hint');

guiCameraHint.add(paramsCameraHint, 'showCameraHint');

// == gui for reference pose =======================================================================
// Preview only: the selected tagged animation's resolved pose is applied while rendering and the
// live node state is restored afterwards, so ordinary animation and expressions are unaffected.
const paramsReferencePose = {
  referencePose: 'none',
};
const guiReferencePose = gui.addFolder('Reference Pose');
const referencePoseByLabel = new Map<string, KHRCharacterReferencePose>();

function setupReferencePoseGUI() {
  for (const controller of guiReferencePose.controllersRecursive()) controller.destroy();
  referencePoseByLabel.clear();
  for (const pose of currentReferencePoses ?? []) {
    const label = `#${pose.animationIndex} ${pose.poseType}${pose.isStandardPoseType ? '' : ' (custom)'}${pose.animationName != null ? ` "${pose.animationName}"` : ''}`;
    referencePoseByLabel.set(label, pose);
  }
  paramsReferencePose.referencePose = 'none';
  guiReferencePose.add(paramsReferencePose, 'referencePose', ['none', ...referencePoseByLabel.keys()]);
}

// == gui for look-at targets ======================================================================
const paramsLookatTargets = {
  showLookatTargets: false,
};
const guiLookatTargets = gui.addFolder('Look-at Targets');
guiLookatTargets.add(paramsLookatTargets, 'showLookatTargets');

// == gltf =========================================================================================
let currentGLTF: GLTF | null = null;
let currentSkeletonMappingHelper: KHRCharacterSkeletonMappingHelper | null = null;
let currentExpressionManager: KHRCharacterExpressionManager | null = null;
let currentLookat: VRMCCharacterExpressionLookat | null = null;
let currentVRMHumanoidRestPose: KHRCharacterVRMHumanoidRestPose | null = null;
let currentVRMAnimation: VRMAnimation | null = null;
let currentVRMAnimationName: string | null = null;
let currentAnimationMixer: THREE.AnimationMixer | null = null;
let currentCameraHints: KHRNodeCameraHint[] | null = null;
let currentNodeVisibilityHint: KHRNodeVisibilityHint | null = null;
let currentMeshPrimitiveVisibilityHint: KHRMeshPrimitiveVisibilityHint | null = null;
let currentReferencePoses: KHRCharacterReferencePose[] | null = null;
let currentLookatTargets: KHRNodeLookatTargetMarker[] | null = null;
let currentLookatTargetHelper: KHRNodeLookatTargetHelper | null = null;

function playVRMAnimation() {
  // stop existing animation
  if (currentAnimationMixer != null) {
    currentAnimationMixer.stopAllAction();
  }
  setRetargetActivity(null);

  // play new animation, if both character and animation are available
  if (currentVRMAnimation != null) {
    if (currentVRMHumanoidRestPose == null || currentAnimationMixer == null) {
      console.warn('Unable to play VRM animation. Skeletal rig mapping "vrm1_humanoid" is not available in this model.');
      return;
    }

    const humanoidTracks = createKHRCharacterHumanoidAnimationTracks(currentVRMAnimation, currentVRMHumanoidRestPose);
    const clip = new THREE.AnimationClip('Clip', currentVRMAnimation.duration, [...humanoidTracks.translation.values(), ...humanoidTracks.rotation.values()]);
    currentAnimationMixer.clipAction(clip).play();
    const tracks = [...humanoidTracks.rotation, ...humanoidTracks.translation].map(([bone, track]) => ({ bone, track: track.name }));
    const sourceBones = [...new Set([...currentVRMAnimation.humanoidTracks.rotation.keys(), ...currentVRMAnimation.humanoidTracks.translation.keys()])];
    setRetargetActivity({ clip: currentVRMAnimationName ?? 'VRM animation', sourceBones, tracks });
  }
}

type LoadOutcome = 'character' | 'stale';

/** Loads a character. A load that a newer one superseded is disposed without touching the scene. */
async function handleLoadGLTF(url: string, isCurrent: () => boolean): Promise<LoadOutcome> {
  const {
    gltf,
    skeletonMapping,
    expressionManager,
    lookat,
    cameraHints,
    nodeVisibilityHint,
    meshPrimitiveVisibilityHint,
    referencePoses,
    lookatTargets,
    vrmAnimations,
  } = await loadGLTF(url);

  if (vrmAnimations != null) throw new Error('This file is a VRM animation, not a character.');
  if (!isCurrent()) {
    VRMUtils.deepDispose(gltf.scene);
    return 'stale';
  }

  // dispose current resources
  if (currentGLTF != null) {
    scene.remove(currentGLTF.scene);
    VRMUtils.deepDispose(currentGLTF.scene);
  }

  if (currentSkeletonMappingHelper != null) {
    currentSkeletonMappingHelper.dispose();
  }

  if (currentLookatTargetHelper != null) {
    scene.remove(currentLookatTargetHelper);
    currentLookatTargetHelper.dispose();
    currentLookatTargetHelper = null;
  }

  // assign new resources
  currentGLTF = gltf;
  currentSkeletonMappingHelper = skeletonMapping != null
    ? new KHRCharacterSkeletonMappingHelper(skeletonMapping)
    : null;
  currentExpressionManager = expressionManager ?? null;
  currentLookat = lookat ?? null;
  currentReferencePoses = referencePoses ?? null;
  // When the asset tags a t_pose, VRM animation retargeting reads its rest data from that
  // resolved reference pose instead of the live node state.
  const tPose = currentReferencePoses?.find((pose) => pose.poseType === 't_pose');
  currentVRMHumanoidRestPose = skeletonMapping != null
    ? (tPose != null
      ? tPose.withPose(() => createKHRCharacterVRMHumanoidRestPose(skeletonMapping))
      : createKHRCharacterVRMHumanoidRestPose(skeletonMapping))
    : null;
  currentAnimationMixer = currentVRMHumanoidRestPose != null
    ? new THREE.AnimationMixer(gltf.scene)
    : null;
  currentCameraHints = cameraHints ?? null;
  currentNodeVisibilityHint = nodeVisibilityHint ?? null;
  currentMeshPrimitiveVisibilityHint = meshPrimitiveVisibilityHint ?? null;
  currentLookatTargets = lookatTargets ?? null;
  if (currentLookatTargets != null && currentLookatTargets.length > 0) {
    currentLookatTargetHelper = new KHRNodeLookatTargetHelper(currentLookatTargets);
    scene.add(currentLookatTargetHelper);
  }

  // setup GUI
  setupExpressionsGUI();
  setupReferencePoseGUI();
  updateVisibility();
  updateSkeletonMappingHelperVisibility();

  // add the gltf root to the scene
  scene.add(gltf.scene);

  playVRMAnimation();
  return 'character';
}

// == samples, credits and embedded clips ==========================================================
const viewerParams = parseViewerParams(location.search);
const conformanceFixtures = conformanceEntries(
  import.meta.glob('../tests/fixtures/conformance/*/*.gltf', { query: '?url', import: 'default', eager: true }) as Record<string, string>,
  conformanceSource);
const catalogEntries = [...(catalog as SampleEntry[]), ...conformanceFixtures];
const listedSamples = listSamples(catalogEntries, { all: viewerParams.samplesAll });
const credits = new CreditsFooter();
const picker = new SamplePicker(listedSamples, (entry) => { void loadSampleEntry(entry); });
const clipRow = document.getElementById('clip-row') as HTMLDivElement;
const clipSelect = document.getElementById('clip-select') as HTMLSelectElement;
let currentSummary: FileSummary | null = null;
let clipMixer: THREE.AnimationMixer | null = null;
const loads = createLoadSequencer();

function setSampleParam(id: string | null): void {
  const url = new URL(location.href);
  if (id != null) url.searchParams.set('sample', id); else url.searchParams.delete('sample');
  history.replaceState(null, '', url);
}

function stopClip(): void {
  clipMixer?.stopAllAction();
  if (clipSelect.value !== '') { clipSelect.value = ''; credits.setActiveClips([]); }
}

// Ordinary clips are a viewer choice: never auto-played, only when picked here.
function setupClipSelect(): void {
  clipMixer?.stopAllAction();
  clipMixer = currentGLTF != null ? new THREE.AnimationMixer(currentGLTF.scene) : null;
  const other = currentSummary?.animations.other ?? [];
  clipSelect.replaceChildren(new Option('none (not played)', ''));
  other.forEach((index, i) => clipSelect.append(new Option(`#${index} ${currentSummary!.animations.otherNames[i] ?? '(unnamed)'}`, String(index))));
  clipSelect.value = '';
  clipRow.hidden = other.length === 0;
}

clipSelect.addEventListener('change', () => {
  clipMixer?.stopAllAction();
  const index = clipSelect.value === '' ? null : Number(clipSelect.value);
  const clip = index != null ? currentGLTF?.animations[index] : undefined;
  if (clip == null || clipMixer == null) { credits.setActiveClips([]); return; }
  stopVRMAnimation();
  clipMixer.clipAction(clip).play();
  credits.setActiveClips([clip.name]);
});

// One parse at a time, so each console capture holds only its own load's warnings.
const parses = createExclusiveQueue();
const animationLoads = createLoadSequencer();
let characterLoading = false;
let loadedSampleId = 'dropped';

function isVRMAnimationFile(json: Record<string, any> | null): boolean {
  return json?.extensions?.VRMC_vrm_animation != null;
}

async function loadCharacterBytes(bytes: Uint8Array, name: string, sha256: string | null, isCurrent: () => boolean): Promise<LoadOutcome> {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  let json: Record<string, any> | null = null;
  try { json = parseGltfJson(bytes); } catch { json = null; }
  try {
    const captured = await parses.run(() => captureConsole(() => handleLoadGLTF(url, isCurrent)), isCurrent);
    if (captured === 'stale' || captured.result === 'stale' || !isCurrent()) return 'stale';
    const { messages, error } = captured;
    if (error != null) {
      setDebugSource({ gltf: null, json, fileName: name, sha256, messages, loadError: error });
      throw error;
    }
    currentGLTF!.scene.userData.khrViewerFile = name;
    currentSummary = json != null ? summarizeFile(json, { name, sha256 }) : null;
    setupClipSelect();
    setDebugSource({ gltf: currentGLTF, json, fileName: name, sha256, messages });
    return 'character';
  } finally {
    URL.revokeObjectURL(url);
  }
}

function appendDebugMessages(messages: LoadMessage[]): void {
  if (debugSource != null && messages.length > 0) setDebugSource({ ...debugSource, messages: [...(debugSource.messages ?? []), ...messages] });
}

/** The dropdown clip or a dropped .vrma; a newer pick, 'none' or an embedded clip supersedes it. Resolves false when superseded. */
async function loadVRMAnimation(url: string, name: string, extra: ExtraCredit[]): Promise<boolean> {
  const load = animationLoads.begin();
  const captured = await parses.run(() => captureConsole(() => loadGLTF(url)), load.isCurrent);
  if (captured === 'stale' || !load.isCurrent()) return false;
  if (captured.error != null) { appendDebugMessages(captured.messages); throw captured.error; }
  const animation = captured.result?.vrmAnimations?.[0];
  if (animation == null) throw new Error(`${name} is not a VRM animation`);
  stopClip();
  currentVRMAnimation = animation;
  currentVRMAnimationName = name;
  credits.setExtra(extra);
  const played = await captureConsole(async () => playVRMAnimation());
  appendDebugMessages([...captured.messages, ...played.messages]);
  return true;
}

function stopVRMAnimation(): void {
  animationLoads.begin();
  if (paramsSkeleton.vrmAnimation !== 'none') { paramsSkeleton.vrmAnimation = 'none'; vrmAnimationController.updateDisplay(); }
  currentVRMAnimation = null;
  currentVRMAnimationName = null;
  playVRMAnimation();
  credits.setExtra([]);
}

// == Debug mode: the reusable KHR_character debug module, mounted by this viewer ==================
// Nothing is built until Debug mode is first switched on; it is never remembered between visits.
let debug: KHRCharacterDebug | null = null;
let debugSource: KHRCharacterDebugSource | null = null;
let debugHidden = false;
let guiDebug: GUI | null = null;
const paramsDebugOverlays: Record<OverlayName, boolean> = { cameras: false, skeleton: false, fileLabels: false, bindings: false, retarget: false };
let retargetActivity: RetargetActivity | null = null;

function setRetargetActivity(activity: RetargetActivity | null): void {
  retargetActivity = activity;
  debug?.setRetargetActivity(activity);
}

function setDebugSource(source: KHRCharacterDebugSource): void {
  debugSource = source;
  backToOrbit();
  debug?.setSource(source);
}

// While the Expr tab drives a mapping set, the native sliders would silently disagree with the drivers.
function setNativeSlidersEnabled(enabled: boolean): void {
  for (const controller of guiExpressions.controllersRecursive()) controller.enable(enabled);
  if (!enabled) return;
  for (const expression of currentExpressionManager?.expressions ?? []) {
    currentExpressionManager?.setValue(expression.index, paramsExpressions[`${expression.expressionName} (${expression.index})`] ?? 0);
  }
}

function setDebugMode(enabled: boolean): void {
  paramsDebug.debugMode = enabled;
  debugModeController.updateDisplay();
  if (enabled && debug == null) {
    const leftColumn = document.getElementById('left-column') as HTMLDivElement;
    const drawer = Object.assign(document.createElement('div'), { id: 'debug-drawer' });
    const legendHost = Object.assign(document.createElement('div'), { id: 'debug-legend' });
    leftColumn.append(drawer);
    document.body.append(legendHost);
    debug = createKHRCharacterDebug({
      ...debugSource, container: drawer, legendContainer: legendHost, scene, camera,
      hostPolicies: viewerPolicyRows(camera), messageRules: viewerMessageRules, topics: viewerParams.debug.topics,
      facts: deviceFacts(maxTextureArrayLayers),
      legendHint: 'D toggles · Shift+H hides',
      onDriverModeChange: (mode) => setNativeSlidersEnabled(mode === 'direct'),
      onLookThrough: lookThroughHint,
      onBackToOrbit: backToOrbit,
      onFrameHints: (points) => frameSubject(points),
      retarget: { ...viewerRetarget, restFromTPose: true }, retargetActivity,
      onOverlayChange: (name, on) => { paramsDebugOverlays[name] = on; for (const c of guiDebug?.controllers ?? []) c.updateDisplay(); },
    });
    guiDebug = gui.addFolder('Debug');
    debugModeController.domElement.after(guiDebug.domElement);
    guiDebug.add(paramsDebugOverlays, 'cameras').name('Camera frusta').onChange((on: boolean) => debug?.setOverlay('cameras', on));
    guiDebug.add(paramsDebugOverlays, 'skeleton').name('Skeleton roles').onChange((on: boolean) => debug?.setOverlay('skeleton', on));
    guiDebug.add(paramsDebugOverlays, 'fileLabels').name('File labels').onChange((on: boolean) => debug?.setOverlay('fileLabels', on));
    guiDebug.add(paramsDebugOverlays, 'bindings').name('Expression bindings').onChange((on: boolean) => debug?.setOverlay('bindings', on));
    guiDebug.add(paramsDebugOverlays, 'retarget').name('Retarget rings').onChange((on: boolean) => debug?.setOverlay('retarget', on));
    paramsDebugOverlays.cameras = viewerParams.debug.topics.includes('cameras');
    paramsDebugOverlays.skeleton = paramsDebugOverlays.retarget = viewerParams.debug.topics.includes('skeleton');
    for (const c of guiDebug.controllers) c.updateDisplay();
  }
  if (enabled) (document.getElementById('about') as HTMLDetailsElement).open = false;
  debug?.setEnabled(enabled);
  guiDebug?.show(enabled);
  if (!enabled) {
    setNativeSlidersEnabled(true);
    backToOrbit();
  }
  document.body.classList.toggle('debug-on', enabled && !debugHidden);
  applyViewOffset();
}

window.addEventListener('keydown', (event) => {
  const action = debugKeyAction(event, document.activeElement as HTMLElement | null);
  if (action === 'toggle') setDebugMode(!paramsDebug.debugMode);
  if (action === 'hide' && debug != null && paramsDebug.debugMode) {
    debugHidden = !debugHidden;
    debug.setHidden(debugHidden);
    document.body.classList.toggle('debug-on', !debugHidden);
    applyViewOffset();
  }
});

async function loadSampleEntry(entry: SampleEntry): Promise<void> {
  const load = loads.begin();
  characterLoading = true;
  picker.show(entry, entry.features);
  picker.setStatus('busy', `Loading ${entry.title}…`);
  picker.setProgress(0, entry.bytes ?? 0);
  try {
    const loaded = await loadSampleBytes(entry, { bundledUrl: sampleGltf, signal: load.signal,
      onProgress: (done, total) => { if (load.isCurrent()) picker.setProgress(done, total); } });
    if (!load.isCurrent()) return;
    picker.setStatus('busy', 'Building the scene…');
    if (await loadCharacterBytes(loaded.bytes, entry.file, loaded.verification.sha256 ?? null, load.isCurrent) === 'stale') return;
    credits.setFile(entry);
    if (loaded.origin === 'bundled') resetOrbit(); else frameSubject();
    if (entry.features == null && currentSummary != null) picker.show(entry, sampleFeatures(currentSummary));
    const where = loaded.origin === 'remote' ? 'pinned testbed URL' : loaded.origin === 'bundled' ? 'bundled' : 'served locally';
    picker.setStatus('ok', `Ready · ${loaded.verification.detail} · ${where}`, entry.id);
    loadedSampleId = entry.id;
    setSampleParam(entry.id);
  } catch (error) {
    if (load.isCurrent() && !isAbortError(error)) picker.setStatus('error', `Load failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (load.isCurrent()) characterLoading = false;
  }
}

for (const entry of listedSamples) {
  // Same-origin HEAD probes only; nothing large is fetched until someone picks it or names it in ?sample=.
  if (entry.availability === 'local-only') {
    void isSamplePresent(entry.url!, entry.bytes!, fetch).then((present) => { if (!present) picker.markMissing(entry.id); });
  } else if (entry.availability === 'fetched') {
    void isSamplePresent(entry.url!, entry.bytes!, fetch).then((present) => { if (!present) picker.markRemote(entry.id); });
  }
}


// == camera hint helper ===========================================================================
const cameraHintHelper = new KHRNodeCameraHintHelper();
cameraHintHelper.matrixAutoUpdate = false;
scene.add(cameraHintHelper);

function updateCameraHintHelperTransform(hint: KHRNodeCameraHint): void {
  const frame = getInitialCameraFrame(hint);
  if (frame == null) { cameraHintHelper.visible = false; return; }
  cameraHintHelper.matrix.copy(frame);
  cameraHintHelper.matrixWorldNeedsUpdate = true;
}

function updateCameraHintHelper() {
  const hint = currentCameraHints?.find((h) => h.role === 'first_person');

  if (!paramsCameraHint.showCameraHint || hint == null) {
    cameraHintHelper.visible = false;
    return;
  }

  cameraHintHelper.visible = true;
  updateCameraHintHelperTransform(hint);
}

function getVisibilityView(): { tags: string[]; options: VisibilityRoleOptions } {
  if (paramsVisibility.view === 'no_role_logic') return { tags: [], options: { standardRolesWithLogic: [] } };
  return { tags: [paramsVisibility.view], options: {} };
}

function updateVisibility() {
  const { tags } = getVisibilityView();
  currentNodeVisibilityHint?.setView(tags);
  currentMeshPrimitiveVisibilityHint?.setView(tags);
}

function updateSkeletonMappingHelperVisibility() {
  currentSkeletonMappingHelper?.setVisible(paramsSkeleton.showHelper);
}

// == animation loop ===============================================================================
// Read-only handle for tests and the browser console.
const viewerHandle = { scene, camera, controls, THREE, frames: 0, get vrmAnimation() { return currentVRMAnimation != null ? currentVRMAnimationName : null; } };
(window as any).khrViewer = viewerHandle;

const timer = new THREE.Timer();
const lookatTarget = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  viewerHandle.frames++;
  timer.update();
  const delta = timer.getDelta();
  currentExpressionManager?.prepareFrame();

  if (currentLookat != null && currentExpressionManager != null) {
    if (paramsLookat.lookAtMode === 'camera') {
      renderCamera.getWorldPosition(lookatTarget);
      currentLookat.target = lookatTarget;
      currentLookat.applyFromTargetToExpressionManager(currentExpressionManager);
    }
  }

  currentAnimationMixer?.update(delta);
  clipMixer?.update(delta);
  currentExpressionManager?.update(delta);
  updateCameraHintHelper();
  const { tags, options } = getVisibilityView();
  const draw = () => {
    if (currentLookatTargetHelper != null) {
      currentLookatTargetHelper.visible = paramsLookatTargets.showLookatTargets;
      if (currentLookatTargetHelper.visible) currentLookatTargetHelper.update();
    }
    debug?.update(delta);
    css2dRenderer.render(scene, renderCamera); renderer.render(scene, renderCamera);
  };
  const pose = referencePoseByLabel.get(paramsReferencePose.referencePose);
  const render = () => { if (pose != null) pose.withPose(draw); else draw(); };
  if (currentNodeVisibilityHint) {
    currentNodeVisibilityHint.withView(tags, render, currentMeshPrimitiveVisibilityHint?.items, options);
  } else if (currentMeshPrimitiveVisibilityHint) {
    currentMeshPrimitiveVisibilityHint.withView(tags, render, options);
  } else render();
});

// == handle dnd ===================================================================================
// A dropped VRM animation joins the animation loads and leaves any character load running.
handleDragAndDrop(async (url, file) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let json: Record<string, any> | null = null;
  try { json = parseGltfJson(bytes); } catch { json = null; }
  if (isVRMAnimationFile(json)) {
    try {
      const applied = await loadVRMAnimation(url, file.name, [{ text: `Motion: ${file.name}, provenance unknown` }]);
      if (applied && !characterLoading) picker.setStatus('ok', `Ready · ${file.name} applied as a VRM animation`, loadedSampleId);
    } catch (error) {
      if (!characterLoading) picker.setStatus('error', `Load failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return;
  }
  const load = loads.begin();
  characterLoading = true;
  picker.setStatus('busy', `Loading ${file.name}…`);
  try {
    const sha256 = canHash() ? await sha256Hex(bytes) : null;
    if (!load.isCurrent()) return;
    const entry = sha256 != null ? findSampleByHash(catalogEntries, sha256) : undefined;
    if (await loadCharacterBytes(bytes, file.name, sha256, load.isCurrent) === 'stale') return;
    picker.show(entry ?? null, entry?.features ?? (currentSummary != null ? sampleFeatures(currentSummary) : null), file.name);
    frameSubject();
    credits.setFile(entry ?? null, file.name);
    setSampleParam(entry?.id ?? null);
    loadedSampleId = entry?.id ?? 'dropped';
    picker.setStatus('ok', entry != null ? `Ready · ${file.name} matches catalogue entry ${entry.id}`
      : `Ready · ${file.name} · provenance unknown${sha256 == null ? ' (hash unavailable here)' : ''}`, loadedSampleId);
  } catch (error) {
    if (load.isCurrent()) picker.setStatus('error', `Load failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (load.isCurrent()) characterLoading = false;
  }
});

// Rendering and drag-and-drop are live before the first sample arrives, so a slow download blocks nothing.
// load the requested sample, else the bundled hero, at the beginning
const requestedSample = listedSamples.find((entry) => entry.id === viewerParams.sample);
void loadSampleEntry(requestedSample ?? listedSamples[0]);
if (viewerParams.debug.enabled) setDebugMode(true);
if (viewerParams.sample != null && requestedSample == null) picker.setStatus('error', `Unknown sample "${viewerParams.sample}"; loaded the default instead`);

