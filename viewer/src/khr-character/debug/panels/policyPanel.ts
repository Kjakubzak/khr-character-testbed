import { libraryPolicyRows } from '../policy.ts';
import { h, item, section } from '../ui/dom.ts';
import type { DebugContext, DebugPanel } from './context.ts';

/** T-D0: every choice made where the spec leaves it to the host, each with where it lives in code. */
export const policyPanel = (): DebugPanel => ({
  id: 'policy',
  label: 'Policy',
  build(ctx: DebugContext) {
    const rows = [...ctx.hostPolicies, ...libraryPolicyRows()];
    const notes = ctx.summary?.notes ?? [];
    return h('div', {},
      section('Choices of this app', 'What this is: every choice this viewer and its loader made where the spec leaves the decision to the host. It is not a spec rule.',
        h('div', { class: 'khrdbg-list' }, ...rows.map((row) => item('policy', ctx.tool, h('strong', {}, row.setting), row.value,
          [row.ref.file, row.specRef ? `spec ${row.specRef}` : ''])))),
      notes.length ? section('Left to the host by the spec', 'Reminders the spec itself gives for this file; nothing here is checked.',
        h('div', { class: 'khrdbg-list' }, ...notes.map((note) => item('host', ctx.tool, note.text, undefined, [note.specRef])))) : null);
  },
});
