import type * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { FileCheck } from '../checks.ts';
import type { DiagnosticRow } from '../diagnostics.ts';
import type { PolicyRow } from '../policy.ts';
import type { FileSummary } from '../semantics/fileSummary.ts';
import type { RetargetActivity, RetargetPolicy } from '../skeleton.ts';
import type { DebugTool } from '../tokens.ts';

export interface DebugFact { label: string; value: string }

/** Everything a panel may read; rebuilt whenever the host hands over a new file. */
export interface DebugContext {
  tool: DebugTool;
  gltf: GLTF | null;
  json: Record<string, any> | null;
  summary: FileSummary | null;
  checks: FileCheck[];
  diagnostics: DiagnosticRow[];
  loadError: unknown;
  hostPolicies: PolicyRow[];
  facts: DebugFact[];
  fileName: string | null;
  scene: THREE.Object3D | null;
  camera: THREE.Camera | null;
  hooks: DebugHooks;
  retarget: (RetargetPolicy & { restFromTPose: boolean }) | null;
  /** What the host's retarget plays now, if anything. */
  retargetActivity: RetargetActivity | null;
  overlays: OverlayControl;
}

export type OverlayName = 'cameras' | 'skeleton' | 'fileLabels' | 'bindings' | 'retarget';
export interface OverlayControl {
  isOn(name: OverlayName): boolean;
  set(name: OverlayName, on: boolean): void;
  setSkeleton(options: { set?: string; labels?: boolean }): void;
  skeletonState(): { set: string | null; labels: boolean };
  /** The expression the bindings overlay follows. */
  setExpression(index: number): void;
  /** A toggle button whose pressed state always matches the overlay, however it is switched. */
  button(name: OverlayName, text: string, options?: { title?: string; beforeToggle?(): void }): HTMLButtonElement;
}

export interface LookThroughView {
  /** glTF node index of the hint. */
  node: number;
  displayName: string;
  /** The hint's initial frame (scale removed, CAM:48-52). */
  frame: THREE.Matrix4;
  /** The camera three.js built from the file projection, if any. */
  projection: THREE.Camera | null;
  /** World position to aim at, only when the user asked to aim at the subject point. */
  aim: THREE.Vector3 | null;
}

/** Ways a tool may hand control back to the host app. */
export interface DebugHooks {
  /** The Expr tab switched between the host's direct sliders and a mapping set it drives itself. */
  onDriverModeChange?(mode: 'direct' | 'mapped', setId?: string): void;
  /** Render through a camera hint (the host decides fitting, near/far and orbit). */
  onLookThrough?(view: LookThroughView): void;
  onBackToOrbit?(): void;
  /** Fit the host's own camera so these world points (every hint and its subject point) are in view. */
  onFrameHints?(points: THREE.Vector3[]): void;
}

export interface DebugPanel {
  readonly id: string;
  readonly label: string;
  count?(ctx: DebugContext): { value: number; alert: boolean } | null;
  build(ctx: DebugContext): HTMLElement;
  /** Called at most 10 times a second while the panel is shown. */
  update?(ctx: DebugContext): void;
  /** Give back anything the panel took over from the host (Debug off, a new file, dispose). */
  release?(): void;
  /** The host is rendering its own orbit camera again, whatever the reason. */
  onOrbit?(): void;
  dispose?(): void;
}
