import type { SampleEntry } from './catalog.ts';

interface ConformanceSource { repository: string; commit: string; path: string; files: Record<string, string> }

/**
 * Catalogue rows for the shared conformance fixtures, from `import.meta.glob` keys and their SOURCE.json.
 * The invalid/ fixtures are left out: the strict loader refuses several of them by design.
 */
export function conformanceEntries(glob: Record<string, string>, source: ConformanceSource): SampleEntry[] {
  return Object.entries(glob).flatMap(([key, url]) => {
    const match = /conformance\/([^/]+)\/([^/]+\.gltf)$/.exec(key);
    if (match == null || match[1] === 'invalid') return [];
    const [, folder, file] = match;
    const sha256 = source.files[`${folder}/${file}`];
    if (sha256 == null) return [];
    return [{
      id: `conformance/${folder}`, title: folder, group: 'Conformance (CC0)', file, url, bytes: null, sha256,
      spdx: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: 'Conformance fixture (CC0)',
      modified: false, motionCredits: [], source: { repo: source.repository, commit: source.commit, path: `${source.path}${folder}/${file}` },
      features: null, availability: 'fixture' as const, note: 'Shared KHR_character conformance fixture; its expected.json lists the checked cases.',
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}
