/** A line of recognised text and where it sits in the picture, in pixels from the top left. */
export interface TextBox { x: number; y: number; width: number; height: number; text: string }

/** Splits boxes at the widest empty band along one axis, or returns null if none is wider than `min`. */
function split(
  boxes: TextBox[], start: (b: TextBox) => number, size: (b: TextBox) => number, min: number,
): [TextBox[], TextBox[]] | null {
  const sorted = [...boxes].sort((a, b) => start(a) - start(b));
  let end = start(sorted[0]) + size(sorted[0]);
  let widest = min;
  let at = -1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = start(sorted[i]) - end;
    if (gap > widest) { widest = gap; at = i; }
    end = Math.max(end, start(sorted[i]) + size(sorted[i]));
  }
  return at < 0 ? null : [sorted.slice(0, at), sorted.slice(at)];
}

function order(boxes: TextBox[], lineHeight: number): TextBox[] {
  if (boxes.length < 2) return boxes;
  // Columns first. A title across the top hides them, so cut that away and look again.
  const parts = split(boxes, (b) => b.x, (b) => b.width, lineHeight * 1.5)
    ?? split(boxes, (b) => b.y, (b) => b.height, 0);
  return parts ? parts.flatMap((p) => order(p, lineHeight)) : [...boxes].sort((a, b) => a.y - b.y);
}

/** Recognised text in the order a person reads it: each column to its end before the next. */
export function toReadingOrder(boxes: TextBox[]): string {
  if (boxes.length === 0) return '';
  const heights = boxes.map((b) => b.height).sort((a, b) => a - b);
  return order(boxes, heights[Math.floor(heights.length / 2)]).map((b) => b.text).join('\n');
}
