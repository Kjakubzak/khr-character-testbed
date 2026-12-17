import { animationPartition } from '../semantics/fileSummary.ts';
import { badge, h, mono, muted, ref, section, table } from '../ui/dom.ts';
import { jsonTree } from '../ui/jsonTree.ts';
import type { DebugContext, DebugPanel } from './context.ts';

const ROOT_OBJECTS = ['KHR_character_expression', 'KHR_character_expression_mapping', 'KHR_character_skeleton_mapping'];
const NODE_EXTENSIONS = ['KHR_node_camera_hint', 'KHR_node_lookat_target', 'KHR_node_visibility_hint', 'KHR_node_visibility'];

/** T-D1: only what the file says, before any loader interpretation. */
export const filePanel = (): DebugPanel => ({
  id: 'file',
  label: 'File',
  count: (ctx) => (ctx.checks.length ? { value: ctx.checks.length, alert: true } : null),
  build(ctx: DebugContext) {
    const { summary, json } = ctx;
    if (summary == null || json == null) return section('File', 'No glTF JSON could be read from this file.');
    const t = ctx.tool;
    const designation = summary.designation;
    const designationRows = [
      designation.listed
        ? h('div', { class: 'khrdbg-row', 'data-khrdbg-class': 'file' }, badge('file', t), mono('KHR_character'), 'in extensionsUsed: listing-only designation', ref('CH:37'))
        : h('div', { class: 'khrdbg-row', 'data-khrdbg-class': 'absent' }, badge('absent', t), mono('KHR_character'), 'not listed: the file does not designate a character'),
      designation.required ? h('div', { class: 'khrdbg-row', 'data-khrdbg-class': 'file' }, badge('file', t), 'also listed in extensionsRequired') : null,
    ];
    const checks = ctx.checks.map((check) => h('div', { class: 'khrdbg-card khrdbg-card-violation', 'data-khrdbg-class': 'violation' },
      badge('violation', t, `${check.code} (${check.specRef})`), h('p', {}, check.message, check.consequence ? ` Consequence: ${check.consequence}.` : ''), ref(check.pointer)));

    const partition = animationPartition(summary);
    const pct = (n: number) => `${partition.total ? (100 * n) / partition.total : 0}%`;
    const groupTable = (rows: typeof partition.other) => table(['#', 'Name', ''], rows.map((r) => [mono(r.index), r.name ?? muted('(unnamed)'), muted(r.detail ?? '')]), { compact: true });

    const nodes: any[] = Array.isArray(json.nodes) ? json.nodes : [];
    const nodeRows = nodes.flatMap((node, index) => NODE_EXTENSIONS.filter((e) => node?.extensions?.[e] != null)
      .map((e) => [mono(index), node.name ?? muted('(unnamed)'), mono(e.replace('KHR_node_', '')), jsonTree('value', node.extensions[e], `/nodes/${index}/extensions/${e}`)]));
    const primitiveRows = summary.primitiveVisibilityHints.items.map((p) => [mono(`${p.mesh}/${p.primitive}`), p.displayName, h('span', { class: 'khrdbg-chips' }, ...p.roles.map((r) => mono(r)))]);

    const labelsButton = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(ctx.overlays.isOn('fileLabels')) }, 'File labels in the viewport');
    labelsButton.addEventListener('click', () => { const on = !ctx.overlays.isOn('fileLabels'); ctx.overlays.set('fileLabels', on); labelsButton.setAttribute('aria-pressed', String(on)); });
    return h('div', {},
      h('div', { class: 'khrdbg-toolbar' }, labelsButton, muted('index labels on nodes with KHR data')),
      section('Designation', 'What this is: how the file declares itself, read from extensionsUsed. Not what any runtime accepts.', ...designationRows, ...checks),
      section('Extensions', 'Listed by the file, verbatim.',
        h('div', { class: 'khrdbg-chips', 'data-khrdbg-class': 'file' }, ...summary.extensions.used.map((e) => mono(e))),
        summary.extensions.required.length ? h('div', { class: 'khrdbg-row', 'data-khrdbg-class': 'file' }, muted('required:'), ...summary.extensions.required.map((e) => mono(e))) : null),
      section('Animations', 'The file\'s animations split by what references them. Referencing an animation does not play it (EX:121).',
        h('div', { class: 'khrdbg-partition', role: 'img', 'aria-label': 'animation partition' },
          h('span', { class: 'khrdbg-seg-expression', style: `width:${pct(partition.expression.length)}` }),
          h('span', { class: 'khrdbg-seg-pose', style: `width:${pct(partition.referencePose.length)}` }),
          h('span', { class: 'khrdbg-seg-other', style: `width:${pct(partition.other.length)}` })),
        h('div', { class: 'khrdbg-legend-inline', 'data-khrdbg-class': 'file' },
          `${partition.expression.length} expression · ${partition.referencePose.length} reference pose · ${partition.other.length} other`, muted(`of ${partition.total}`)),
        partition.expression.length ? h('details', { class: 'khrdbg-details' }, h('summary', {}, `Expression animations (${partition.expression.length})`), groupTable(partition.expression)) : null,
        partition.referencePose.length ? h('details', { class: 'khrdbg-details' }, h('summary', {}, `Reference poses (${partition.referencePose.length})`), groupTable(partition.referencePose)) : null,
        partition.other.length ? h('details', { class: 'khrdbg-details' }, h('summary', {}, `Other animations (${partition.other.length})`), groupTable(partition.other)) : null),
      section('Asset', 'The exporter\'s provenance stamp, verbatim.',
        h('div', { class: 'khrdbg-row', 'data-khrdbg-class': 'file' }, badge('file', t), 'generator', h('span', { class: 'khrdbg-file-value' }, String(json.asset?.generator ?? '—')))),
      section('Root objects', 'The KHR_character root extension objects exactly as written; open a branch to see it.',
        h('div', { class: 'khrdbg-tree', 'data-khrdbg-class': 'file' }, ...ROOT_OBJECTS.filter((e) => json.extensions?.[e] != null)
          .map((e) => jsonTree(e, json.extensions[e], `/extensions/${e}`)), ROOT_OBJECTS.some((e) => json.extensions?.[e] != null) ? null : muted('none in this file'))),
      section('Node extensions', 'Per-node KHR extensions, by node index; names are labels.',
        nodeRows.length ? h('div', { class: 'khrdbg-tree' }, table(['Node', 'Name', 'Extension', 'Value'], nodeRows, { compact: true, cls: nodeRows.map(() => 'file') })) : muted('none in this file')),
      section('Primitive visibility hints', 'Per-primitive hints; display name is label, else roles (PVH:78).',
        primitiveRows.length ? table(['Mesh/prim', 'Display name', 'Roles'], primitiveRows, { compact: true, cls: primitiveRows.map(() => 'file') }) : muted('none in this file')),
    );
  },
});
