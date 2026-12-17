import type { CameraHintFacts } from './semantics/fileSummary.ts';
import type { DebugClass } from './tokens.ts';

export const STANDARD_CAMERA_ROLES = ['default_view', 'detail', 'first_person', 'framing_view', 'full_body', 'orbit_view', 'portrait', 'third_person'];
export const isStandardCameraRole = (role: string | null): boolean => role != null && STANDARD_CAMERA_ROLES.includes(role);

/** What the hint's projection is, and whether three.js bound it (CAM:60-64). */
export function cameraHintAudit(hint: CameraHintFacts, runtime: { bound: boolean }): { cls: DebugClass; text: string } {
  if (hint.camera != null && hint.camera === hint.nodeCamera) return { cls: 'file', text: `hint camera = this node's own node.camera ${hint.camera}: valid, projection only (CAM:62,64)` };
  if (hint.camera != null) {
    return runtime.bound
      ? { cls: 'derived', text: `file camera ${hint.camera}${hint.projection ? ` (${hint.projection})` : ''}, bound by three.js` }
      : { cls: 'warning', text: `file camera ${hint.camera}, not bound by the loader` };
  }
  if (hint.nodeCamera != null) return { cls: 'file', text: `no camera in the hint; node.camera ${hint.nodeCamera} present → no projection (CAM:60); camera ${hint.nodeCamera} is ordinary core content` };
  return { cls: 'absent', text: 'file has no camera for this hint: no projection (CAM:60)' };
}

/** CAM:103: among default_view hints, the lowest node index; a SHOULD for automatic choice only. */
export function recommendedDefaultView<T extends { node: number; role: string | null }>(hints: readonly T[]): T | null {
  return hints.filter((h) => h.role === 'default_view').sort((a, b) => a.node - b.node)[0] ?? null;
}

const num = (x: unknown) => (typeof x === 'number' ? String(Number(x.toFixed(4))) : '—');

export function describeProjection(gltf: Record<string, any>, index: number | null): string {
  const camera = index != null ? gltf.cameras?.[index] : undefined;
  if (camera == null) return 'no projection in file';
  if (camera.type === 'perspective') {
    const p = camera.perspective ?? {};
    return `perspective, yfov ${typeof p.yfov === 'number' ? ((p.yfov * 180) / Math.PI).toFixed(1) : '—'}°${p.aspectRatio != null ? `, aspect ${num(p.aspectRatio)}` : ''}, znear ${num(p.znear)}, zfar ${p.zfar != null ? num(p.zfar) : '∞'}`;
  }
  const o = camera.orthographic ?? {};
  return `orthographic, xmag ${num(o.xmag)}, ymag ${num(o.ymag)}, znear ${num(o.znear)}, zfar ${num(o.zfar)}`;
}

/** How far in front of a hint the frusta overlay draws its outline. */
export const FRUSTUM_DEPTH = 0.25;

export const SUBJECT_DASHES = 24;

/** Writes SUBJECT_DASHES dash segments from a to b into `out` (length SUBJECT_DASHES·6) and returns it. */
export function dashedSegments(a: ArrayLike<number>, b: ArrayLike<number>, out: Float32Array): Float32Array {
  const steps = SUBJECT_DASHES * 2;
  for (let i = 0; i < SUBJECT_DASHES; i++) {
    for (let k = 0; k < 3; k++) {
      out[i * 6 + k] = a[k] + ((b[k] - a[k]) * (2 * i)) / steps;
      out[i * 6 + 3 + k] = a[k] + ((b[k] - a[k]) * (2 * i + 1)) / steps;
    }
  }
  return out;
}

/**
 * Line-segment positions (x, y, z per point, two points per segment) for the file projection drawn at `depth`
 * in front of the hint's frame (−Z forward, +Y up, CAM:48-50). No projection: one short ray.
 */
export function frustumOutline(camera: Record<string, any> | null, depth: number): number[] {
  if (camera == null) return [0, 0, 0, 0, 0, -depth];
  let x: number, y: number, apex: boolean;
  if (camera.type === 'orthographic') {
    x = camera.orthographic?.xmag ?? 1; y = camera.orthographic?.ymag ?? 1; apex = false;
  } else {
    const yfov = camera.perspective?.yfov ?? Math.PI / 4;
    y = Math.tan(yfov / 2) * depth; x = y * (camera.perspective?.aspectRatio ?? 1); apex = true;
  }
  const far = [[-x, -y], [x, -y], [x, y], [-x, y]].map(([a, b]) => [a, b, -depth]);
  const near = apex ? far.map(() => [0, 0, 0]) : far.map(([a, b]) => [a, b, 0]);
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    out.push(...far[i], ...far[(i + 1) % 4]);
    out.push(...near[i], ...far[i]);
    if (!apex) out.push(...near[i], ...near[(i + 1) % 4]);
  }
  out.push(0, y * 1.25, -depth, 0, y, -depth);
  return out;
}

/** In place: for `count` projected points (x, y pairs; NaN for hidden), how many earlier visible points lie within `tolerance`. */
export function labelStackInto(xy: Float32Array, count: number, tolerance: number, out: number[]): number[] {
  out.length = count;
  for (let i = 0; i < count; i++) {
    let row = 0;
    const x = xy[2 * i], y = xy[2 * i + 1];
    if (!Number.isNaN(x)) for (let j = 0; j < i; j++) if (Math.hypot(xy[2 * j] - x, xy[2 * j + 1] - y) <= tolerance) row++;
    out[i] = row;
  }
  return out;
}

/** For labels anchored at points: how many earlier labels sit at the same point (within `tolerance`), so each gets its own row. */
export function labelStack(points: ReadonlyArray<readonly number[] | null>, tolerance = 1e-3): number[] {
  return points.map((p, i) => p == null ? 0
    : points.slice(0, i).filter((q) => q != null && Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) <= tolerance).length);
}
