import type * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { FileCheck } from '../checks.ts';
import type { DiagnosticRow } from '../diagnostics.ts';
import type { PolicyRow } from '../policy.ts';
import type { FileSummary } from '../semantics/fileSummary.ts';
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
}

/** Ways a tool may hand control back to the host app. */
export interface DebugHooks {
  /** The Expr tab switched between the host's direct sliders and a mapping set it drives itself. */
  onDriverModeChange?(mode: 'direct' | 'mapped', setId?: string): void;
}

export interface DebugPanel {
  readonly id: string;
  readonly label: string;
  count?(ctx: DebugContext): { value: number; alert: boolean } | null;
  build(ctx: DebugContext): HTMLElement;
  /** Called at most 10 times a second while the panel is shown. */
  update?(ctx: DebugContext): void;
  dispose?(): void;
}
