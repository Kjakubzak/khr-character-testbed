import tokens from '../khr-character/debug/tokens.json' with { type: 'json' };
import type { SampleFeatures } from '../khr-character/debug/semantics/fileSummary.ts';

export type SampleAvailability = 'bundled' | 'committed' | 'fetched' | 'local-only' | 'fixture';
export interface MotionCredit { clips: string[]; credit: string }
export interface SampleEntry {
  id: string;
  title: string;
  group: string;
  file: string;
  /** Relative to the page base; null for the bundled hero, whose URL comes from the bundler. */
  url: string | null;
  /** Pinned public URL used when the same-origin copy is absent. */
  remoteUrl?: string;
  /** null for conformance fixtures, whose SOURCE.json pins a hash only. */
  bytes: number | null;
  sha256: string;
  spdx: string;
  licenseUrl: string;
  credit: string;
  modified: boolean;
  motionCredits: MotionCredit[];
  source: { repo: string; commit: string; path: string };
  /** null when not precomputed; the viewer derives chips from the loaded file. */
  features: SampleFeatures | null;
  availability: SampleAvailability;
  /** Listed only with ?samples=all. */
  hidden?: boolean;
  note?: string;
}

const AVAILABILITY: SampleAvailability[] = ['bundled', 'committed', 'fetched', 'local-only', 'fixture'];
const GROUP_ORDER = ['Characters', 'CC0 characters', 'Synthetic (CC0)', 'Visibility (CC0)', 'Conformance (CC0)'];

export function validateCatalog(entries: readonly SampleEntry[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const id = entry.id || '(no id)';
    if (seen.has(id)) { errors.push(`${id}: duplicate id`); continue; }
    seen.add(id);
    for (const key of ['title', 'group', 'file', 'spdx', 'licenseUrl', 'credit'] as const) {
      if (typeof entry[key] !== 'string' || entry[key].length === 0) errors.push(`${id}: ${key} is required`);
    }
    if (!GROUP_ORDER.includes(entry.group)) errors.push(`${id}: unknown group ${entry.group}`);
    if (!AVAILABILITY.includes(entry.availability)) errors.push(`${id}: unknown availability ${entry.availability}`);
    if (entry.bytes === null ? entry.availability !== 'fixture' : !Number.isInteger(entry.bytes) || entry.bytes <= 0) errors.push(`${id}: bytes must be a positive integer`);
    if (!/^[0-9a-f]{64}$/.test(entry.sha256)) errors.push(`${id}: sha256 must be 64 lowercase hex digits`);
    if (entry.availability === 'bundled' ? entry.url !== null : typeof entry.url !== 'string') errors.push(`${id}: url does not fit availability`);
    if (entry.remoteUrl != null && entry.availability !== 'fetched') errors.push(`${id}: only fetched samples have a remote URL`);
    if (entry.availability === 'fetched' && !entry.remoteUrl?.startsWith('https://')) errors.push(`${id}: fetched samples need an https remote URL`);
    if (!entry.source?.repo || !entry.source?.commit || !entry.source?.path) errors.push(`${id}: source repo, commit and path are required`);
    for (const credit of entry.motionCredits ?? []) {
      if (!credit.clips?.length || !credit.credit) errors.push(`${id}: motion credits need clips and a credit`);
    }
  }
  return errors;
}

export const listSamples = (entries: readonly SampleEntry[], options: { all: boolean }): SampleEntry[] =>
  entries.filter((entry) => options.all || !entry.hidden);

export function groupSamples(entries: readonly SampleEntry[]): Array<{ group: string; entries: SampleEntry[] }> {
  return GROUP_ORDER.map((group) => ({ group, entries: entries.filter((entry) => entry.group === group) }))
    .filter((group) => group.entries.length > 0);
}

export const findSampleByHash = (entries: readonly SampleEntry[], sha256: string): SampleEntry | undefined =>
  entries.find((entry) => entry.sha256 === sha256.toLowerCase());

/** The token motion-credit line for a clip name, by its dataset prefix. */
export function motionCreditForClip(clipName: string, credits: Record<string, string> = tokens.motionCredits): string | null {
  for (const [prefix, credit] of Object.entries(credits)) if (clipName.startsWith(prefix)) return credit;
  return null;
}

/**
 * What the footer shows: the file's credit, plus a motion line only while a clip the catalogue credits plays.
 * A clip-name prefix alone is no provenance, so an unknown file only gets a hint.
 */
export function creditLines(entry: SampleEntry | null, activeClips: readonly string[]): { primary: string | null; motion: string[]; hint?: string } {
  const motion = new Set<string>();
  for (const clip of activeClips) {
    const credit = entry?.motionCredits.find((m) => m.clips.includes(clip))?.credit;
    if (credit != null) motion.add(credit);
  }
  const result: { primary: string | null; motion: string[]; hint?: string } = { primary: entry?.credit ?? null, motion: [...motion] };
  if (entry == null && activeClips.some((clip) => motionCreditForClip(clip) != null)) result.hint = 'provenance unknown; clip names suggest CMU/100STYLE motion';
  return result;
}

/** Every credit the shipped bytes need, playing or not. */
export const fileCredits = (entry: SampleEntry): string[] =>
  [...new Set([entry.credit, ...entry.motionCredits.map((m) => m.credit)])];

export function formatBytes(bytes: number | null): string {
  if (bytes == null) return '';
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

export function featureChips(features: SampleFeatures): string[] {
  const chips: string[] = [];
  if (features.expressions) chips.push(`expression ${features.expressions}`);
  for (const set of features.mappings) chips.push(`mapping ${set}`);
  for (const set of features.skeletons) chips.push(`skeleton ${set}`);
  if (features.referencePoses) chips.push(`ref pose ×${features.referencePoses}`);
  if (features.cameraHints) chips.push(`camera ×${features.cameraHints}`);
  if (features.lookAt) chips.push(`look-at ×${features.lookAt}`);
  if (features.nodeVisibility) chips.push(`node visibility ×${features.nodeVisibility}`);
  if (features.primitiveVisibility) chips.push(`primitive visibility ×${features.primitiveVisibility}`);
  return chips;
}

const SHORT: Record<string, string> = { 'CC-BY-SA-4.0': 'CC BY-SA', 'CC0-1.0': 'CC0', 'CC-BY-4.0': 'CC BY', 'LicenseRef-VRM-1.0': 'VRM' };
export const shortLicence = (spdx: string): string => spdx.split(' AND ').map((id) => SHORT[id] ?? id.replace(/^LicenseRef-/, '')).join(' + ');

/** The one-line warning for a sample that would come from the testbed's Git LFS rather than this server. */
export const remoteNote = (entry: SampleEntry): string | null =>
  entry.remoteUrl != null ? `downloads ${formatBytes(entry.bytes)} from the testbed's Git LFS` : null;
