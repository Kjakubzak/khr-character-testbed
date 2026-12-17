import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { getInitialCameraFrame, type KHRNodeCameraHint } from '../camera-hint/KHRNodeCameraHint.ts';
import { SUBJECT_DASHES, dashedSegments, frustumOutline } from './cameras.ts';
import { nearestMappedAncestors, unmappedSkinJoints } from './skeleton.ts';
import { fileLabelTargets } from './labels.ts';
import { DEBUG_TOKENS } from './tokens.ts';
import type { DebugContext } from './panels/context.ts';

const FILE_COLOUR = DEBUG_TOKENS.classes.file.text;
const ABSENT_COLOUR = DEBUG_TOKENS.classes.absent.fill;
const ORDER = 10000;
const lineMaterial = (color: string, opacity = 1) => new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity });

function label(text: string, cls = ''): CSS2DObject {
  const element = document.createElement('div');
  element.className = `khrdbg-label ${cls}`.trim();
  element.textContent = text;
  const object = new CSS2DObject(element);
  object.center.set(0, 1.2);
  return object;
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
    outline.setAttribute('position', new THREE.Float32BufferAttribute(frustumOutline(fact?.camera != null ? ctx.json?.cameras?.[fact.camera] : null, 0.25), 3));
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
          dashedSegments([a.x, a.y, a.z], [b.x, b.y, b.z], position.array as Float32Array);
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
      pairs.forEach(([child, parent], i) => {
        objects.get(child)!.getWorldPosition(v); position.set([v.x, v.y, v.z], i * 6);
        objects.get(parent)!.getWorldPosition(v); position.set([v.x, v.y, v.z], i * 6 + 3);
      });
      segments.geometry.attributes.position.needsUpdate = true;
    },
    dispose() { dot.dispose(); disposeGroup(group); },
  };
}
