/**
 * Places direct labels at the right end of chart lines so they don't overlap: labels are sorted
 * by their line's end position, pushed apart to at least `gap` pixels, and then shifted back
 * inside [top, bottom] if the stack runs off either edge.
 */
export type EndLabel<K extends string = string> = { key: K; y: number };

export function spreadEndLabels<K extends string>(
  labels: EndLabel<K>[],
  options: { gap: number; top: number; bottom: number },
): EndLabel<K>[] {
  const { gap, top, bottom } = options;
  const sorted = [...labels].sort((a, b) => a.y - b.y).map((label) => ({ ...label }));
  for (let index = 1; index < sorted.length; index += 1) {
    sorted[index].y = Math.max(sorted[index].y, sorted[index - 1].y + gap);
  }
  const overflow = sorted.length ? sorted[sorted.length - 1].y - bottom : 0;
  if (overflow > 0) {
    for (const label of sorted) label.y -= overflow;
    for (let index = sorted.length - 2; index >= 0; index -= 1) {
      sorted[index].y = Math.min(sorted[index].y, sorted[index + 1].y - gap);
    }
  }
  if (sorted.length && sorted[0].y < top) {
    const shift = top - sorted[0].y;
    for (const label of sorted) label.y += shift;
  }
  return sorted;
}
