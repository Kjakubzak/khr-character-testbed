// A minimal three.js host without the viewer: plain GLTFLoader + the KHR_character plugins + the debug module.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFAnimationPointerExtension } from '@needle-tools/three-animation-pointer';
import { KHRCharacterExpressionLoaderPlugin } from '../../src/khr-character/expressions/KHRCharacterExpressionLoaderPlugin';
import { KHRCharacterSkeletonLoaderPlugin } from '../../src/khr-character/skeleton/KHRCharacterSkeletonLoaderPlugin';
import { KHRNodeCameraHintLoaderPlugin } from '../../src/khr-character/camera-hint/KHRNodeCameraHintLoaderPlugin';
import { KHRCharacterReferencePoseLoaderPlugin } from '../../src/khr-character/reference-pose/KHRCharacterReferencePoseLoaderPlugin';
import { createKHRCharacterDebug } from '../../src/khr-character/debug/index';

const loader = new GLTFLoader();
loader.register((parser) => new GLTFAnimationPointerExtension(parser));
loader.register((parser) => new KHRCharacterSkeletonLoaderPlugin(parser));
loader.register((parser) => new KHRCharacterExpressionLoaderPlugin(parser));
loader.register((parser) => new KHRNodeCameraHintLoaderPlugin(parser));
loader.register((parser) => new KHRCharacterReferencePoseLoaderPlugin(parser));

const sample = new URLSearchParams(location.search).get('sample') ?? 'SC-FacePlus';
const gltf = await loader.loadAsync(`/samples/cc0/${sample}.glb`);
const scene = new THREE.Scene();
scene.add(gltf.scene);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
const modes: string[] = [];
const debug = createKHRCharacterDebug({
  container: document.getElementById('panel')!, legendContainer: document.getElementById('legend')!,
  gltf, scene, camera, fileName: `${sample}.glb`, topics: ['file'],
  onDriverModeChange: (mode) => modes.push(mode),
});
debug.update(0);
(window as any).debugHost = { debug, gltf, scene, modes, THREE };
document.getElementById('status')!.textContent = 'Ready';
