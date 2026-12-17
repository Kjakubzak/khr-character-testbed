// The viewer's framing choice, not a spec rule: fit the orbit camera to a subject's bounding sphere.
type Vec3 = [number, number, number];

export interface OrbitFit { target: Vec3; position: Vec3; near: number; far: number }

const MARGIN = 1.15;
/** Bounds smaller than this (a lone node, a point) are framed as a subject of this radius, in metres. */
const MIN_RADIUS = 0.5;

/** Orbit target and position that keep the bounds inside the narrower field of view; null for empty bounds. */
export function fitOrbit(box: { min: Vec3; max: Vec3 }, direction: Vec3, fovYDegrees: number, aspect: number, lens: { near: number; far: number }): OrbitFit | null {
  if (box.min.some((v, i) => !(v <= box.max[i]) || !Number.isFinite(v) || !Number.isFinite(box.max[i]))) return null;
  const target = box.min.map((v, i) => (v + box.max[i]) / 2) as Vec3;
  const radius = Math.max(Math.hypot(...box.max.map((v, i) => v - box.min[i]) as Vec3) / 2, MIN_RADIUS);
  const halfY = (fovYDegrees * Math.PI) / 360;
  const half = Math.min(halfY, Math.atan(Math.tan(halfY) * aspect));
  const distance = (radius * MARGIN) / Math.sin(half);
  const length = Math.hypot(...direction) || 1;
  const position = target.map((v, i) => v + (direction[i] / length) * distance) as Vec3;
  return {
    target, position,
    near: Math.min(lens.near, (distance - radius) / 2),
    far: Math.max(lens.far, (distance + radius) * 1.5),
  };
}
