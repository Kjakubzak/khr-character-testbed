import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { getInitialCameraFrame, type KHRNodeCameraHint } from '../camera-hint/KHRNodeCameraHint.ts';
import { FRUSTUM_DEPTH, SUBJECT_DASHES, dashedSegments, frustumOutline } from './cameras.ts';
import { MAX_LABELS, placeLabels, type LabelRect } from './labelLayout.ts';
import { nearestMappedAncestors, retargetChain, unmappedSkinJoints, type RetargetActivity } from './skeleton.ts';
import { fileLabelTargets } from './labels.ts';
import { classifyBindingTarget } from './expressions.ts';
import type { KHRCharacterExpressionManager } from '../expressions/KHRCharacterExpressionManager.ts';
import { DEBUG_TOKENS } from './tokens.ts';
import type { DebugContext } from './panels/context.ts';

const FILE_COLOUR = DEBUG_TOKENS.classes.file.text;
const ABSENT_COLOUR = DEBUG_TOKENS.classes.absent.fill;
const ORDER = 10000;
const lineMaterial = (color: string, opacity = 1) => new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity });

const LABEL_CENTER_Y = 1.2;

function label(text: string, cls = ''): THREE.Object3D {
  if (text === '') return new THREE.Object3D();
  const element = document.createElement('div');
  element.className = `khrdbg-label ${cls}`.trim();
  element.textContent = text;
  const object = new CSS2DObject(element);
  object.center.set(0, LABEL_CENTER_Y);
  return object;
}

type Size = { width: number; height: number };

/** Measures, in one layout pass, every label not measured yet; sizes are kept on the label (its text never changes). */
function measureLabels(objects: readonly CSS2DObject[]): void {
  const pending = objects.filter((o) => o.userData.khrdbgSize == null);
  if (pending.length === 0) return;
  // A label the renderer has not drawn yet is detached or display:none, which measures 0×0.
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
  const detached = pending.filter((o) => o.element.parentNode == null).map((o) => o.element);
  const displays = pending.map((o) => o.element.style.display);
  box.append(...detached);
  document.body.append(box);
  for (const o of pending) o.element.style.display = '';
  const sizes = pending.map((o) => ({ width: o.element.offsetWidth, height: o.element.offsetHeight }));
  pending.forEach((o, i) => { o.element.style.display = displays[i]; if (sizes[i].width > 0) o.userData.khrdbgSize = sizes[i]; });
  for (const element of detached) element.remove();
  box.remove();
}

/**
 * Labels from every overlay, nearest the camera first, are shown only where they overlap no label already shown
 * (placeLabels), up to MAX_LABELS; the others are hidden while their markers stay. Call after the overlays update,
 * passing their groups in a fixed order: labels at the same distance keep that order.
 * Without a viewport, the size of the element the labels are drawn into is used, else the window's.
 */
export function createLabelPlacer(): (groups: Iterable<THREE.Object3D>, camera: THREE.Camera, viewport?: HTMLElement | null) => void {
  const labels: CSS2DObject[] = [];
  const candidates: Array<{ object: CSS2DObject; distance: number; rect: LabelRect }> = [];
  const v = new THREE.Vector3(), eye = new THREE.Vector3();
  // Labels are hidden through `visible`, so they are collected whatever their own flag says.
  const collect = (o: THREE.Object3D) => {
    if (o instanceof CSS2DObject) labels.push(o);
    else if (o.visible) o.children.forEach(collect);
  };
  return (groups, camera, viewport) => {
    for (const group of groups) { group.updateMatrixWorld(true); collect(group); }
    const layer = viewport ?? labels.find((o) => o.element.parentElement != null)?.element.parentElement;
    const width = layer?.clientWidth || window.innerWidth, height = layer?.clientHeight || window.innerHeight;
    camera.updateMatrixWorld();
    camera.getWorldPosition(eye);
    measureLabels(labels);
    for (const object of labels) {
      object.visible = false;
      if (!object.layers.test(camera.layers)) continue;
      object.getWorldPosition(v);
      const distance = v.distanceToSquared(eye);
      v.project(camera);
      if (!(v.z >= -1 && v.z <= 1)) continue;
      const size: Size = object.userData.khrdbgSize ?? { width: 0, height: 0 };
      candidates.push({ object, distance, rect: {
        x: (v.x * 0.5 + 0.5) * width - object.center.x * size.width,
        y: (-v.y * 0.5 + 0.5) * height - object.center.y * size.height,
        width: size.width, height: size.height } });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    placeLabels(candidates.map((c) => c.rect), MAX_LABELS, { width, height }).forEach((placed, i) => { candidates[i].object.visible = placed; });
    labels.length = candidates.length = 0;
  };
}

/** Maps glTF node indices to the objects GLTFLoader made for them. */
export function nodeObjects(ctx: DebugContext): Map<number, THREE.Object3D> {
  const map = new Map<number, THREE.Object3D>();
  ctx.gltf?.scene.traverse((object) => {
    const index = ctx.gltf!.parser.associations.get(object)?.nodes;
    if (index != null && !map.has(index)) map.set(index, object);
  });
  return map;
}

export interface Overlay { readonly group: THREE.Group; update(): void; dispose(): void }

function disposeGroup(group: THREE.Group): void {
  group.removeFromParent();
  group.traverse((o) => {
    (o as THREE.Mesh).geometry?.dispose();
    const material = (o as THREE.Mesh).material as THREE.Material | undefined;
    material?.dispose();
    if (o instanceof CSS2DObject) o.element.remove();
  });
}

/** T-D1: a small FILE label on every node that carries KHR data, at the node's live position. */
export function fileLabelsOverlay(ctx: DebugContext): Overlay {
  const group = new THREE.Group();
  group.name = 'khrdbg-file-labels';
  const objects = nodeObjects(ctx);
  const items = (ctx.json ? fileLabelTargets(ctx.json) : []).filter((l) => objects.has(l.node)).map((l) => {
    const anchor = new THREE.Object3D();
    anchor.add(label(l.text, 'khrdbg-label-file'));
    group.add(anchor);
    return { anchor, object: objects.get(l.node)! };
  });
  return {
    group,
    update() { for (const { anchor, object } of items) object.getWorldPosition(anchor.position); },
    dispose() { disposeGroup(group); },
  };
}

const DERIVED_COLOUR = DEBUG_TOKENS.classes.derived.text;
const BOX_EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];

/** T-D3: the three.js objects one expression writes (morph meshes, joints, textured meshes), outlined as THREE.JS. */
export function bindingsOverlay(ctx: DebugContext, expressionIndex: number): Overlay {
  const group = new THREE.Group();
  group.name = 'khrdbg-bindings';
  const manager = ctx.gltf?.userData.khrCharacterExpressionManager as KHRCharacterExpressionManager | undefined;
  const expression = manager != null ? [...manager.expressions].find((e) => e.index === expressionIndex) : undefined;
  const objects = nodeObjects(ctx);
  const boxes: Array<{ object: THREE.Object3D; lines: THREE.LineSegments; anchor: THREE.Object3D }> = [];
  const joints: Array<{ object: THREE.Object3D; axes: THREE.LineSegments }> = [];
  const materialMeshes = (index: number) => {
    const found: THREE.Mesh[] = [];
    ctx.gltf?.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (ctx.gltf!.parser.associations.get(m)?.materials === index) { found.push(mesh); return; }
    });
    return found;
  };
  const outline = (object: THREE.Object3D, text: string) => {
    const lines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial(DERIVED_COLOUR));
    lines.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOX_EDGES.length * 3), 3));
    lines.renderOrder = ORDER; lines.frustumCulled = false;
    const anchor = new THREE.Object3D();
    anchor.add(label(text, 'khrdbg-label-derived'));
    group.add(lines, anchor);
    boxes.push({ object, lines, anchor });
  };
  for (const channel of expression?.channels ?? []) {
    const target = classifyBindingTarget(channel.target);
    const tag = `[${expressionIndex}]`;
    if (target?.kind === 'mesh') {
      const node = objects.get(target.node);
      const meshes: THREE.Object3D[] = [];
      // A node's primitives are its descendants up to the next object made for another glTF node.
      const collect = (o: THREE.Object3D) => {
        const owner = ctx.gltf?.parser.associations.get(o)?.nodes;
        if (o !== node && owner != null && owner !== target.node) return;
        if ((o as THREE.Mesh).morphTargetInfluences != null) meshes.push(o);
        o.children.forEach(collect);
      };
      if (node != null) collect(node);
      meshes.forEach((mesh, i) => outline(mesh, i === 0 ? `${tag} morph · node #${target.node}${mesh.name ? ` · ${mesh.name}` : ''}` : ''));
    } else if (target?.kind === 'joint') {
      const node = objects.get(target.node);
      if (node == null) continue;
      const axes = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial(DERIVED_COLOUR));
      axes.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.06, 0, 0, 0, 0, 0, 0, 0.06, 0, 0, 0, 0, 0, 0, 0.06], 3));
      axes.renderOrder = ORDER; axes.matrixAutoUpdate = false;
      axes.add(label(`${tag} joint ${target.property} · node #${target.node}${node.name ? ` · ${node.name}` : ''}`, 'khrdbg-label-derived'));
      group.add(axes);
      joints.push({ object: node, axes });
    } else if (target?.kind === 'texture') {
      materialMeshes(target.material).forEach((mesh, i) => outline(mesh, i === 0 ? `${tag} texture ${target.slot.split('/').pop()} ${target.property} · material #${target.material}` : ''));
    }
  }
  const box = new THREE.Box3(), scale = new THREE.Vector3(), position = new THREE.Vector3(), rotation = new THREE.Quaternion();
  return {
    group,
    update() {
      for (const b of boxes) {
        box.setFromObject(b.object);
        if (box.isEmpty()) continue;
        const array = (b.lines.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
        for (let i = 0; i < BOX_EDGES.length; i++) {
          const c = BOX_EDGES[i];
          array[i * 3] = c & 1 ? box.max.x : box.min.x;
          array[i * 3 + 1] = c & 2 ? box.max.y : box.min.y;
          array[i * 3 + 2] = c & 4 ? box.max.z : box.min.z;
        }
        b.lines.geometry.attributes.position.needsUpdate = true;
        b.anchor.position.set(box.max.x, box.max.y, box.max.z);
      }
      for (const j of joints) {
        j.object.matrixWorld.decompose(position, rotation, scale);
        j.axes.matrix.compose(position, rotation, scale.set(1, 1, 1));
        j.axes.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() { disposeGroup(group); },
  };
}

/** Every camera hint: the file projection at the hint's initial frame (SPEC-CALC) and its subject point. */
export function cameraFrustaOverlay(ctx: DebugContext): Overlay {
  const group = new THREE.Group();
  group.name = 'khrdbg-camera-frusta';
  const hints = (ctx.gltf?.userData.khrNodeCameraHints ?? []) as KHRNodeCameraHint[];
  const facts = ctx.summary?.cameraHints.items ?? [];
  const items = hints.map((hint) => {
    const index = ctx.gltf?.parser.associations.get(hint.node)?.nodes;
    const fact = facts.find((f) => f.node === index);
    const frame = new THREE.Group();
    frame.matrixAutoUpdate = false;
    const outline = new THREE.BufferGeometry();
    outline.setAttribute('position', new THREE.Float32BufferAttribute(frustumOutline(fact?.camera != null ? ctx.json?.cameras?.[fact.camera] : null, FRUSTUM_DEPTH), 3));
    const lines = new THREE.LineSegments(outline, lineMaterial(FILE_COLOUR));
    lines.renderOrder = ORDER;
    frame.add(lines, label(`${fact?.displayName ?? hint.role} · ${hint.role}`));
    group.add(frame);
    let subject: { line: THREE.LineSegments; marker: THREE.LineSegments } | null = null;
    if (hint.targetNode != null) {
      const dashedGeometry = new THREE.BufferGeometry();
      dashedGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SUBJECT_DASHES * 6), 3));
      const dashed = new THREE.LineSegments(dashedGeometry, lineMaterial(FILE_COLOUR, 0.8));
      dashed.frustumCulled = false;
      const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.02, 1)), lineMaterial(FILE_COLOUR));
      dashed.renderOrder = ring.renderOrder = ORDER;
      ring.add(label('subject point', 'khrdbg-label-quiet'));
      group.add(dashed, ring);
      subject = { line: dashed, marker: ring };
    }
    return { hint, frame, subject };
  });
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const from = [0, 0, 0], to = [0, 0, 0];
  return {
    group,
    update() {
      for (const { hint, frame, subject } of items) {
        const matrix = getInitialCameraFrame(hint);
        frame.visible = matrix != null;
        if (matrix != null) { frame.matrix.copy(matrix); frame.matrixWorldNeedsUpdate = true; }
        if (subject != null && hint.targetNode != null && matrix != null) {
          a.setFromMatrixPosition(matrix);
          hint.targetNode.getWorldPosition(b);
          subject.marker.position.copy(b);
          const position = subject.line.geometry.attributes.position as THREE.BufferAttribute;
          from[0] = a.x; from[1] = a.y; from[2] = a.z; to[0] = b.x; to[1] = b.y; to[2] = b.z;
          dashedSegments(from, to, position.array as Float32Array);
          position.needsUpdate = true;
        }
      }
    },
    dispose() { disposeGroup(group); },
  };
}

/** Role → node dots, segments to the nearest mapped ancestor, unmapped skin joints in grey, optional labels. */
export function skeletonRolesOverlay(ctx: DebugContext, setId: string, labels: boolean): Overlay {
  const group = new THREE.Group();
  group.name = 'khrdbg-skeleton-roles';
  const set = ctx.summary?.skeletonMappings.items.find((s) => s.set === setId);
  const objects = nodeObjects(ctx);
  const roles = (set?.roles ?? []).filter((r) => r.node != null && objects.has(r.node));
  const mapped = new Set(roles.map((r) => r.node!));
  const pairs = ctx.json ? nearestMappedAncestors(ctx.json, mapped) : [];
  const loose = ctx.json ? unmappedSkinJoints(ctx.json, mapped).filter((n) => objects.has(n)) : [];
  const dot = new THREE.OctahedronGeometry(0.008);
  const fileMaterial = new THREE.MeshBasicMaterial({ color: FILE_COLOUR, depthTest: false, depthWrite: false, transparent: true });
  const looseMaterial = new THREE.MeshBasicMaterial({ color: ABSENT_COLOUR, depthTest: false, depthWrite: false, transparent: true, opacity: 0.7 });
  const markers = [...roles.map((r) => ({ node: r.node!, mesh: new THREE.Mesh(dot, fileMaterial), text: `${r.role} · #${r.node}` })),
    ...loose.map((node) => ({ node, mesh: new THREE.Mesh(dot, looseMaterial), text: '' }))];
  for (const m of markers) {
    m.mesh.renderOrder = ORDER;
    if (m.mesh.material === looseMaterial) m.mesh.scale.setScalar(0.6);
    if (labels && m.text) m.mesh.add(label(m.text));
    group.add(m.mesh);
  }
  const segments = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial(FILE_COLOUR, 0.85));
  segments.renderOrder = ORDER;
  group.add(segments);
  const position = new Float32Array(pairs.length * 6);
  segments.geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  const v = new THREE.Vector3();
  return {
    group,
    update() {
      for (const m of markers) objects.get(m.node)!.getWorldPosition(m.mesh.position);
      for (let i = 0; i < pairs.length; i++) {
        objects.get(pairs[i][0])!.getWorldPosition(v);
        position[i * 6] = v.x; position[i * 6 + 1] = v.y; position[i * 6 + 2] = v.z;
        objects.get(pairs[i][1])!.getWorldPosition(v);
        position[i * 6 + 3] = v.x; position[i * 6 + 4] = v.y; position[i * 6 + 5] = v.z;
      }
      segments.geometry.attributes.position.needsUpdate = true;
    },
    dispose() { dot.dispose(); disposeGroup(group); },
  };
}

const RING_SEGMENTS = 32;
function ringGeometry(dashed: boolean): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < RING_SEGMENTS; i += dashed ? 2 : 1) {
    const a = (i / RING_SEGMENTS) * Math.PI * 2, b = ((i + 1) / RING_SEGMENTS) * Math.PI * 2;
    points.push(Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}

/** T-D4: a ring on every role the host's retarget drives right now; grey dashed rings on roles it skips by choice. */
export function retargetRingsOverlay(ctx: DebugContext, activity: RetargetActivity | null): Overlay {
  const group = new THREE.Group();
  group.name = 'khrdbg-retarget-rings';
  const set = ctx.retarget != null ? ctx.summary?.skeletonMappings.items.find((s) => s.set === ctx.retarget!.setId) : undefined;
  const objects = nodeObjects(ctx);
  const rings = activity != null && set != null ? retargetChain(set.set, set.roles, activity, ctx.retarget!).rings.filter((r) => objects.has(r.node)) : [];
  const size = new THREE.Vector3();
  if (ctx.gltf != null) new THREE.Box3().setFromObject(ctx.gltf.scene).getSize(size);
  const radius = Math.max(0.01, size.y * 0.025);
  const solid = ringGeometry(false), dashed = ringGeometry(true);
  const drivenMaterial = lineMaterial(DERIVED_COLOUR), skippedMaterial = lineMaterial(ABSENT_COLOUR, 0.8);
  const items = rings.map((r) => {
    const line = new THREE.LineSegments(r.kind === 'driven' ? solid : dashed, r.kind === 'driven' ? drivenMaterial : skippedMaterial);
    line.renderOrder = ORDER;
    line.scale.setScalar(r.kind === 'driven' ? radius : radius * 1.3);
    line.userData.khrdbgRing = r;
    group.add(line);
    return { line, object: objects.get(r.node)! };
  });
  return {
    group,
    update() {
      for (const { line, object } of items) {
        object.getWorldPosition(line.position);
        if (ctx.camera != null) line.quaternion.copy(ctx.camera.quaternion);
      }
    },
    dispose() { solid.dispose(); dashed.dispose(); disposeGroup(group); },
  };
}
