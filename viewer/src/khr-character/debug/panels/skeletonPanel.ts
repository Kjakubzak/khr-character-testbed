import { retargetChain, retargetRows, unmappedSkinJoints, type RetargetChainRow } from '../skeleton.ts';
import { nodeObjects } from '../overlays.ts';
import { badge, h, item, mono, muted, ref, section, table } from '../ui/dom.ts';
import type { DebugClass } from '../tokens.ts';
import type { DebugContext, DebugPanel } from './context.ts';

const CHAIN_CLASS: Record<RetargetChainRow['status'], DebugClass> = { driven: 'derived', skipped: 'policy', 'no role': 'absent', 'no track': 'warning' };

/** Clip bone → role → node → three.js object → track, for the set the host's retarget reads. */
function chainCard(ctx: DebugContext, set: { set: string; roles: Array<{ role: string; node: number | null }> }, objects: Map<number, { name: string }>): HTMLElement | null {
  if (ctx.retarget == null || set.set !== ctx.retarget.setId) return null;
  const activity = ctx.retargetActivity;
  if (activity == null) return h('div', { class: 'khrdbg-chain' }, muted('No VRM animation is playing. Play one to follow each clip bone to its role, node and track.'));
  const { rows } = retargetChain(set.set, set.roles, activity, ctx.retarget);
  const count = (status: RetargetChainRow['status']) => rows.filter((r) => r.status === status).length;
  return h('div', { class: 'khrdbg-chain' },
    h('p', { class: 'khrdbg-what' }, `Playing ${activity.clip}: ${rows.length} clip bones · ${count('driven')} driven · ${count('skipped')} skipped · ${count('no role')} with no role. Rings in the viewport mark driven roles; grey dashed rings mark skipped ones.`),
    table(['Clip bone', 'Role', 'Node', 'three.js object', 'Track', ''], rows.map((r) => [
      r.bone, r.role ?? muted('—'), mono(r.node != null ? `#${r.node}` : '—'),
      r.node != null ? (objects.get(r.node)?.name ?? muted('no object')) : muted('—'),
      r.tracks.length > 0 ? h('span', {}, ...r.tracks.map((track) => mono(track))) : muted('—'),
      badge(CHAIN_CLASS[r.status], ctx.tool, r.status)]), { compact: true, cls: rows.map((r) => CHAIN_CLASS[r.status]) }));
}

/** T-D4: role → node per mapping set (FILE), the objects three.js made, and the host's retarget choices. */
export const skeletonPanel = (): DebugPanel => ({
  id: 'skeleton',
  label: 'Skel',
  count: (ctx) => (ctx.summary?.skeletonMappings.items.length ? { value: ctx.summary.skeletonMappings.items.length, alert: false } : null),
  build(ctx: DebugContext) {
    const sets = ctx.summary?.skeletonMappings.items ?? [];
    if (sets.length === 0) return section('Skeleton', 'No KHR_character_skeleton_mapping sets in this file.');
    const t = ctx.tool;
    const state = ctx.overlays.skeletonState();
    let active = sets.find((s) => s.set === state.set)?.set ?? sets.find((s) => s.set === ctx.retarget?.setId)?.set ?? sets[0].set;
    const objects = nodeObjects(ctx);
    const select = h('select', { class: 'khrdbg-input', 'aria-label': 'Skeleton mapping set' },
      ...sets.map((s) => h('option', { value: s.set, selected: s.set === active }, `${s.set} · ${s.roles.length} roles`)));
    const overlay = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(ctx.overlays.isOn('skeleton')) }, 'Roles in the viewport');
    const labels = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(state.labels) }, 'Role labels');
    const rings = ctx.retarget == null ? null : h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(ctx.overlays.isOn('retarget')) }, 'Retarget rings');
    const content = h('div', {});
    const render = () => {
      const set = sets.find((s) => s.set === active)!;
      const mapped = new Set(set.roles.map((r) => r.node).filter((n): n is number => n != null));
      const loose = ctx.json ? unmappedSkinJoints(ctx.json, mapped) : [];
      const retarget = ctx.retarget ? retargetRows(set.set, set.roles, ctx.retarget) : null;
      const tPose = ctx.summary?.referencePoses.items.find((p) => p.poseType === 't_pose');
      const sameNames = set.roles.every((r) => r.node != null && objects.get(r.node)?.name === r.nodeName);
      const card = retarget == null ? null : h('div', { class: 'khrdbg-list' },
        retarget.readBySet
          ? item('policy', t, `${ctx.retarget!.label} reads this set`, ctx.retarget!.restFromTPose && tPose
            ? `rest data from reference pose #${tPose.animation} ${tPose.poseType} (SPEC-CALC: resolved by the loader)` : 'rest data from the live node state', ['RP:142'])
          : item('policy', t, `${ctx.retarget!.label} does not read this set; it reads only ${ctx.retarget!.setId}`),
        retarget.refused ? item('policy', t, 'retarget refused: required VRM bones have no role', retarget.missingRequired.join(', ')) : null,
        item('host', t, 'The spec defines no retargeting; everything in this card is the host\'s adapter.', undefined, ['SK:129', 'RP:142']));
      content.replaceChildren(
        card ?? muted('This host reports no retarget adapter.'),
        chainCard(ctx, set, objects) ?? '',
        h('div', { style: 'height:8px' }),
        sameNames ? muted('three.js kept node.name for every role in this set, so the table shows it once.') : '',
        table(['Role', 'Node', 'node.name', ...(sameNames ? [] : ['three.js']), 'Retarget'], set.roles.map((r, i) => {
          const object = r.node != null ? objects.get(r.node) : undefined;
          const row = retarget?.roles[i];
          const three = object == null ? muted('no object') : object.name !== r.nodeName ? h('span', { class: 'khrdbg-derived' }, object.name) : muted('same name');
          return [h('strong', {}, r.role), mono(r.node ?? '—'), r.nodeName ?? muted('—'), ...(sameNames ? [] : [three]),
            row ? h('span', { title: row.note }, badge(row.cls, t, row.status)) : ''];
        }), { compact: true, cls: set.roles.map(() => 'file') }),
        h('details', { class: 'khrdbg-details' }, h('summary', {}, `Skin joints with no role in this set (${loose.length})`),
          h('p', { class: 'khrdbg-what' }, 'Informative, not an error: the spec requires no role (SK:68).'),
          h('div', { class: 'khrdbg-chips' }, ...loose.map((n) => mono(`#${n} ${ctx.json?.nodes?.[n]?.name ?? ''}`)))));
    };
    select.addEventListener('change', () => { active = select.value; ctx.overlays.setSkeleton({ set: active }); render(); });
    overlay.addEventListener('click', () => { const on = !ctx.overlays.isOn('skeleton'); ctx.overlays.set('skeleton', on); overlay.setAttribute('aria-pressed', String(on)); });
    rings?.addEventListener('click', () => { const on = !ctx.overlays.isOn('retarget'); ctx.overlays.set('retarget', on); rings.setAttribute('aria-pressed', String(on)); });
    labels.addEventListener('click', () => {
      const on = labels.getAttribute('aria-pressed') !== 'true';
      labels.setAttribute('aria-pressed', String(on));
      ctx.overlays.setSkeleton({ labels: on, set: active });
      if (on && !ctx.overlays.isOn('skeleton')) { ctx.overlays.set('skeleton', true); overlay.setAttribute('aria-pressed', 'true'); }
    });
    ctx.overlays.setSkeleton({ set: active });
    render();
    return section('Skeleton mapping', 'What this is: each set\'s role → node table from the file (SK:41), the objects three.js made, and the host\'s retarget choices. Names are labels; identity is the node index.',
      h('div', { class: 'khrdbg-toolbar' }, badge('file', t), select, overlay, labels, rings), content, h('div', { class: 'khrdbg-item-refs' }, ref('blue dots: mapped nodes; grey: skin joints with no role')));
  },
});
