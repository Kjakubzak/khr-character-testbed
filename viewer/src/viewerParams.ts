export interface ViewerParams {
  sample: string | null;
  /** `?samples=all` also lists hidden catalogue rows (the goblin, local only). */
  samplesAll: boolean;
  debug: { enabled: boolean; topics: string[] };
}

const TOPIC_ALIASES: Record<string, string> = { expr: 'expressions', cam: 'cameras', diag: 'diagnostics', skel: 'skeleton' };

export function parseViewerParams(search: string): ViewerParams {
  const params = new URLSearchParams(search);
  return {
    sample: params.get('sample') || null,
    samplesAll: params.get('samples') === 'all',
    debug: parseDebug(params.get('debug')),
  };
}

function parseDebug(value: string | null): ViewerParams['debug'] {
  if (value == null || ['0', 'false', 'off'].includes(value)) return { enabled: false, topics: [] };
  if (['', '1', 'true', 'on'].includes(value)) return { enabled: true, topics: [] };
  return { enabled: true, topics: value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).map((t) => TOPIC_ALIASES[t] ?? t) };
}
