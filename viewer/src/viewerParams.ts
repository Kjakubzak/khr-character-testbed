export interface ViewerParams {
  sample: string | null;
  /** `?samples=all` also lists hidden catalogue rows (the goblin, local only). */
  samplesAll: boolean;
  debug: { enabled: boolean; topics: string[] };
}

export function parseViewerParams(search: string): ViewerParams {
  const params = new URLSearchParams(search);
  return {
    sample: params.get('sample') || null,
    samplesAll: params.get('samples') === 'all',
    debug: { enabled: false, topics: [] },
  };
}
