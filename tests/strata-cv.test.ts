import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cvEntryText } from "../src/lib/cv";
import { colorPosition, imageRatio, strataLayout } from "../src/lib/layouts";
import type { ArchiveWork } from "../src/types/archive";

test("CV joins bilingual details without changing fields or adding empty separators", () => {
  const item = {
    title: "ALTER AIM",
    title_en: "ALTER AIM",
    venue: "관정갤러리",
    venue_en: "Kwanjeong Gallery",
    location: "서울",
    location_en: "Seoul, KR",
    role: "  ",
  };
  const before = structuredClone(item);
  assert.equal(cvEntryText(item, "group", "ko"), "ALTER AIM, 관정갤러리, 서울");
  assert.equal(
    cvEntryText(item, "group", "en"),
    "ALTER AIM, Kwanjeong Gallery, Seoul, KR",
  );
  assert.deepEqual(item, before);
  assert.equal(cvEntryText({ location: "서울" }, "awards", "en"), "서울");
  assert.equal(cvEntryText({}, "education", "ko"), "");
});

test("CV keeps project descriptions once and falls back for untranslated details", () => {
  assert.equal(
    cvEntryText(
      {
        title: "Field Work",
        description: "풍경 그리기",
        role: "참여",
        organization: "머터리얼 라이브러리",
        location: "서울",
      },
      "projects",
      "en",
    ),
    "Field Work, 참여, 머터리얼 라이브러리, 풍경 그리기, 서울",
  );
  assert.equal(
    cvEntryText(
      { description: "회화 전공", location: "서울" },
      "projects",
      "ko",
    ),
    "회화 전공, 서울",
  );
  assert.equal(
    cvEntryText({ name: "출판물", publisher: "출판사" }, "publications", "ko"),
    "출판물, 출판사",
  );
});

test("six-column phone strata preserves every image, its ratio, and clear gaps", async () => {
  const works = JSON.parse(
    await readFile("src/data/preview_archive.json", "utf8"),
  ).works as ArchiveWork[];
  const before = structuredClone(works);
  const workMap = new Map(works.map((w) => [w.id, w]));
  for (const width of [296, 320, 336, 360, 390, 430, 575]) {
    for (const seed of [0, 1]) {
      const boxes = strataLayout(works, width, seed),
        unit = (width - 20) / 6;
      assert.deepEqual(boxes, strataLayout(works, width, seed));
      assert.equal(new Set(boxes.map((b) => b.id)).size, works.length);
      assert.equal(boxes.length, works.length);
      for (const [i, a] of boxes.entries()) {
        const ratio = imageRatio(workMap.get(a.id)!);
        const span = ratio >= 2.8 ? 3 : ratio >= 1.45 ? 2 : 1;
        assert.ok(Math.abs(a.width - (unit * span + 4 * (span - 1))) < 0.001);
        assert.ok(Math.abs(a.width / a.height - ratio) < 0.001);
        assert.ok(a.x >= 0 && a.x + a.width <= width + 0.001);
        assert.ok(a.y >= 0 && Number.isFinite(a.y));
        for (const b of boxes.slice(i + 1)) {
          const dx = Math.max(a.x - b.x - b.width, b.x - a.x - a.width);
          const dy = Math.max(a.y - b.y - b.height, b.y - a.y - a.height);
          assert.ok(
            dx >= 3.98 || dy >= 3.98,
            `overlap ${a.id}/${b.id} at ${width}`,
          );
        }
      }
    }
  }
  assert.deepEqual(works, before);
});

test("compact phone packing fills nearby gaps while separate colour layers stay ordered", async () => {
  const base = JSON.parse(
    await readFile("src/data/preview_archive.json", "utf8"),
  ).works[0] as ArchiveWork;
  const works = ["#bb2211", "#27aa44", "#3344dd", "#888888"].flatMap(
    (color, group) =>
      Array.from({ length: 12 }, (_, i) => ({
        ...base,
        id: `${group}-${i}`,
        representative_color: color,
        image_width: 100,
        image_height: 100,
        image_aspect_ratio: 1,
      })),
  );
  const boxes = strataLayout(works, 360);
  const colors = [...new Set(works.map(colorPosition))].sort((a, b) => a - b);
  const map = new Map(works.map((w) => [w.id, w]));
  for (let i = 1; i < colors.length; i++) {
    const earlier = boxes.filter(
      (b) => colorPosition(map.get(b.id)!) === colors[i - 1],
    );
    const later = boxes.filter(
      (b) => colorPosition(map.get(b.id)!) === colors[i],
    );
    assert.ok(
      Math.min(...later.map((b) => b.y)) >=
        Math.max(...earlier.map((b) => b.y + b.height)) + 3.99,
    );
  }
  // Tall and wide works used to strand single-column holes behind the frontier.
  const mixed = [0.4, 1, 1.6, 1, 2, 1, 0.6, 1, 1.8, 1, 1, 1].map(
    (ratio, i) => ({
      ...base,
      id: String(i).padStart(2, "0"),
      representative_color: "#bb2211",
      image_width: ratio * 100,
      image_height: 100,
    }),
  );
  const compact = strataLayout(mixed, 360);
  const heights = Array<number>(6).fill(0),
    unit = 340 / 6;
  let frontier = 0;
  for (const work of mixed) {
    const ratio = imageRatio(work),
      span = ratio >= 1.45 ? 2 : 1;
    const ys = heights
      .slice(0, 7 - span)
      .map((_, c) => Math.max(frontier, ...heights.slice(c, c + span)));
    const y = Math.min(...ys),
      col = ys.indexOf(y),
      h = (unit * span + 4 * (span - 1)) / ratio;
    for (let c = col; c < col + span; c++) heights[c] = y + h + 4;
    frontier = y;
  }
  assert.ok(
    Math.max(...compact.map((b) => b.y + b.height)) < Math.max(...heights) - 4,
  );
});
