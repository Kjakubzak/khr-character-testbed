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
