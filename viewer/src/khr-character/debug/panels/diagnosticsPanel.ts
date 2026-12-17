import { badge, h, item, muted, section } from '../ui/dom.ts';
import type { DebugContext, DebugPanel } from './context.ts';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** T-D2: what happened while loading, tagged by who decided; red only for a cited spec MUST. */
export const diagnosticsPanel = (): DebugPanel => ({
  id: 'diagnostics',
  label: 'Diag',
  count: (ctx) => {
    const value = ctx.diagnostics.length + ctx.checks.length + (ctx.loadError != null ? 1 : 0);
    return value ? { value, alert: ctx.checks.length > 0 } : null;
  },
  build(ctx: DebugContext) {
    const t = ctx.tool;
    return h('div', {},
      ctx.loadError != null ? h('div', { class: 'khrdbg-card khrdbg-card-warning', 'data-khrdbg-class': 'warning' },
        badge('warning', t), h('p', {}, `three.js loader refused this file: ${errorText(ctx.loadError)}`)) : null,
      section('Spec checks', 'What this is: broken spec MUSTs in the file data, each from a tested table that cites the spec line.',
        ...(ctx.checks.length ? [h('div', { class: 'khrdbg-list' }, ...ctx.checks.map((c) => item('violation', t, c.message, c.consequence ? `Consequence: ${c.consequence}.` : undefined, [`${c.code}`, `spec ${c.specRef}`, c.pointer])))] : [muted('none found by these checks (this is not a validator report)')])),
      section('Load messages', 'Messages the loader and this app printed while loading, re-tagged when the cause is an app choice. Each known message names the file that prints it; hover for the text to search for. Line numbers are left out: they would need a bundler-specific build step this module cannot assume, and hand-written ones go stale.',
        ctx.diagnostics.length ? h('div', { class: 'khrdbg-list' }, ...ctx.diagnostics.map((d) => item(d.cls, t, d.summary + (d.note ? ` (${d.note})` : ''),
          h('span', {}, h('span', { class: 'khrdbg-muted', title: d.text }, d.text.length > 140 ? `${d.text.slice(0, 140)}…` : d.text),
            d.source ? h('code', { class: 'khrdbg-mono khrdbg-source', title: `${d.source.file}: search for "${d.source.keyword}"` }, `printed by ${d.source.file.split('/').pop()}`) : null),
          d.specRef ? [`spec ${d.specRef}`] : []))) : muted('no messages')),
      section('Runtime facts', 'Limits of this runtime next to what the file needs.',
        h('div', { class: 'khrdbg-list' }, ...ctx.facts.map((fact) => item('derived', t, h('strong', {}, fact.value), fact.label)))),
    );
  },
});
