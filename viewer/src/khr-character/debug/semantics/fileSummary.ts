// TypeScript port of the shared reference summariser (khr-character-semantics/1, FILE and SPEC-CALC layers).
// Its output must equal the vendored goldens in tests/fixtures/semantics for the same bytes.

export const SEMANTICS_SCHEMA = 'khr-character-semantics/1';
export const SPEC_REVISION = 'd854c22f';
const EXPR = 'KHR_character_expression';
const KINDS = ['morphtarget', 'joint', 'texture_transform'] as const;
export const HINTS_NOT_REQUIRED = ['KHR_node_camera_hint', 'KHR_node_visibility_hint', 'KHR_mesh_primitive_visibility_hint'];

type Json = Record<string, any>;
const obj = (value: unknown): Json => (value != null && typeof value === 'object' && !Array.isArray(value) ? value as Json : {});
const arr = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const isIndex = (value: unknown, length: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;

export interface SemanticIssue { code: string; severity: 'error' | 'warning'; pointer: string; specRef?: string; message?: string }
export interface CameraHintFacts {
  node: number; nodeName: string | null; role: string | null; camera: number | null; targetNode: number | null;
  label: string | null; displayName: string | null; nodeCamera: number | null; projection: string | null; pointer: string;
}
export interface ExpressionFacts {
  index: number; name: string | null; animation: number | null; kinds: string[]; channels: Record<string, number[]>;
  suppressions: Array<{ target?: number; type?: string; amount?: number; threshold?: number }>; pointer: string;
  specCalc: { T: number | null; inputs: string };
}
export interface FileSummary {
  schema: string; specRevision: string; tool: string; file: { name: string | null; sha256: string | null };
  designation: { layer: 'file'; pointer: string; listed: boolean; required: boolean; legacyObject: boolean };
  extensions: { layer: 'file'; used: string[]; required: string[] };
  animations: { layer: 'file'; total: number; expression: number[]; referencePose: number[]; other: number[]; otherNames: Array<string | null> };
  expressions: { layer: 'file'; count: number; items: ExpressionFacts[] };
  expressionMappings: { layer: 'file'; items: Array<{ set: string; pointer: string; inputs: Array<{ name: string; sources: Array<{ expression: number | null; weight: number | null }> }> }> };
  skeletonMappings: { layer: 'file'; items: Array<{ set: string; pointer: string; roles: Array<{ role: string; node: number | null; nodeName: string | null }> }> };
  referencePoses: { layer: 'file'; items: Array<{ animation: number; name: string | null; poseType: string | null; targetNodes: number; pointer: string }> };
  cameraHints: { layer: 'file'; items: CameraHintFacts[] };
  lookAtMarkers: { layer: 'file'; items: Json[] };
  nodeVisibilityHints: { layer: 'file'; items: Array<{ node: number; nodeName: string | null; roles: string[]; label: string | null; displayName: string; pointer: string }> };
  primitiveVisibilityHints: { layer: 'file'; items: Array<{ mesh: number; primitive: number; roles: string[]; label: string | null; displayName: string; pointer: string }> };
  derived: unknown[]; policy: unknown[]; notes: Array<{ text: string; specRef: string }>; issues: SemanticIssue[];
}

/** Display names follow the spec: camera hint label > node.name > role (CAM:119). */
export const cameraHintDisplayName = (label: unknown, nodeName: unknown, role: unknown): string | null =>
  (label as string) || (nodeName as string) || (role as string) || null;
/** Node visibility hint label > node.name > roles (NVH:89). */
export const nodeHintDisplayName = (label: unknown, nodeName: unknown, roles: string[]): string =>
  (label as string) || (nodeName as string) || roles.join(',');
/** Primitive visibility hint label > roles (PVH:78); a primitive has no name of its own. */
export const primitiveHintDisplayName = (label: unknown, roles: string[]): string => (label as string) || roles.join(',');

/** T = max(last(s)) over the samplers the animation's channels reference (EX:132-152), from accessor max. */
function duration(gltf: Json, anim: Json): number | null {
  const samplers = arr(anim.samplers), accessors = arr(gltf.accessors);
  let best: number | null = null;
  for (const channel of arr(anim.channels)) {
    const s = obj(channel).sampler;
    if (!isIndex(s, samplers.length)) return null;
    const accessor = obj(samplers[s]).input;
    if (!isIndex(accessor, accessors.length)) return null;
    const max = obj(accessors[accessor]).max;
    if (!Array.isArray(max) || max.length === 0) return null;
    best = best == null ? max[0] : Math.max(best, max[0]);
  }
  return best;
}

export function summarizeFile(gltf: Json, options: { name?: string | null; sha256?: string | null; tool?: string } = {}): FileSummary {
  const ext = obj(gltf.extensions), used: string[] = arr(gltf.extensionsUsed), required: string[] = arr(gltf.extensionsRequired);
  const nodes = arr(gltf.nodes), anims = arr(gltf.animations), cameras = arr(gltf.cameras);
  const issues: SemanticIssue[] = [];
  const designation = { layer: 'file' as const, pointer: '/extensionsUsed', listed: used.includes('KHR_character'),
    required: required.includes('KHR_character'), legacyObject: 'KHR_character' in ext };
  if (designation.legacyObject) {
    issues.push({ code: 'KHR_CHARACTER_LEGACY_OBJECT', severity: 'error', pointer: '/extensions/KHR_character', specRef: 'KHR_character:39' });
  }
  for (const hint of HINTS_NOT_REQUIRED) {
    if (required.includes(hint)) issues.push({ code: 'PROHIBITED_EXTENSION_REQUIRED', severity: 'error', pointer: '/extensionsRequired', message: hint });
  }

  const expressions: ExpressionFacts[] = [];
  const exprAnims = new Set<number>();
  arr(obj(ext[EXPR]).expressions).forEach((raw, i) => {
    const e = obj(raw), es = obj(e.extensions), a = e.animation;
    if (Number.isInteger(a)) exprAnims.add(a);
    const kinds = KINDS.filter((k) => `${EXPR}_${k}` in es);
    expressions.push({
      index: i, name: e.name ?? null, animation: a ?? null, kinds,
      channels: Object.fromEntries(kinds.map((k) => [k, obj(es[`${EXPR}_${k}`]).channels ?? []])),
      suppressions: arr(obj(es[`${EXPR}_suppression`]).suppressions).map((s) =>
        Object.fromEntries((['target', 'type', 'amount', 'threshold'] as const).filter((k) => k in obj(s)).map((k) => [k, s[k]]))),
      pointer: `/extensions/${EXPR}/expressions/${i}`,
      specCalc: { T: isIndex(a, anims.length) ? duration(gltf, obj(anims[a])) : null,
        inputs: "max(last(s)) over the animation's channel samplers (accessor max)" },
    });
  });

  const referencePoses: FileSummary['referencePoses']['items'] = [];
  anims.forEach((raw, i) => {
    const a = obj(raw), rp = obj(a.extensions).KHR_character_reference_pose;
    if (rp === undefined) return;
    const targets = new Set(arr(a.channels).map((c) => obj(obj(c).target).node).filter((n) => Number.isInteger(n)));
    referencePoses.push({ animation: i, name: a.name ?? null, poseType: obj(rp).poseType ?? null, targetNodes: targets.size,
      pointer: `/animations/${i}/extensions/KHR_character_reference_pose` });
  });
  const poseSet = new Set(referencePoses.map((p) => p.animation));
  const other = anims.map((_, i) => i).filter((i) => !exprAnims.has(i) && !poseSet.has(i));

  const mappings = Object.entries(obj(obj(ext.KHR_character_expression_mapping).expressionSetMappings)).map(([set, inputs]) => ({
    set, pointer: `/extensions/KHR_character_expression_mapping/expressionSetMappings/${set}`,
    inputs: Object.entries(obj(inputs)).map(([name, sources]) => ({
      name, sources: arr(sources).map((s) => ({ expression: obj(s).source ?? null, weight: obj(s).weight ?? null })) })),
  }));
  const skeletons = Object.entries(obj(obj(ext.KHR_character_skeleton_mapping).skeletalRigMappings)).map(([set, roles]) => ({
    set, pointer: `/extensions/KHR_character_skeleton_mapping/skeletalRigMappings/${set}`,
    roles: Object.entries(obj(roles)).map(([role, assoc]) => {
      const n = assoc != null && typeof assoc === 'object' && !Array.isArray(assoc) ? (assoc as Json).node ?? null : null;
      return { role, node: n, nodeName: isIndex(n, nodes.length) ? obj(nodes[n]).name ?? null : null };
    }),
  }));

  const cams: CameraHintFacts[] = [], looks: Json[] = [], nvh: FileSummary['nodeVisibilityHints']['items'] = [];
  nodes.forEach((raw, i) => {
    const n = obj(raw), ne = obj(n.extensions);
    if ('KHR_node_camera_hint' in ne) {
      const h = obj(ne.KHR_node_camera_hint);
      cams.push({ node: i, nodeName: n.name ?? null, role: h.role ?? null, camera: h.camera ?? null, targetNode: h.targetNode ?? null,
        label: h.label ?? null, displayName: cameraHintDisplayName(h.label, n.name, h.role), nodeCamera: n.camera ?? null,
        projection: isIndex(h.camera, cameras.length) ? obj(cameras[h.camera]).type ?? null : null,
        pointer: `/nodes/${i}/extensions/KHR_node_camera_hint` });
    }
    if ('KHR_node_lookat_target' in ne) {
      looks.push({ node: i, nodeName: n.name ?? null, pointer: `/nodes/${i}/extensions/KHR_node_lookat_target`, ...obj(ne.KHR_node_lookat_target) });
    }
    if ('KHR_node_visibility_hint' in ne) {
      const h = obj(ne.KHR_node_visibility_hint), roles: string[] = h.roles ?? [];
      nvh.push({ node: i, nodeName: n.name ?? null, roles, label: h.label ?? null,
        displayName: nodeHintDisplayName(h.label, n.name, roles), pointer: `/nodes/${i}/extensions/KHR_node_visibility_hint` });
    }
  });
  const pvh: FileSummary['primitiveVisibilityHints']['items'] = [];
  arr(gltf.meshes).forEach((mesh, m) => arr(obj(mesh).primitives).forEach((prim, p) => {
    const h = obj(prim).extensions?.KHR_mesh_primitive_visibility_hint;
    if (h == null) return;
    const roles: string[] = h.roles ?? [];
    pvh.push({ mesh: m, primitive: p, roles, label: h.label ?? null, displayName: primitiveHintDisplayName(h.label, roles),
      pointer: `/meshes/${m}/primitives/${p}/extensions/KHR_mesh_primitive_visibility_hint` });
  }));

  const notes: FileSummary['notes'] = [];
  if (cams.some((c) => c.role === 'default_view')) notes.push({ text: 'default_view is a SHOULD for automatic choice only', specRef: 'KHR_node_camera_hint:103' });
  if (expressions.length) notes.push({ text: 'How expression results combine with other writers is left to the host', specRef: 'KHR_character_expression:264' });

  return {
    schema: SEMANTICS_SCHEMA, specRevision: SPEC_REVISION, tool: options.tool ?? 'three.js',
    file: { name: options.name ?? null, sha256: options.sha256 ?? null },
    designation,
    extensions: { layer: 'file', used, required },
    animations: { layer: 'file', total: anims.length, expression: [...exprAnims].sort((a, b) => a - b),
      referencePose: [...poseSet].sort((a, b) => a - b), other, otherNames: other.map((i) => obj(anims[i]).name ?? null) },
    expressions: { layer: 'file', count: expressions.length, items: expressions },
    expressionMappings: { layer: 'file', items: mappings },
    skeletonMappings: { layer: 'file', items: skeletons },
    referencePoses: { layer: 'file', items: referencePoses },
    cameraHints: { layer: 'file', items: cams },
    lookAtMarkers: { layer: 'file', items: looks },
    nodeVisibilityHints: { layer: 'file', items: nvh },
    primitiveVisibilityHints: { layer: 'file', items: pvh },
    derived: [], policy: [], notes, issues,
  };
}

export interface SampleFeatures {
  expressions: number; mappings: string[]; skeletons: string[]; referencePoses: number;
  cameraHints: number; lookAt: number; nodeVisibility: number; primitiveVisibility: number;
}

/** Counts for the picker's feature chips; precomputed in the catalogue so nothing is downloaded to show them. */
export function sampleFeatures(summary: Pick<FileSummary, 'expressions' | 'expressionMappings' | 'skeletonMappings' | 'referencePoses'
  | 'cameraHints' | 'lookAtMarkers' | 'nodeVisibilityHints' | 'primitiveVisibilityHints'>): SampleFeatures {
  return {
    expressions: summary.expressions.count,
    mappings: summary.expressionMappings.items.map((m) => m.set),
    skeletons: summary.skeletonMappings.items.map((s) => s.set),
    referencePoses: summary.referencePoses.items.length,
    cameraHints: summary.cameraHints.items.length,
    lookAt: summary.lookAtMarkers.items.length,
    nodeVisibility: summary.nodeVisibilityHints.items.length,
    primitiveVisibility: summary.primitiveVisibilityHints.items.length,
  };
}

export interface PartitionRow { index: number; name: string | null; detail?: string }
export interface AnimationPartition { total: number; expression: PartitionRow[]; referencePose: PartitionRow[]; other: PartitionRow[] }

/** Splits the file's animations into expression / reference-pose / other, as the File tab shows them. */
export function animationPartition(summary: Pick<FileSummary, 'animations' | 'expressions' | 'referencePoses'>): AnimationPartition {
  const byAnimation = new Map<number, ExpressionFacts[]>();
  for (const e of summary.expressions.items) if (e.animation != null) byAnimation.set(e.animation, [...(byAnimation.get(e.animation) ?? []), e]);
  return {
    total: summary.animations.total,
    expression: summary.animations.expression.map((index) => {
      const entries = byAnimation.get(index) ?? [];
      return { index, name: entries[0]?.name ?? null, detail: entries.map((e) => `expression ${e.index}`).join(', ') };
    }),
    referencePose: summary.referencePoses.items.map((p) => ({ index: p.animation, name: p.name, detail: p.poseType ?? undefined })),
    other: summary.animations.other.map((index, i) => ({ index, name: summary.animations.otherNames[i] ?? null })),
  };
}
