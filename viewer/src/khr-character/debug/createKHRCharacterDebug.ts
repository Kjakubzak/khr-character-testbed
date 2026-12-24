import type * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fileChecks, largestMorphTargetCount } from './checks.ts';
import { classifyLoadMessage, type LoadMessage, type MessageRule } from './diagnostics.ts';
import type { PolicyRow } from './policy.ts';
import { summarizeFile } from './semantics/fileSummary.ts';
import type { DebugClass, DebugTool } from './tokens.ts';
import { h } from './ui/dom.ts';
import { buildLegend } from './ui/legend.ts';
import { acquireDebugStyle, releaseDebugStyle } from './ui/styles.ts';
import type { DebugContext, DebugFact, DebugHooks, DebugPanel, OverlayControl, OverlayName } from './panels/context.ts';
import { policyPanel } from './panels/policyPanel.ts';
import { filePanel } from './panels/filePanel.ts';
import { diagnosticsPanel } from './panels/diagnosticsPanel.ts';
import { expressionsPanel } from './panels/expressionsPanel.ts';
import { camerasPanel } from './panels/camerasPanel.ts';
import { skeletonPanel } from './panels/skeletonPanel.ts';
import { bindingsOverlay, cameraFrustaOverlay, createLabelPlacer, fileLabelsOverlay, retargetRingsOverlay, skeletonRolesOverlay, type Overlay } from './overlays.ts';
import type { RetargetActivity, RetargetPolicy } from './skeleton.ts';

export interface KHRCharacterDebugSource {
  /** A GLTFLoader result with the KHR_character plugins registered; its parser JSON is the FILE layer. */
  gltf?: GLTF | null;
  /** The glTF JSON when there is no gltf (a refused load) or to show other bytes than gltf.parser.json. */
  json?: Record<string, any> | null;
  fileName?: string | null;
  sha256?: string | null;
  /** console messages captured during the load, e.g. with captureConsole(). */
  messages?: LoadMessage[];
  loadError?: unknown;
}

export interface KHRCharacterDebugOptions extends KHRCharacterDebugSource {
  /** The inspector drawer mounts here and fills it. */
  container: HTMLElement;
  /** The legend strip mounts here; defaults to the top of `container`. */
  legendContainer?: HTMLElement;
  scene?: THREE.Object3D | null;
  camera?: THREE.Camera | null;
  /**
   * Overlay labels are CSS2DObjects, so they need a CSS2DRenderer. A host that already renders its scene with one
   * leaves this out; otherwise pass an element laid over the canvas and the module draws its labels there itself.
   */
  labelLayer?: HTMLElement | null;
  /** The host's own choices, shown as POLICY rows next to the loader's. */
  hostPolicies?: PolicyRow[];
  /** Extra message rules, e.g. to re-tag the host's own warnings as POLICY. */
  messageRules?: MessageRule[];
  /** Runtime facts such as device limits, shown as tool-made rows. */
  facts?: DebugFact[];
  /** Tabs (and their overlays) to open first: policy, file, diagnostics, expressions, skeleton, cameras. */
  topics?: string[];
  /** Short key help shown in the legend, e.g. "D toggles · Shift+H hides". */
  legendHint?: string;
  /** Told when an overlay is switched from inside the inspector, so host toggles can follow. */
  onOverlayChange?(name: OverlayName, on: boolean): void;
  tool?: DebugTool;
  /** Called when the Expr tab takes over the drivers with a mapping set, and when it hands them back. */
  onDriverModeChange?: DebugHooks['onDriverModeChange'];
  /** Render through a camera hint; without it the Cam tab offers no look-through. */
  onLookThrough?: DebugHooks['onLookThrough'];
  onBackToOrbit?: DebugHooks['onBackToOrbit'];
  /** Without it the Cam tab offers no Frame all hints. */
  onFrameHints?: DebugHooks['onFrameHints'];
  /** The host's retarget adapter, so the Skel tab can say which roles it uses or skips. */
  retarget?: RetargetPolicy & { restFromTPose: boolean };
  /** What that adapter plays now; later changes go through setRetargetActivity. */
  retargetActivity?: RetargetActivity | null;
  /** Viewport overlays to start with; `topics` also turns on the overlay of a tab it names. */
  overlays?: Partial<Record<OverlayName, boolean>>;
}

export interface KHRCharacterDebug {
  readonly element: HTMLElement;
  readonly legendElement: HTMLElement;
  readonly enabled: boolean;
  /** Refreshes the open panel (throttled to 10 Hz); call it from the render loop. */
  update(deltaSeconds?: number): void;
  setEnabled(enabled: boolean): void;
  /** Hide all debug UI without leaving Debug mode (for clean frames). */
  setHidden(hidden: boolean): void;
  /** Show only one class (dim the rest), or every class with null. */
  setLayers(cls: DebugClass | null): void;
  showTab(id: string): void;
  setOverlay(name: OverlayName, on: boolean): void;
  /** The camera the host renders with now (e.g. a hint it looks through); rings and label stacking follow it. */
  setCamera(camera: THREE.Camera | null): void;
  /** Tell the Skel tab and the retarget rings what the host's retarget plays now (null: nothing). */
  setRetargetActivity(activity: RetargetActivity | null): void;
  /** Point the tools at another file (a new load) without rebuilding the drawer. */
  setSource(source: KHRCharacterDebugSource): void;
  /** Tell the tools the host went back to its orbit camera (framing, a new file, its own button), so look-through state clears. */
  notifyOrbit(): void;
  dispose(): void;
}

const UPDATE_INTERVAL = 0.1;
const OVERLAY_ORDER: readonly OverlayName[] = ['cameras', 'skeleton', 'fileLabels', 'bindings', 'retarget'];
let instances = 0;

export function createKHRCharacterDebug(options: KHRCharacterDebugOptions): KHRCharacterDebug {
  acquireDebugStyle();
  const prefix = `khrdbg-${++instances}`;
  const tool = options.tool ?? 'three.js';
  const panels: DebugPanel[] = [policyPanel(), filePanel(), diagnosticsPanel(), expressionsPanel(), skeletonPanel(), camerasPanel()];
  const overlayOn: Record<OverlayName, boolean> = {
    cameras: options.overlays?.cameras ?? options.topics?.includes('cameras') ?? false,
    skeleton: options.overlays?.skeleton ?? options.topics?.includes('skeleton') ?? false,
    fileLabels: options.overlays?.fileLabels ?? false,
    bindings: options.overlays?.bindings ?? false,
    retarget: options.overlays?.retarget ?? options.topics?.includes('skeleton') ?? false,
  };
  let retargetActivity = options.retargetActivity ?? null;
  let camera = options.camera ?? null;
  const placeOverlayLabels = createLabelPlacer();
  const overlayGroups: THREE.Object3D[] = [];
  let labelRenderer: CSS2DRenderer | null = null;
  if (options.labelLayer != null) {
    labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.classList.add('khrdbg-label-layer');
    options.labelLayer.append(labelRenderer.domElement);
  }
  const drawLabels = () => {
    if (labelRenderer == null || camera == null) return;
    const { clientWidth, clientHeight } = options.labelLayer!;
    const size = labelRenderer.getSize();
    if (size.width !== clientWidth || size.height !== clientHeight) labelRenderer.setSize(clientWidth, clientHeight);
    // CSS2DRenderer only walks the object it is given, so each overlay group is drawn on its own.
    for (const group of overlayGroups) labelRenderer.render(group as THREE.Scene, camera);
  };
  let bindingExpression = 0;
  const overlayObjects: Partial<Record<OverlayName, Overlay>> = {};
  const skeleton = { set: null as string | null, labels: false };
  const buildOverlay = (name: OverlayName) => {
    overlayObjects[name]?.dispose();
    delete overlayObjects[name];
    if (!overlayOn[name] || !enabled || hidden || options.scene == null || ctx?.gltf == null) return;
    const overlay = name === 'cameras' ? cameraFrustaOverlay(ctx) : name === 'fileLabels' ? fileLabelsOverlay(ctx)
      : name === 'bindings' ? bindingsOverlay(ctx, bindingExpression) : name === 'retarget' ? retargetRingsOverlay(ctx, retargetActivity)
      : skeletonRolesOverlay(ctx, skeleton.set ?? ctx.summary?.skeletonMappings.items[0]?.set ?? '', skeleton.labels);
    options.scene.add(overlay.group);
    overlay.update();
    overlayObjects[name] = overlay;
  };
  const rebuildOverlays = () => { for (const name of Object.keys(overlayOn) as OverlayName[]) buildOverlay(name); };
  const overlayButtons = new Map<OverlayName, Set<HTMLButtonElement>>();
  const syncButtons = (name: OverlayName) => { for (const b of overlayButtons.get(name) ?? []) b.setAttribute('aria-pressed', String(overlayOn[name])); };
  const overlays: OverlayControl = {
    isOn: (name) => overlayOn[name],
    set(name, on) { overlayOn[name] = on; buildOverlay(name); syncButtons(name); options.onOverlayChange?.(name, on); },
    button(name, text, extra = {}) {
      const button = h('button', { class: 'khrdbg-button', type: 'button', 'aria-pressed': String(overlayOn[name]), title: extra.title }, text) as HTMLButtonElement;
      button.addEventListener('click', () => { extra.beforeToggle?.(); overlays.set(name, !overlayOn[name]); });
      if (!overlayButtons.has(name)) overlayButtons.set(name, new Set());
      overlayButtons.get(name)!.add(button);
      return button;
    },
    setSkeleton(next) {
      const changed = (next.set !== undefined && next.set !== skeleton.set) || (next.labels !== undefined && next.labels !== skeleton.labels);
      Object.assign(skeleton, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)));
      if (changed) buildOverlay('skeleton');
    },
    skeletonState: () => ({ ...skeleton }),
    setExpression(index) { if (index !== bindingExpression) { bindingExpression = index; buildOverlay('bindings'); } },
  };
  let ctx: DebugContext;
  let active = panels.find((p) => options.topics?.includes(p.id))?.id ?? panels[0].id;
  let enabled = true, hidden = false, disposed = false, sinceUpdate = UPDATE_INTERVAL;
  const built = new Map<string, HTMLElement>();

  const legend = buildLegend(tool, options.legendHint, (cls) => api.setLayers(cls));
  const tabs = h('div', { class: 'khrdbg-tabs', role: 'tablist', 'aria-label': 'Inspector tabs' });
  const body = h('div', { class: 'khrdbg-body' });
  const fileLabel = h('span', { class: 'khrdbg-file' });
  const element = h('div', { class: 'khrdbg-root khrdbg-panel khrdbg-inspector', role: 'region', 'aria-label': 'KHR_character inspector' },
    h('div', { class: 'khrdbg-head' }, h('h2', { class: 'khrdbg-title' }, 'Inspector'), fileLabel,
      options.legendHint ? h('span', { class: 'khrdbg-hint-keys' }, options.legendHint) : null), tabs, body);
  (options.legendContainer ?? options.container).append(legend.element);
  options.container.append(element);

  function makeContext(source: KHRCharacterDebugSource): DebugContext {
    const json = source.json ?? (source.gltf?.parser.json as Record<string, any> | undefined) ?? null;
    const summary = json != null ? summarizeFile(json, { name: source.fileName ?? null, sha256: source.sha256 ?? null, tool }) : null;
    const facts = [...(options.facts ?? [])];
    if (json != null) facts.push({ label: 'largest morph-target count on one mesh in the file', value: String(largestMorphTargetCount(json)) });
    return {
      tool, gltf: source.gltf ?? null, json, summary, checks: json != null ? fileChecks(json) : [],
      diagnostics: (source.messages ?? []).map((m) => classifyLoadMessage(m, options.messageRules)),
      loadError: source.loadError, hostPolicies: options.hostPolicies ?? [], facts,
      fileName: source.fileName ?? null, scene: options.scene ?? null, camera,
      hooks: { onDriverModeChange: options.onDriverModeChange, onLookThrough: options.onLookThrough, onBackToOrbit: options.onBackToOrbit, onFrameHints: options.onFrameHints },
      retarget: options.retarget ?? null, retargetActivity, overlays,
    };
  }

  function renderTabs(): void {
    tabs.replaceChildren(...panels.map((panel) => {
      const count = panel.count?.(ctx) ?? null;
      const tab = h('button', { class: 'khrdbg-tab', role: 'tab', type: 'button', 'aria-selected': String(panel.id === active), id: `${prefix}-tab-${panel.id}` },
        panel.label, count ? h('span', { class: `khrdbg-count${count.alert ? ' khrdbg-count-alert' : ''}` }, String(count.value)) : null);
      tab.addEventListener('click', () => api.showTab(panel.id));
      tab.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0) return;
        const next = panels[(panels.findIndex((p) => p.id === active) + step + panels.length) % panels.length];
        api.showTab(next.id);
        (tabs.querySelector(`#${prefix}-tab-${next.id}`) as HTMLElement | null)?.focus();
      });
      return tab;
    }));
  }

  function renderBody(): void {
    const panel = panels.find((p) => p.id === active)!;
    let view = built.get(panel.id);
    if (view == null) { view = panel.build(ctx); built.set(panel.id, view); }
    body.replaceChildren(view);
  }

  function load(source: KHRCharacterDebugSource): void {
    for (const panel of panels) panel.dispose?.();
    built.clear();
    overlayButtons.clear();
    ctx = makeContext(source);
    skeleton.set = null;
    bindingExpression = 0;
    fileLabel.textContent = ctx.fileName ?? '';
    renderTabs();
    renderBody();
    rebuildOverlays();
  }

  const api: KHRCharacterDebug = {
    element,
    legendElement: legend.element,
    get enabled() { return enabled; },
    update(deltaSeconds = UPDATE_INTERVAL) {
      if (!enabled || hidden) return;
      overlayGroups.length = 0;
      for (const name of OVERLAY_ORDER) { const overlay = overlayObjects[name]; if (overlay != null) { overlay.update(); overlayGroups.push(overlay.group); } }
      if (camera != null && overlayGroups.length > 0) placeOverlayLabels(overlayGroups, camera, options.labelLayer);
      drawLabels();
      sinceUpdate += deltaSeconds;
      if (sinceUpdate < UPDATE_INTERVAL) return;
      sinceUpdate = 0;
      panels.find((p) => p.id === active)?.update?.(ctx);
    },
    setEnabled(value) {
      enabled = value;
      if (!enabled) for (const panel of panels) panel.release?.();
      element.hidden = legend.element.hidden = !enabled || hidden;
      rebuildOverlays();
    },
    setHidden(value) { hidden = value; element.hidden = legend.element.hidden = !enabled || hidden; rebuildOverlays(); },
    setOverlay: (name, on) => overlays.set(name, on),
    setCamera(next) { camera = next; ctx.camera = next; },
    setRetargetActivity(activity) {
      retargetActivity = activity;
      ctx.retargetActivity = activity;
      buildOverlay('retarget');
      built.delete('skeleton');
      if (active === 'skeleton') renderBody();
    },
    setLayers(cls) {
      for (const root of [element, legend.element]) {
        if (cls == null) root.removeAttribute('data-khrdbg-focus'); else root.setAttribute('data-khrdbg-focus', cls);
      }
      legend.setFocus(cls);
    },
    showTab(id) {
      if (!panels.some((p) => p.id === id)) return;
      active = id;
      renderTabs();
      renderBody();
      sinceUpdate = UPDATE_INTERVAL;
    },
    setSource: load,
    notifyOrbit() { for (const panel of panels) panel.onOrbit?.(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const panel of panels) panel.dispose?.();
      for (const overlay of Object.values(overlayObjects)) overlay?.dispose();
      labelRenderer?.domElement.remove();
      element.remove();
      legend.element.remove();
      releaseDebugStyle();
    },
  };
  load(options);
  return api;
}
