export interface LabelRect { x: number; y: number; width: number; height: number }

/** Pixels of clear space a label needs around it. */
export const LABEL_GAP = 2;
/** At most this many overlay labels show at once. */
export const MAX_LABELS = 24;

const overlaps = (a: LabelRect, b: LabelRect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Which overlay labels to show: given screen rectangles nearest the camera first, each one that does not overlap an
 * already placed label (padded by LABEL_GAP) is placed, up to `max`. A label wholly outside `bounds` is never placed.
 * A skipped label's marker is still drawn; only its text is left out.
 */
export function placeLabels(rects: readonly LabelRect[], max = MAX_LABELS, bounds?: { width: number; height: number }): boolean[] {
  const placed = rects.map(() => false);
  const taken: LabelRect[] = [];
  const screen = bounds != null ? { x: 0, y: 0, width: bounds.width, height: bounds.height } : null;
  for (let i = 0; i < rects.length && taken.length < max; i++) {
    const r = rects[i];
    if (screen != null && !overlaps(r, screen)) continue;
    const padded = { x: r.x - LABEL_GAP, y: r.y - LABEL_GAP, width: r.width + 2 * LABEL_GAP, height: r.height + 2 * LABEL_GAP };
    if (taken.some((t) => overlaps(padded, t))) continue;
    taken.push(r);
    placed[i] = true;
  }
  return placed;
}
