import type { DebugClass } from './tokens.ts';

/** For each mapped node, the nearest mapped ancestor in the glTF hierarchy: [child, ancestor] pairs. */
export function nearestMappedAncestors(gltf: Record<string, any>, mapped: ReadonlySet<number>): Array<[number, number]> {
  const parent = new Map<number, number>();
  (gltf.nodes ?? []).forEach((node: any, index: number) => { for (const child of node?.children ?? []) parent.set(child, index); });
  const pairs: Array<[number, number]> = [];
  for (const node of [...mapped].sort((a, b) => a - b)) {
    for (let p = parent.get(node); p != null; p = parent.get(p)) if (mapped.has(p)) { pairs.push([node, p]); break; }
  }
  return pairs;
}

/** Skin joints with no role in the set: informative, not an error (SK:68). */
export function unmappedSkinJoints(gltf: Record<string, any>, mapped: ReadonlySet<number>): number[] {
  const joints = new Set<number>((gltf.skins ?? []).flatMap((skin: any) => skin?.joints ?? []));
  return [...joints].filter((j) => !mapped.has(j)).sort((a, b) => a - b);
}

/** What a host's retarget adapter reads: which set, which roles it skips by choice, which it cannot do without. */
export interface RetargetPolicy { setId: string; skipped: readonly string[]; required: readonly string[]; label: string }
export interface RetargetRow { role: string; node: number | null; status: 'used' | 'skipped'; cls: DebugClass; note: string }

export function retargetRows(setId: string, roles: ReadonlyArray<{ role: string; node: number | null }>, policy: RetargetPolicy):
  { readBySet: boolean; roles: RetargetRow[]; missingRequired: string[]; refused: boolean } {
  const readBySet = setId === policy.setId;
  const present = new Set(roles.map((r) => r.role));
  const missingRequired = readBySet ? policy.required.filter((r) => !present.has(r)) : [];
  return {
    readBySet,
    roles: roles.map((r) => policy.skipped.includes(r.role)
      ? { role: r.role, node: r.node, status: 'skipped', cls: 'policy', note: `${policy.label} skips it; the spec permits this association (SK:68)` }
      : { role: r.role, node: r.node, status: 'used', cls: 'derived', note: readBySet ? `${policy.label} reads it` : `${policy.label} does not read this set` }),
    missingRequired,
    refused: missingRequired.length > 0,
  };
}

/** What the host's retarget is playing right now: the clip's humanoid bones and the three.js track it made for each. */
export interface RetargetActivity { clip: string; sourceBones: readonly string[]; tracks: ReadonlyArray<{ bone: string; track: string }> }
export interface RetargetChainRow { bone: string; role: string | null; node: number | null; status: 'driven' | 'skipped' | 'no role' | 'no track'; tracks: string[] }
export interface RetargetRing { node: number; role: string; kind: 'driven' | 'skipped' }

/** Clip bone → role in the set the host reads → node → track; empty for any other set. */
export function retargetChain(setId: string, roles: ReadonlyArray<{ role: string; node: number | null }>, activity: RetargetActivity, policy: RetargetPolicy):
  { rows: RetargetChainRow[]; rings: RetargetRing[] } {
  if (setId !== policy.setId) return { rows: [], rings: [] };
  const rows = activity.sourceBones.map((bone): RetargetChainRow => {
    const role = roles.find((r) => r.role === bone);
    const tracks = activity.tracks.filter((t) => t.bone === bone).map((t) => t.track);
    const status = policy.skipped.includes(bone) ? 'skipped' : role == null ? 'no role' : tracks.length > 0 ? 'driven' : 'no track';
    return { bone, role: role?.role ?? null, node: role?.node ?? null, status, tracks };
  });
  const driven = new Set(rows.filter((r) => r.status === 'driven').map((r) => r.role));
  const rings = roles.flatMap((r): RetargetRing[] => r.node == null ? []
    : driven.has(r.role) ? [{ node: r.node, role: r.role, kind: 'driven' }]
      : policy.skipped.includes(r.role) ? [{ node: r.node, role: r.role, kind: 'skipped' }] : []);
  return { rows, rings };
}
