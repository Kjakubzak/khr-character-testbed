import type * as THREE from 'three';
import type { KHRCharacterExpression } from '../../expressions/KHRCharacterExpression.ts';
import type { KHRCharacterExpressionManager } from '../../expressions/KHRCharacterExpressionManager.ts';
import { compositionClass, mappingFanOut, movedComponents, suppressionGraph, suppressionTerms, type MappingSet } from '../expressions.ts';
import { DEBUG_TOKENS } from '../tokens.ts';
import { badge, h, item, mono, muted, ref, section } from '../ui/dom.ts';
import type { DebugContext, DebugPanel } from './context.ts';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string | number>) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const f2 = (x: number) => x.toFixed(2);

/** T-D3: entry → u (host input) → suppression → v, the mapping fan-out and one expression in detail. */
export function expressionsPanel(): DebugPanel {
  let refresh: (() => void) | null = null;
  let releaseDrivers: (() => void) | null = null;
  return {
    id: 'expressions',
    label: 'Expr',
    count: (ctx) => (ctx.summary?.expressions.count ? { value: ctx.summary.expressions.count, alert: false } : null),
    build(ctx: DebugContext) {
      const manager = ctx.gltf?.userData.khrCharacterExpressionManager as KHRCharacterExpressionManager | undefined;
      const items = ctx.summary?.expressions.items ?? [];
      if (manager == null || items.length === 0) {
        refresh = null;
        return section('Expressions', 'No KHR_character_expression entries were loaded from this file.');
      }
      const t = ctx.tool;
      const expressions: KHRCharacterExpression[] = [...manager.expressions];
      const byIndex = new Map(expressions.map((e) => [e.index, e]));
      let selected = expressions[0]?.index ?? 0;
      const live = () => manager.lastEvaluation ?? manager.evaluate();

      // == pane 1: driver table ==
      const search = h('input', { class: 'khrdbg-input', type: 'search', placeholder: 'Filter by name or index', 'aria-label': 'Filter expressions' });
      const bindingsButton = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(ctx.overlays.isOn('bindings')), title: 'Outline the meshes, joints and textured meshes the selected expression moves (THREE.JS objects)' }, 'Bindings in the viewport');
      bindingsButton.addEventListener('click', () => { const on = !ctx.overlays.isOn('bindings'); ctx.overlays.setExpression(selected); ctx.overlays.set('bindings', on); bindingsButton.setAttribute('aria-pressed', String(on)); });
      const nonZero = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': 'false' }, 'non-zero only');
      const rows = items.map((entry) => {
        const u = h('span', { class: 'khrdbg-bar-u' }), v = h('span', { class: 'khrdbg-bar-v' });
        const value = h('span', { class: 'khrdbg-bar-num' });
        const row = h('tr', { class: 'khrdbg-click', tabindex: '0', 'data-index': String(entry.index) },
          h('td', {}, mono(entry.index)), h('td', { class: 'khrdbg-name' }, entry.name ?? '—'),
          h('td', {}, h('span', { class: 'khrdbg-kinds' }, ...entry.kinds.map((k) => h('span', { class: 'khrdbg-kind', title: `KHR_character_expression_${k}` }, k === 'morphtarget' ? 'M' : k === 'joint' ? 'J' : 'T')))),
          h('td', { class: 'khrdbg-num khrdbg-spec' }, entry.specCalc.T != null ? f2(entry.specCalc.T) : '—'),
          h('td', {}, h('div', { class: 'khrdbg-bar' }, u, v), value));
        const pick = () => { selected = entry.index; ctx.overlays.setExpression(selected); renderDetail(); highlight(); };
        row.addEventListener('click', pick);
        row.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(); } });
        return { row, u, v, value, entry };
      });
      const highlight = () => { for (const r of rows) r.row.classList.toggle('khrdbg-selected', r.entry.index === selected); };
      const applyFilter = () => {
        const q = search.value.trim().toLowerCase(), ev = live();
        for (const r of rows) {
          const text = `${r.entry.index} ${r.entry.name ?? ''}`.toLowerCase();
          const active = (ev.inputDrivers[r.entry.index] ?? 0) > 0 || (ev.effectiveDrivers[r.entry.index] ?? 0) > 0;
          r.row.hidden = (q !== '' && !text.includes(q)) || (nonZero.getAttribute('aria-pressed') === 'true' && !active);
        }
      };
      search.addEventListener('input', applyFilter);
      nonZero.addEventListener('click', () => { nonZero.setAttribute('aria-pressed', String(nonZero.getAttribute('aria-pressed') !== 'true')); applyFilter(); });
      const driverPane = section('Drivers', 'What this is: each entry\'s driver before (u) and after (v) suppression. Driver x is the three.js field `weight`; the spec stores no x (EX:262).',
        h('div', { class: 'khrdbg-toolbar' }, search, nonZero, bindingsButton),
        h('div', { class: 'khrdbg-bar-legend' }, h('span', { class: 'khrdbg-bar-key' }, h('i', { class: 'khrdbg-key-u' }), 'u: host input (POLICY)'),
          h('span', { class: 'khrdbg-bar-key' }, h('i', { class: 'khrdbg-key-v' }), 'v: after suppression (SPEC-CALC)'), muted(DEBUG_TOKENS.barLegend)),
        h('div', { class: 'khrdbg-table-wrap khrdbg-tall' }, h('table', { class: 'khrdbg-table khrdbg-compact' },
          h('thead', {}, h('tr', {}, ...['#', 'Name', 'Kind', 'T', 'u → v'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, ...rows.map((r) => r.row)))),
        h('div', { class: 'khrdbg-item-refs' }, badge('file', t), muted('index, name, kind'), badge('specCalc', t), muted('T = max(last(s)) of the animation (EX:132-152)')));

      // == pane 2: suppression graph ==
      const graph = suppressionGraph(items);
      const formulaList = h('div', { class: 'khrdbg-list' });
      const edgeLines: Array<{ line: SVGLineElement; source: number; target: number }> = [];
      let graphView: Element = muted('No suppressions in this file.');
      if (graph.edges.length) {
        const rowH = 34, height = Math.max(graph.sources.length, graph.targets.length) * rowH + 8, width = 400, xs = 168, xt = 232;
        const y = (list: Array<{ index: number }>, index: number) => 20 + list.findIndex((n) => n.index === index) * rowH;
        const root = svg('svg', { class: 'khrdbg-graph', viewBox: `0 0 ${width} ${height}`, width: '100%', role: 'img', 'aria-label': 'suppression graph' });
        for (const e of graph.edges) {
          const line = svg('line', { x1: xs, y1: y(graph.sources, e.source), x2: xt, y2: y(graph.targets, e.target), class: 'khrdbg-edge' }) as SVGLineElement;
          root.append(line);
          edgeLines.push({ line, source: e.source, target: e.target });
        }
        const label = (text: string, x: number, yy: number, cls: string, anchor: string) => {
          const node = svg('text', { x, y: yy, class: cls, 'text-anchor': anchor });
          node.textContent = text;
          root.append(node);
        };
        for (const n of graph.sources) {
          const own = graph.edges.filter((e) => e.source === n.index);
          const labels = [...new Set(own.map((e) => e.label))];
          root.append(svg('circle', { cx: xs, cy: y(graph.sources, n.index), r: 4, class: 'khrdbg-node' }));
          label(`[${n.index}] ${(n.name ?? '').slice(0, 20)}`, xs - 8, y(graph.sources, n.index) + 1, 'khrdbg-node-label', 'end');
          label(labels.length === 1 ? `${labels[0]} → ${own.length}` : own.map((e) => `${e.label} → [${e.target}]`).join('; '), xs - 8, y(graph.sources, n.index) + 13, 'khrdbg-edge-label', 'end');
        }
        for (const n of graph.targets) {
          root.append(svg('circle', { cx: xt, cy: y(graph.targets, n.index), r: 4, class: 'khrdbg-node khrdbg-node-target' }));
          label(`[${n.index}] ${(n.name ?? '').slice(0, 20)}`, xt + 8, y(graph.targets, n.index) + 4, 'khrdbg-node-label', 'start');
        }
        graphView = root;
      }
      const suppressionPane = section('Suppression', 'What this is: the file\'s suppression edges and, per target, v = u·(1 − clamp(Σ)) with live values. Edge thickness follows the live term.',
        graphView, graph.edges.length ? formulaList : null,
        graph.edges.length ? h('div', { class: 'khrdbg-item-refs' }, ref('every term reads u, never v (SU:67)'), ref('block is strict >'), ref('the sum is clamped, not each term'), ref('custom types add 0 (SU:116)')) : null);

      // == pane 3: mapping fan-out ==
      const sets: MappingSet[] = ctx.summary?.expressionMappings.items ?? [];
      let mappingPane: HTMLElement = section('Mapping', 'No KHR_character_expression_mapping sets in this file.');
      const inputs: Record<string, number> = {};
      let mode: 'direct' | 'mapped' = 'direct';
      let activeSet = sets[0]?.set ?? '';
      const fanBody = h('div', {});
      const banner = h('div', { class: 'khrdbg-banner', 'data-khrdbg-class': 'policy', hidden: true },
        badge('policy', t), ' Mapped inputs replace the direct native sliders (this viewer\'s arbitration, MP:95). ');
      const direct = h('button', { class: 'khrdbg-button', type: 'button' }, 'Back to direct sliders');
      banner.append(direct);
      const setMode = (next: 'direct' | 'mapped') => {
        if (mode === next) return;
        mode = next;
        banner.hidden = mode !== 'mapped';
        ctx.hooks.onDriverModeChange?.(mode, mode === 'mapped' ? activeSet : undefined);
      };
      // Hands the drivers back: the host restores its own slider values when told 'direct'.
      releaseDrivers = () => { for (const k of Object.keys(inputs)) delete inputs[k]; renderFan(); setMode('direct'); };
      direct.addEventListener('click', () => releaseDrivers?.());
      const renderFan = () => {
        const set = sets.find((s) => s.set === activeSet);
        if (set == null) return;
        const fan = mappingFanOut(set, items, inputs);
        fanBody.replaceChildren(h('div', { class: 'khrdbg-list' }, ...fan.rows.map((row) => {
          const slider = h('input', { class: 'khrdbg-range', type: 'range', min: '0', max: '1', step: '0.01', value: String(row.input), 'aria-label': `input ${row.key}` });
          slider.addEventListener('input', () => {
            inputs[row.key] = Number(slider.value);
            manager.setMappedValues(activeSet, inputs);
            setMode('mapped');
            renderFan();
            (fanBody.querySelector(`input[aria-label="input ${CSS.escape(row.key)}"]`) as HTMLInputElement | null)?.focus();
          });
          return h('div', { class: 'khrdbg-fan', 'data-khrdbg-class': 'file' },
            h('div', { class: 'khrdbg-fan-key' }, h('strong', {}, row.key), slider, h('span', { class: 'khrdbg-bar-num' }, f2(row.input))),
            h('div', { class: 'khrdbg-fan-sources' }, ...row.sources.map((s) => {
              const n = fan.native[s.expression];
              return h('div', { class: 'khrdbg-fan-source' }, mono(`[${s.expression}]`), ` ${s.name ?? ''} ×${s.weight}`,
                h('span', { class: 'khrdbg-spec', title: 'mappedNative, SPEC-CALC (MP:75-91)' }, ` → Σ ${f2(n.sum)} → ${f2(n.value)}`));
            })));
        })));
      };
      if (sets.length) {
        const select = h('select', { class: 'khrdbg-input', 'aria-label': 'Mapping set' }, ...sets.map((s) => h('option', { value: s.set }, s.set)));
        select.addEventListener('change', () => { releaseDrivers?.(); activeSet = select.value; renderFan(); });
        mappingPane = section('Mapping', 'What this is: each mapping key fanned out to native entries; mappedNative = clamp(Σ c·w) (MP:75-91). Which set and which input values is this viewer\'s choice.',
          h('div', { class: 'khrdbg-toolbar' }, badge('policy', t), muted('set'), select), banner, fanBody);
        renderFan();
      }

      // == pane 4: selected expression ==
      const detail = h('div', {});
      const nodeObjects = new Map<number, THREE.Object3D>();
      ctx.gltf?.scene.traverse((object) => {
        const node = ctx.gltf!.parser.associations.get(object)?.nodes;
        if (node != null && !nodeObjects.has(node)) nodeObjects.set(node, object);
      });
      const json = ctx.json ?? {};
      const morphInfo = (target: string, k: number): Array<Node | string> => {
        const match = /^\/nodes\/(\d+)\/weights/.exec(target);
        if (match == null) return [];
        const nodeIndex = Number(match[1]);
        const names: string[] | undefined = json.meshes?.[json.nodes?.[nodeIndex]?.mesh]?.extras?.targetNames;
        let mesh: THREE.Mesh | undefined;
        nodeObjects.get(nodeIndex)?.traverse((o) => { if (mesh == null && (o as THREE.Mesh).morphTargetInfluences != null) mesh = o as THREE.Mesh; });
        return [names?.[k] != null ? h('span', { title: 'mesh.extras.targetNames: glTF extras, not KHR' }, ` "${names[k]}"`) : '',
          mesh ? h('span', { class: 'khrdbg-derived', title: `three.js ${mesh.name || 'Mesh'}.morphTargetInfluences[${k}]` }, ` influence ${f2(mesh.morphTargetInfluences![k] ?? 0)}`) : ''];
      };
      const renderDetail = () => {
        const e = byIndex.get(selected), entry = items.find((x) => x.index === selected);
        if (e == null || entry == null) { detail.replaceChildren(muted('Pick a row in Drivers.')); return; }
        const ev = live();
        const responses = ev.responses.filter((r) => r.entryIndex === selected);
        detail.replaceChildren(
          h('div', { class: 'khrdbg-toolbar' }, mono(`[${entry.index}]`), h('strong', {}, entry.name ?? ''), muted(`u ${f2(ev.inputDrivers[selected] ?? 0)} · v ${f2(ev.effectiveDrivers[selected] ?? 0)} · t = v·T = ${f2((ev.effectiveDrivers[selected] ?? 0) * (entry.specCalc.T ?? 0))}`)),
          h('div', { class: 'khrdbg-list' }, ...e.channels.map((c) => {
            const comp = compositionClass(c.kind);
            const response = responses.find((r) => r.channelIndex === c.channelIndex);
            const moved = response ? movedComponents(response) : null;
            const isMorph = /\/weights/.test(c.target);
            return item(comp.cls, t, h('span', {}, mono(`channel ${c.channelIndex}`), ' ', mono(c.target)),
              h('div', {}, muted(`${c.kind}: ${comp.note}. Writes ${c.bindings.length} three.js binding${c.bindings.length === 1 ? '' : 's'}.`),
                moved == null ? h('div', {}, muted('not moving at this driver')) : h('div', { class: 'khrdbg-moves' },
                  ...moved.shown.map((m) => h('div', {}, mono(isMorph ? `k=${m.component}` : `[${m.component}]`), ` Δ ${m.delta.toFixed(3)}`, ...(isMorph ? morphInfo(c.target, m.component) : []))),
                  moved.more ? muted(`+${moved.more} more`) : null)));
          })));
      };
      const detailPane = section('Selected expression', 'What moves for one entry: FILE channel and component k, the glTF extras name, and the three.js value it lands on.', detail);

      refresh = () => {
        const ev = live();
        for (const r of rows) {
          const u = ev.inputDrivers[r.entry.index] ?? 0, v = ev.effectiveDrivers[r.entry.index] ?? 0;
          r.u.style.width = `${100 * u}%`; r.v.style.width = `${100 * v}%`;
          r.value.textContent = u === v ? f2(u) : `${f2(u)} → ${f2(v)}`;
        }
        const targets = suppressionTerms(items, ev.inputDrivers);
        formulaList.replaceChildren(...targets.map((target) => item('specCalc', t,
          h('span', {}, mono(`v[${target.target}] = u[${target.target}]·(1 − clamp(Σ))`), ` = ${f2(target.u)}·(1 − clamp(${f2(target.sum)})) = ${f2(target.v)}`),
          target.terms.map((term) => `[${term.source}] ${term.type} u=${f2(term.u)} → ${f2(term.contribution)}${term.note ? ` (${term.note})` : ''}`).join(' · '),
          ['inputs: u from the drivers above (POLICY)'])));
        for (const edge of edgeLines) {
          const term = targets.find((x) => x.target === edge.target)?.terms.find((x) => x.source === edge.source);
          edge.line.setAttribute('stroke-width', String(1 + 4 * Math.min(1, term?.contribution ?? 0)));
          edge.line.classList.toggle('khrdbg-edge-live', (term?.contribution ?? 0) > 0);
        }
        renderDetail();
      };
      refresh();
      highlight();
      return h('div', {}, driverPane, suppressionPane, mappingPane, detailPane);
    },
    update() { refresh?.(); },
    release() { releaseDrivers?.(); },
    dispose() { releaseDrivers?.(); releaseDrivers = null; refresh = null; },
  };
}
