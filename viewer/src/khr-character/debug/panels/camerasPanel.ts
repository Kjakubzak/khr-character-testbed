import * as THREE from 'three';
import { getInitialCameraFrame, type KHRNodeCameraHint } from '../../camera-hint/KHRNodeCameraHint.ts';
import { FRUSTUM_DEPTH, cameraHintAudit, describeProjection, isStandardCameraRole, recommendedDefaultView } from '../cameras.ts';
import { badge, h, item, mono, muted, ref, section } from '../ui/dom.ts';
import type { DebugContext, DebugPanel } from './context.ts';

/** T-D5: every camera hint, what the file says, what three.js bound, and an opt-in look through it. */
export function camerasPanel(): DebugPanel {
  let looking: number | null = null;
  let refresh: (() => void) | null = null;
  let hideBanner: (() => void) | null = null;
  // The host is back on its own camera: drop the look-through state without calling the host again.
  const release = () => { looking = null; hideBanner?.(); };
  return {
    id: 'cameras',
    label: 'Cam',
    count: (ctx) => (ctx.summary?.cameraHints.items.length ? { value: ctx.summary.cameraHints.items.length, alert: false } : null),
    build(ctx: DebugContext) {
      const facts = ctx.summary?.cameraHints.items ?? [];
      const t = ctx.tool;
      const hints = (ctx.gltf?.userData.khrNodeCameraHints ?? []) as KHRNodeCameraHint[];
      const runtimeFor = (node: number) => hints.find((hint) => ctx.gltf?.parser.associations.get(hint.node)?.nodes === node);
      const star = recommendedDefaultView(facts);
      const overlayButton = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(ctx.overlays.isOn('cameras')) }, 'Frusta in the viewport');
      overlayButton.addEventListener('click', () => { const on = !ctx.overlays.isOn('cameras'); ctx.overlays.set('cameras', on); overlayButton.setAttribute('aria-pressed', String(on)); });
      const frameAll = ctx.hooks.onFrameHints == null || hints.length === 0 ? null
        : h('button', { class: 'khrdbg-button', type: 'button', title: 'The host fits its orbit camera to the model, every hint position and frustum, and every subject point' }, 'Frame all hints');
      frameAll?.addEventListener('click', () => {
        const points: THREE.Vector3[] = [];
        for (const hint of hints) {
          const frame = getInitialCameraFrame(hint);
          if (frame != null) points.push(new THREE.Vector3().setFromMatrixPosition(frame), new THREE.Vector3(0, 0, -FRUSTUM_DEPTH).applyMatrix4(frame));
          if (hint.targetNode != null) points.push(hint.targetNode.getWorldPosition(new THREE.Vector3()));
        }
        looking = null; banner.hidden = true;
        ctx.hooks.onFrameHints!(points);
      });
      const banner = h('div', { class: 'khrdbg-banner', 'data-khrdbg-class': 'policy', hidden: looking == null });
      hideBanner = () => { banner.hidden = true; };
      const back = h('button', { class: 'khrdbg-button', type: 'button' }, 'Back to orbit');
      back.addEventListener('click', () => { looking = null; banner.hidden = true; ctx.hooks.onBackToOrbit?.(); });
      const showBanner = (name: string) => {
        banner.replaceChildren(badge('policy', t), ` Looking through ${name}: this viewer fits the aspect to its window, keeps the file's near and far, and pauses orbit (CAM:123-132). `, back);
        banner.hidden = false;
      };
      if (looking != null) showBanner(facts.find((f) => f.node === looking)?.displayName ?? String(looking));
      const lookButtons: Array<{ runtime: KHRNodeCameraHint; button: HTMLButtonElement; name: string }> = [];
      const zeroScale = h('div', {});
      let shown = '';
      refresh = () => {
        const undefinedPose = lookButtons.filter((l) => getInitialCameraFrame(l.runtime) == null);
        for (const l of lookButtons) l.button.disabled = undefinedPose.includes(l);
        const names = undefinedPose.map((l) => l.name).join(', ');
        if (names === shown) return;
        shown = names;
        zeroScale.replaceChildren(...(names ? [h('div', { class: 'khrdbg-list khrdbg-zero-scale' },
          item('specCalc', t, `pose undefined (zero scale): ${names}`, 'each hint stays valid; there is no frame to draw or look through until the scale is nonzero', ['CAM:52']))] : []));
      };
      const rows = facts.map((fact) => {
        const runtime = runtimeFor(fact.node);
        const bound = runtime?.projection != null;
        const audit = cameraHintAudit(fact, { bound });
        const look = h('button', { class: 'khrdbg-button', type: 'button', disabled: runtime == null }, 'Look through');
        const aim = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': 'false', hidden: fact.targetNode == null, title: 'Reorient toward the subject point; not the authored pose (CAM:72)' }, 'Aim at subject');
        aim.addEventListener('click', () => aim.setAttribute('aria-pressed', String(aim.getAttribute('aria-pressed') !== 'true')));
        look.addEventListener('click', () => {
          if (runtime == null) return;
          const frame = getInitialCameraFrame(runtime);
          if (frame == null) return;
          let target: THREE.Vector3 | null = null;
          if (aim.getAttribute('aria-pressed') === 'true' && runtime.targetNode != null) target = runtime.targetNode.getWorldPosition(new THREE.Vector3());
          looking = fact.node;
          showBanner(fact.displayName ?? String(fact.node));
          ctx.hooks.onLookThrough?.({ node: fact.node, displayName: fact.displayName ?? String(fact.node), frame, projection: runtime.projection ?? null, aim: target });
        });
        if (runtime != null) lookButtons.push({ runtime, button: look as HTMLButtonElement, name: fact.displayName ?? String(fact.node) });
        const standard = isStandardCameraRole(fact.role);
        return h('div', { class: 'khrdbg-hint' },
          h('div', { class: 'khrdbg-hint-head' }, h('strong', {}, fact.displayName ?? '—'), mono(`#${fact.node}`),
            h('span', { class: 'khrdbg-badge khrdbg-badge-file', 'data-khrdbg-class': 'file' }, fact.role ?? '—'),
            star === fact ? h('span', { class: 'khrdbg-star', title: 'CAM:103-107' }, '★ recommended default view') : null),
          h('div', { class: 'khrdbg-list' },
            item('file', t, fact.camera != null ? `camera ${fact.camera}: ${describeProjection(ctx.json ?? {}, fact.camera)}` : 'no projection in file',
              standard ? undefined : 'custom role: unrecognized by this viewer; listed for diagnosis only (CAM:113)', [fact.pointer]),
            bound ? item('derived', t, `bound: ${runtime!.projection!.type}`, 'parser.getDependency("camera", i)') : null,
            item(audit.cls, t, audit.text),
            fact.targetNode != null ? item('file', t, `subject point: node ${fact.targetNode}${ctx.json?.nodes?.[fact.targetNode]?.name ? ` "${ctx.json.nodes[fact.targetNode].name}"` : ''}`, 'does not orient the camera (CAM:68-72)') : null,
            star === fact ? item('specCalc', t, 'recommended default view: lowest node index among default_view hints', 'a SHOULD, for automatic choice only (inputs: the file\'s hints)', ['CAM:103-107']) : null),
          h('div', { class: 'khrdbg-toolbar' }, badge('policy', t), look, aim));
      });
      refresh();
      return h('div', {},
        section('Camera hints', 'What this is: every camera hint, named label > node.name > role (CAM:119). The frame is the hint node\'s initial pose with scale removed; what a host does with it is its own choice.',
          h('div', { class: 'khrdbg-toolbar' }, overlayButton, frameAll, muted('blue: file projection at the initial frame')), banner, zeroScale,
          ...(rows.length ? rows : [muted('No KHR_node_camera_hint in this file.')])),
        rows.length ? h('div', { class: 'khrdbg-item-refs' }, ref('−Z forward, +Y up (CAM:48-50)'), ref('zero scale: pose undefined, hint still valid (CAM:52)')) : null);
    },
    update() { refresh?.(); },
    release,
    onOrbit: release,
    dispose() { release(); refresh = null; hideBanner = null; },
  };
}
