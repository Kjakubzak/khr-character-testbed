import type { DebugClass } from './tokens.ts';

export interface LoadMessage { level: 'warn' | 'error'; text: string }
/** Where a message is printed: a path relative to the host's source root and text that appears there. */
export interface MessageSource { file: string; keyword: string }
export interface MessageRule { pattern: RegExp; cls: DebugClass; summary: string; specRef?: string; note?: string; source?: MessageSource }
export interface DiagnosticRow extends LoadMessage { cls: DebugClass; summary: string; specRef?: string; note?: string; source?: MessageSource }

/** Known loader-plugin messages. Anything else stays a plain tool warning with its own words. */
export const LOADER_MESSAGE_RULES: MessageRule[] = [
  { pattern: /found a single "role"; expected "roles"/, cls: 'warning', summary: 'legacy single "role": hint ignored', specRef: 'NVH:40', source: { file: 'khr-character/visibility-hint/parseVisibilityHintRoles.ts', keyword: 'found a single "role"; expected "roles"' } },
  { pattern: /"roles" must be a nonempty array/, cls: 'warning', summary: 'hint ignored: roles missing or empty', specRef: 'NVH:40', source: { file: 'khr-character/visibility-hint/parseVisibilityHintRoles.ts', keyword: '"roles" must be a nonempty array' } },
  { pattern: /must not be listed in extensionsRequired/, cls: 'warning', summary: 'listed in extensionsRequired; loading continues', note: 'see the File tab for the spec check', source: { file: 'khr-character/visibility-hint/parseVisibilityHintRoles.ts', keyword: 'must not be listed in extensionsRequired' } },
  { pattern: /references itself as targetNode/, cls: 'warning', summary: 'self-referencing targetNode ignored: no subject point', note: 'see the File tab for the spec check', source: { file: 'khr-character/camera-hint/KHRNodeCameraHintLoaderPlugin.ts', keyword: 'references itself as targetNode' } },
  { pattern: /unsupported target extension; preserving metadata/, cls: 'warning', summary: 'metadata kept, no response', source: { file: 'khr-character/expressions/KHRCharacterExpressionLoaderPlugin.ts', keyword: 'unsupported target extension; preserving metadata' } },
  { pattern: /does not have a valid role/, cls: 'warning', summary: 'camera hint skipped: no valid role', source: { file: 'khr-character/camera-hint/KHRNodeCameraHintLoaderPlugin.ts', keyword: 'does not have a valid role' } },
  { pattern: /"hint" must be a nonempty string/, cls: 'warning', summary: 'look-at hint treated as omitted', source: { file: 'khr-character/lookat-target/KHRNodeLookatTarget.ts', keyword: '"hint" must be a nonempty string' } },
];

export function classifyLoadMessage(message: LoadMessage, hostRules: readonly MessageRule[] = []): DiagnosticRow {
  const rule = [...hostRules, ...LOADER_MESSAGE_RULES].find((r) => r.pattern.test(message.text));
  return rule == null
    ? { ...message, cls: 'warning', summary: message.text }
    : { ...message, cls: rule.cls, summary: rule.summary, specRef: rule.specRef, note: rule.note, source: rule.source };
}

const format = (args: unknown[]): string => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a) ?? String(a))).join(' ');

// Loads can overlap, so one console patch serves every active capture and is removed with the last one.
const active = new Set<LoadMessage[]>();
let saved: { warn: typeof console.warn; error: typeof console.error } | null = null;

function startCapture(sink: LoadMessage[]): void {
  active.add(sink);
  if (saved != null) return;
  const { warn, error } = console;
  saved = { warn, error };
  console.warn = (...args: unknown[]) => { for (const s of active) s.push({ level: 'warn', text: format(args) }); warn.apply(console, args); };
  console.error = (...args: unknown[]) => { for (const s of active) s.push({ level: 'error', text: format(args) }); error.apply(console, args); };
}

function stopCapture(sink: LoadMessage[]): void {
  active.delete(sink);
  if (active.size > 0 || saved == null) return;
  console.warn = saved.warn; console.error = saved.error;
  saved = null;
}

/**
 * Runs one load with console.warn/error recorded (and still printed); a thrown error is returned, not rethrown.
 * While loads overlap, each records every message printed during its own run.
 */
export async function captureConsole<T>(load: () => Promise<T>): Promise<{ result?: T; messages: LoadMessage[]; error?: unknown }> {
  const messages: LoadMessage[] = [];
  startCapture(messages);
  try {
    return { result: await load(), messages };
  } catch (thrown) {
    return { messages, error: thrown };
  } finally {
    stopCapture(messages);
  }
}
