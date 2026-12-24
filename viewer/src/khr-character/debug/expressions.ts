import type { ExpressionCompositionKind } from '../expressions/KHRCharacterExpression.ts';
import type { DebugClass } from './tokens.ts';

export interface SuppressionSpec { target?: number; type?: string; amount?: number; threshold?: number }
export interface SuppressionSource { index: number; name?: string | null; suppressions: SuppressionSpec[] }
export interface SuppressionTerm { source: number; type: string; amount: number; threshold?: number; u: number; contribution: number; note?: string }
export interface SuppressedTarget { target: number; u: number; terms: SuppressionTerm[]; sum: number; clamped: number; v: number }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * KHR_character_expression_suppression for display: v[t] = u[t]·(1 − clamp(Σ)). Each term reads the source's u
 * (SU:67): blend adds amount·u; block adds amount when u > threshold, strictly; any other type adds 0 (SU:116).
 */
export function suppressionTerms(sources: readonly SuppressionSource[], u: readonly number[]): SuppressedTarget[] {
  const byTarget = new Map<number, SuppressionTerm[]>();
  for (const source of sources) {
    for (const s of source.suppressions) {
      if (!Number.isInteger(s.target)) continue;
      const type = s.type ?? 'blend', amount = s.amount ?? 1, us = u[source.index] ?? 0;
      const contribution = type === 'blend' ? amount * us : type === 'block' ? (us > (s.threshold ?? 0) ? amount : 0) : 0;
      const note = type !== 'blend' && type !== 'block' ? 'custom type: contributes 0' : type === 'blend' && s.threshold != null ? 'threshold ignored on blend' : undefined;
      const term: SuppressionTerm = { source: source.index, type, amount, u: us, contribution, ...(type === 'block' ? { threshold: s.threshold ?? 0 } : {}), ...(note ? { note } : {}) };
      byTarget.set(s.target!, [...(byTarget.get(s.target!) ?? []), term]);
    }
  }
  return [...byTarget.entries()].sort(([a], [b]) => a - b).map(([target, terms]) => {
    const sum = terms.reduce((total, term) => total + term.contribution, 0);
    const ut = u[target] ?? 0, clamped = clamp01(sum);
    return { target, u: ut, terms, sum, clamped, v: ut * (1 - clamped) };
  });
}

export interface SuppressionEdge { source: number; target: number; type: string; label: string }
export interface SuppressionGraph { sources: Array<{ index: number; name: string | null }>; targets: Array<{ index: number; name: string | null }>; edges: SuppressionEdge[] }

export function suppressionGraph(sources: readonly SuppressionSource[]): SuppressionGraph {
  const names = new Map(sources.map((s) => [s.index, s.name ?? null]));
  const edges: SuppressionEdge[] = [];
  for (const source of sources) for (const s of source.suppressions) {
    if (!Number.isInteger(s.target)) continue;
    const type = s.type ?? 'blend', amount = s.amount ?? 1;
    const label = type === 'block' ? `block >${s.threshold ?? 0} ×${amount}` : type === 'blend' ? `blend ×${amount}` : `${type} (contributes 0)`;
    edges.push({ source: source.index, target: s.target!, type, label });
  }
  const unique = (list: number[]) => [...new Set(list)].sort((a, b) => a - b).map((index) => ({ index, name: names.get(index) ?? null }));
  return { sources: unique(edges.map((e) => e.source)), targets: unique(edges.map((e) => e.target)), edges };
}

export interface MappingSet { set: string; inputs: Array<{ name: string; sources: Array<{ expression: number | null; weight: number | null }> }> }
export interface FanOutRow { key: string; input: number; sources: Array<{ expression: number; name: string | null; weight: number; contribution: number }> }
export interface FanOut { rows: FanOutRow[]; native: Record<number, { sum: number; value: number }>; vector: number[] }

/** mappedNative[i] = clamp(Σ clamp(c[q])·w) over every authored occurrence (MP:75-91). */
export function mappingFanOut(set: MappingSet, expressions: ReadonlyArray<{ index: number; name: string | null }>, inputs: Readonly<Record<string, number>>): FanOut {
  const names = new Map(expressions.map((e) => [e.index, e.name]));
  const count = expressions.length ? Math.max(...expressions.map((e) => e.index)) + 1 : 0;
  const sums = Array<number>(count).fill(0);
  const rows = set.inputs.map((input) => {
    const c = clamp01(inputs[input.name] ?? 0);
    const sources = input.sources.filter((s) => Number.isInteger(s.expression)).map((s) => {
      const weight = s.weight ?? 0, contribution = c * weight;
      sums[s.expression!] += contribution;
      return { expression: s.expression!, name: names.get(s.expression!) ?? null, weight, contribution };
    });
    return { key: input.name, input: c, sources };
  });
  const native: FanOut['native'] = {};
  for (const row of rows) for (const s of row.sources) native[s.expression] = { sum: sums[s.expression], value: clamp01(sums[s.expression]) };
  return { rows, native, vector: sums.map(clamp01) };
}

/** Additive composition is the spec's formula; the others follow a SHOULD or are the host's choice. */
export function compositionClass(kind: ExpressionCompositionKind): { cls: DebugClass; note: string } {
  switch (kind) {
    case 'additive': return { cls: 'specCalc', note: 'b + Σ(s − n), the additive formula (EX:219-239)' };
    case 'scale': return { cls: 'policy', note: 'b + Σ(s − n); follows the SHOULD in JT:98 / TT:111' };
    case 'quaternion': return { cls: 'policy', note: 'pre-multiplied changes; approximately additive, follows the SHOULD in JT:96' };
    default: return { cls: 'policy', note: 'Boolean / integer: highest active entry index wins' };
  }
}

export function movedComponents(response: { components: readonly number[]; sample: readonly number[]; neutral: readonly number[] }, limit = 10):
  { shown: Array<{ component: number; delta: number }>; more: number } {
  const moved = response.components.map((component, i) => ({ component, delta: response.sample[i] - response.neutral[i] }))
    .filter((m) => m.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { shown: moved.slice(0, limit), more: Math.max(0, moved.length - limit) };
}

export type BindingTarget =
  | { kind: 'mesh'; node: number }
  | { kind: 'joint'; node: number; property: string }
  | { kind: 'texture'; material: number; slot: string; property: string };

/** What a channel's canonical target moves: a node's morph weights, a node's TRS, or a texture slot's transform. */
export function classifyBindingTarget(pointer: string): BindingTarget | null {
  const node = /^\/nodes\/(\d+)\/(translation|rotation|scale|weights)/.exec(pointer);
  if (node != null) return node[2] === 'weights' ? { kind: 'mesh', node: Number(node[1]) } : { kind: 'joint', node: Number(node[1]), property: node[2] };
  const texture = /^\/materials\/(\d+)\/(.+)\/extensions\/KHR_texture_transform\/(offset|scale|rotation)$/.exec(pointer);
  return texture != null ? { kind: 'texture', material: Number(texture[1]), slot: texture[2], property: texture[3] } : null;
}
