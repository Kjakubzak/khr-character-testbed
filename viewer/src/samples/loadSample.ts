import type { SampleEntry } from './catalog.ts';

export interface SampleSource { url: string; origin: 'same-origin' | 'remote' | 'bundled' }
export interface Verification { status: 'verified' | 'size-checked' | 'mismatch'; detail: string; sha256?: string }
export interface LoadedSampleBytes { bytes: Uint8Array; sourceUrl: string; origin: SampleSource['origin']; verification: Verification }
export interface LoadSampleOptions {
  fetchImpl?: typeof fetch;
  /** Whether crypto.subtle may be used; it is absent outside a secure context (LAN http). */
  secure?: boolean;
  onProgress?: (loaded: number, total: number) => void;
  bundledUrl?: string;
  /** Aborts the download when a newer load supersedes this one. */
  signal?: AbortSignal;
}

export const isAbortError = (error: unknown): boolean => (error as { name?: string } | null)?.name === 'AbortError';

/** One load at a time: starting a load aborts the previous one, whose later steps then see isCurrent() false. */
export function createLoadSequencer(): { begin(): { signal: AbortSignal; isCurrent(): boolean } } {
  let current: AbortController | null = null;
  return {
    begin() {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      return { signal: controller.signal, isCurrent: () => current === controller };
    },
  };
}

/**
 * Runs tasks one at a time, in order. A task whose load went stale while it waited is skipped ('stale').
 * Console capture relies on this: only one parse prints at a time, so its warnings are its own.
 */
export function createExclusiveQueue(): { run<T>(task: () => Promise<T>, isCurrent: () => boolean): Promise<T | 'stale'> } {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(task: () => Promise<T>, isCurrent: () => boolean): Promise<T | 'stale'> {
      const result = tail.then((): Promise<T | 'stale'> | 'stale' => (isCurrent() ? task() : 'stale'));
      tail = result.catch(() => undefined);
      return result;
    },
  };
}

export function sampleSources(entry: SampleEntry, options: { bundledUrl?: string } = {}): SampleSource[] {
  if (entry.availability === 'bundled') return options.bundledUrl != null ? [{ url: options.bundledUrl, origin: 'bundled' }] : [];
  const sources: SampleSource[] = [{ url: entry.url!, origin: 'same-origin' }];
  if (entry.remoteUrl != null) sources.push({ url: entry.remoteUrl, origin: 'remote' });
  return sources;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const canHash = (): boolean => globalThis.isSecureContext !== false && globalThis.crypto?.subtle != null;

export async function verifySampleBytes(bytes: Uint8Array, expected: { bytes: number | null; sha256: string }, env: { secure: boolean }): Promise<Verification> {
  if (expected.bytes != null && bytes.length !== expected.bytes) return { status: 'mismatch', detail: `size ${bytes.length} B, expected ${expected.bytes} B` };
  if (!env.secure) return { status: 'size-checked', detail: expected.bytes != null ? 'size checked, hash unverified' : 'hash unverified' };
  const sha256 = await sha256Hex(bytes);
  return sha256 === expected.sha256
    ? { status: 'verified', detail: 'SHA-256 matches the catalogue', sha256 }
    : { status: 'mismatch', detail: `SHA-256 mismatch (${sha256.slice(0, 8)}…, expected ${expected.sha256.slice(0, 8)}…)`, sha256 };
}

/** The dev server answers a missing public file with index.html, so only a size match counts as present. */
export async function isSamplePresent(url: string, bytes: number, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetchImpl(url, { method: 'HEAD', signal });
    const type = response.headers.get('content-type') ?? '';
    return response.ok && !type.startsWith('text/html') && Number(response.headers.get('content-length')) === bytes;
  } catch {
    return false;
  }
}

export async function fetchWithProgress(url: string, total: number, fetchImpl: typeof fetch, onProgress?: LoadSampleOptions['onProgress'], signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetchImpl(url, signal ? { signal } : undefined);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.split('/').pop()}`);
  const length = Number(response.headers.get('content-length')) || total;
  if (response.body == null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    onProgress?.(bytes.length, length);
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    onProgress?.(loaded, length);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

/** Same-origin copy first (bundled or fetched), else the pinned URL; refuses bytes that fail verification. */
export async function loadSampleBytes(entry: SampleEntry, options: LoadSampleOptions = {}): Promise<LoadedSampleBytes> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sources = sampleSources(entry, options);
  let chosen = sources.find((source) => source.origin !== 'same-origin');
  if (sources[0]?.origin === 'same-origin') {
    const trusted = entry.availability === 'committed' || entry.availability === 'fixture';
    if (trusted || await isSamplePresent(sources[0].url, entry.bytes ?? 0, fetchImpl, options.signal)) chosen = sources[0];
  }
  options.signal?.throwIfAborted();
  if (chosen == null) throw new Error(`${entry.title} is not fetched: run npm run fetch-samples${entry.remoteUrl ? '' : ' with KHR_TESTBED_DIR set'}`);
  const bytes = await fetchWithProgress(chosen.url, entry.bytes ?? 0, fetchImpl, options.onProgress, options.signal);
  const verification = await verifySampleBytes(bytes, entry, { secure: options.secure ?? canHash() });
  if (verification.status === 'mismatch') throw new Error(`${entry.title}: ${verification.detail}`);
  return { bytes, sourceUrl: chosen.url, origin: chosen.origin, verification };
}
