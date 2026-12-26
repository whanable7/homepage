import type { ArchiveWork, Placement, WorkGroup } from "@/types/archive";
export function representativeColor(work: ArchiveWork): string {
  if (/^#[0-9a-f]{6}$/i.test(work.representative_color || ""))
    return work.representative_color!;
  const c = work.dominant_color;
  if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) return c;
  if (c && typeof c === "object") {
    const s = c.s / 100,
      l = c.l / 100,
      a = s * Math.min(l, 1 - l),
      f = (n: number) => {
        const k = (n + c.h / 30) % 12;
        return Math.round(
          255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))),
        )
          .toString(16)
          .padStart(2, "0");
      };
    return `#${f(0)}${f(8)}${f(4)}`;
  }
  return work.palette?.[0]?.hex || "#808080";
}
export function colorPosition(work: ArchiveWork): number {
  const hex = representativeColor(work),
    r = parseInt(hex.slice(1, 3), 16) / 255,
    g = parseInt(hex.slice(3, 5), 16) / 255,
    b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const linear = (v: number) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [lr, lg, lb] = [r, g, b].map(linear);
  const l = Math.cbrt(
    0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
  );
  const m = Math.cbrt(
    0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb,
  );
  const s = Math.cbrt(
    0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb,
  );
  const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const chroma = Math.hypot(
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  );
  if (chroma < 0.025 || d < 0.035) return 360 + (1 - light) * 45;
  let hue =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  return (hue + 15) % 360;
}
export function imageRatio(work: ArchiveWork) {
  return Math.max(
    0.12,
    Math.min(
      8,
      work.image_width && work.image_height
        ? work.image_width / work.image_height
        : work.image_aspect_ratio
          ? work.image_aspect_ratio
          : work.width && work.height
            ? work.width / work.height
            : 1,
    ),
  );
}
/** Backfill within a small colour neighbourhood, never across older layers. */
function phoneStrata(works: ArchiveWork[], width: number, seed: number) {
  const gap = 4,
    columns = 6;
  const unit = (width - gap * (columns - 1)) / columns;
  const sorted = [...works].sort(
    (a, b) => colorPosition(a) - colorPosition(b) || a.id.localeCompare(b.id),
  );
  const placed: (Placement & { column: number; span: number })[] = [];
  const heights = Array<number>(columns).fill(0);
  let start = 0,
    floor = 0;
  while (start < sorted.length) {
    const firstColor = colorPosition(sorted[start]);
    let end = start + 1;
    // Twelve works / 24 degrees bounds reordering; grey has its own layer.
    while (
      end < sorted.length &&
      end - start < 12 &&
      colorPosition(sorted[end]) - firstColor <= 24 &&
      colorPosition(sorted[end]) < 360 === firstColor < 360
    )
      end++;
    const pending = sorted.slice(start, end);
    while (pending.length) {
      let best:
        | (Placement & { column: number; span: number; index: number })
        | undefined;
      pending.forEach((work, index) => {
        const ratio = imageRatio(work);
        const span = ratio >= 2.8 ? 3 : ratio >= 1.45 ? 2 : 1;
        const w = unit * span + gap * (span - 1),
          h = w / ratio;
        for (let column = 0; column <= columns - span; column++) {
          const obstacles = placed
            .filter(
              (p) => p.column < column + span && column < p.column + p.span,
            )
            .sort((a, b) => a.y - b.y);
          let y = floor;
          for (const obstacle of obstacles) {
            if (y + h + gap <= obstacle.y + 0.01) break;
            if (y < obstacle.y + obstacle.height + gap)
              y = obstacle.y + obstacle.height + gap;
          }
          // Fill the earliest space, settling tall works before short neighbours.
          if (
            !best ||
            y < best.y - 0.01 ||
            (Math.abs(y - best.y) < 0.01 &&
              (h > best.height + 0.01 ||
                (Math.abs(h - best.height) < 0.01 && span > best.span) ||
                (span === best.span &&
                  Math.abs(h - best.height) < 0.01 &&
                  index === best.index &&
                  seed % 2 === 1)))
          ) {
            best = {
              id: work.id,
              x: column * (unit + gap),
              y,
              width: w,
              height: h,
              column,
              span,
              index,
            };
          }
        }
      });
      const { index, ...box } = best!;
      placed.push(box);
      pending.splice(index, 1);
      for (let c = box.column; c < box.column + box.span; c++)
        heights[c] = Math.max(heights[c], box.y + box.height + gap);
    }
    floor = Math.min(...heights);
    start = end;
  }
  // Keyboard navigation follows the visible reading order.
  return placed
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(({ id, x, y, width, height }) => ({ id, x, y, width, height }));
}
// Desktop keeps its strict colour order and never fills an older layer.
export function strataLayout(
  works: ArchiveWork[],
  width: number,
  seed = 0,
): Placement[] {
  if (width < 600) return phoneStrata(works, width, seed);
  const gap = 6;
  const columns = width < 1100 ? 5 : 9;
  const unit = (width - gap * (columns - 1)) / columns;
  const heights = Array<number>(columns).fill(0);
  let frontier = 0;
  return [...works]
    .sort(
      (a, b) => colorPosition(a) - colorPosition(b) || a.id.localeCompare(b.id),
    )
    .map((work) => {
      const ratio = imageRatio(work);
      const span = ratio >= 1.45 ? 2 : 1;
      let column = 0,
        y = Infinity;
      for (let i = 0; i <= columns - span; i++) {
        const candidate = Math.max(frontier, ...heights.slice(i, i + span));
        if (
          candidate < y - 0.01 ||
          (Math.abs(candidate - y) < 0.01 && seed % 2 === 1)
        ) {
          column = i;
          y = candidate;
        }
      }
      const w = unit * span + gap * (span - 1),
        h = w / ratio;
      for (let i = column; i < column + span; i++) heights[i] = y + h + gap;
      frontier = y;
      return { id: work.id, x: column * (unit + gap), y, width: w, height: h };
    });
}
export function groupEdges(groups: WorkGroup[]): [string, string][] {
  const unique = new Map<string, [string, string]>();
  groups.forEach((g) => {
    const edges =
      g.edges ??
      g.artworkIds
        .slice(1)
        .map((id, i) => [g.artworkIds[i], id] as [string, string]);
    edges.forEach(([a, b]) => {
      if (a !== b && g.artworkIds.includes(a) && g.artworkIds.includes(b))
        unique.set([a, b].sort().join("|"), [a, b]);
    });
  });
  return [...unique.values()];
}
