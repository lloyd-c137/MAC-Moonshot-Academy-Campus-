import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderDisplaySvg } from '../src/features/tab/display/render';
import { rasterizeDisplaySvg, mono1Sha256 } from '../src/features/tab/display/rasterize';
import { MONO1_800X480_TEST } from '../src/features/tab/display/profiles';
import { frameRevision } from '../src/features/tab/device/manifest';
import { createDailySchedule, displayViewModel } from '../src/features/tab/display/model';

const fontPath = process.argv[2];
if (!fontPath) throw new Error('Pass a local CJK TTF/OTF path after --, e.g. npm run test:epaper-render -- /path/to/font.otf');
const font = new Uint8Array(await readFile(fontPath));
const date = '2026-12-08';
const schedule = createDailySchedule({
  roomId: 'M115', date, timezone: 'Asia/Shanghai', source: { type: 'fixed', mode: 'demo' }, dataState: 'valid',
  lessons: Array.from({ length: 11 }, (_, index) => ({
    id: `m115-${index + 1}`, roomId: 'M115', date,
    start: `${String(8 + Math.floor(index * 45 / 60)).padStart(2, '0')}:${String((index * 45) % 60).padStart(2, '0')}`,
    end: `${String(8 + Math.floor((index + 1) * 45 / 60)).padStart(2, '0')}:${String(((index + 1) * 45) % 60).padStart(2, '0')}`,
    title: index === 0 ? '中文课程标题与长英文课程名称 Mixed Media Studio' : `第 ${index + 1} 节 · 课程与创作 / Long Course Title ${index + 1}`,
    status: index === 3 ? 'cancelled' as const : 'scheduled' as const,
  })),
});
const view = {
  ...displayViewModel(schedule, '10:50'),
  currentActivity: { id: 'event-1', title: '校园开放工作坊 Open Studio', start: '10:30', end: '11:30' },
  availability: 'occupied' as const,
};
const bookingUrl = 'https://mac.moonshotacademy.space/booking?space=M115';
const bookingView = { ...view, bookingUrl };
const svg = renderDisplaySvg(bookingView, MONO1_800X480_TEST);
assert.match(svg, /M115/);
assert.match(svg, /DEMO/);
assert.match(svg, /计划活动/);
assert.match(svg, /空间计划状态：有计划占用/);
assert.match(svg, /Open Studio/);
assert.match(svg, /shape-rendering="crispEdges"/, 'booking QR modules should remain crisp on the e-paper raster');
assert.ok((svg.match(/<path d="M/g) ?? []).length > 0, 'booking QR contains encoded modules');
assert.notEqual(
  await frameRevision(view, MONO1_800X480_TEST, 'renderer-v1', '2026-12-08T10:30:00+08:00'),
  await frameRevision(displayViewModel(schedule, '10:50'), MONO1_800X480_TEST, 'renderer-v1', '2026-12-08T10:30:00+08:00'),
  'a current event change must alter the rendered frame revision',
);
assert.notEqual(
  await frameRevision(bookingView, MONO1_800X480_TEST, 'renderer-v1', '2026-12-08T10:30:00+08:00'),
  await frameRevision(view, MONO1_800X480_TEST, 'renderer-v1', '2026-12-08T10:30:00+08:00'),
  'the room booking destination must be part of the frame revision',
);
const first = await rasterizeDisplaySvg(svg, MONO1_800X480_TEST, { buffers: [font], family: 'Hiragino Sans GB' });
const second = await rasterizeDisplaySvg(svg, MONO1_800X480_TEST, { buffers: [font], family: 'Hiragino Sans GB' });
assert.equal(first.data.length, 48_000);
assert.equal(first.width, 800);
assert.equal(first.height, 480);
assert.equal(first.strideBytes, 100);
assert.equal(first.bitOrder, 'msb_first');
assert.equal(first.oneBit, 'black');
assert.ok(first.data.some((value) => value !== 0), 'expected black pixels');
assert.equal(await mono1Sha256(first), await mono1Sha256(second), 'same view must generate stable mono1 bytes');
console.log(`E-paper render PASS: 800x480 mono1, 48000 bytes, CJK font supplied, M115 11-row layout, sha256=${await mono1Sha256(first)}`);
