'use strict';
/* تدقيق خرائط المناطق: استطالة الصفوف، الرموز المطلوبة، وقابلية الوصول */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = vm.createContext({ window: {}, console });
const dataSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'data.js'), 'utf8');
vm.runInContext(dataSrc, ctx, { filename: 'data.js' });

const DATA = vm.runInContext('DATA', ctx);

const WALK = new Set(['.', ',', '~', '^', '-', 'r', 'R', 'B', 'G', 'X', 'P', 'c', 'd', 'e', 'N', 'H', 'M', 'A', 'Z', '1', '2', '3', '4', '5', '6']);
let problems = 0;

function fail(msg) { console.log('FAIL  ' + msg); problems++; }

for (const [id, z] of Object.entries(DATA.zones)) {
  const map = z.map;
  const w = map[0].length;

  // 1) استطالة الصفوف
  map.forEach((row, i) => {
    if (row.length !== w) fail(`${id} row ${i}: len ${row.length} != ${w}`);
  });
  if (problems) continue; // أصلح الاستطالة أولاً قبل بقية الفحوص لهذه المنطقة

  // 2) حدود مغلقة
  for (let x = 0; x < w; x++) {
    if (map[0][x] !== '#') fail(`${id}: top border open at x=${x}`);
    if (map[map.length - 1][x] !== '#') fail(`${id}: bottom border open at x=${x}`);
  }
  for (let y = 0; y < map.length; y++) {
    if (map[y][0] !== '#') fail(`${id}: left border open at y=${y}`);
    if (map[y][w - 1] !== '#') fail(`${id}: right border open at y=${y}`);
  }

  // 3) رموز غير معروفة + جمع العلامات
  const marks = {};
  map.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch !== '#' && !WALK.has(ch)) fail(`${id} (${x},${y}): unknown tile '${ch}'`);
      if (!'#.,~^-rR'.includes(ch)) (marks[ch] = marks[ch] || []).push([x, y]);
    }
  });

  // 4) علامات مطلوبة
  if (!marks.P || marks.P.length !== 1) fail(`${id}: needs exactly one P (got ${(marks.P || []).length})`);
  if (z.kind !== 'arena' && (!marks.B || marks.B.length !== 1)) fail(`${id}: needs one bonfire B`);
  if (z.kind === 'arena') {
    if (!marks.Z) fail(`${id}: arena needs Z boss spawn`);
    if (!marks.X) fail(`${id}: arena needs X exit`);
  }
  if (z.boss && !marks.G) fail(`${id}: has boss but no G gate`);
  for (const key of Object.keys(z.chests || {})) {
    if (!marks[key]) fail(`${id}: chest '${key}' defined but not on map`);
  }
  for (const key of Object.keys(marks)) {
    if ('cde'.includes(key) && !(z.chests || {})[key]) fail(`${id}: chest '${key}' on map but undefined`);
    if ('123456'.includes(key) && !(z.spawnTable || {})[key]) fail(`${id}: spawn '${key}' on map but not in spawnTable`);
  }

  // 5) قابلية الوصول: fill من P، كل العلامات التفاعلية يجب أن تُلمس (الـ G والصناديق تكفي المجاورة)
  const px = marks.P[0][0], py = marks.P[0][1];
  const seen = Array.from({ length: map.length }, () => new Array(w).fill(false));
  const queue = [[px, py]];
  seen[py][px] = true;
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || ny >= map.length || nx >= w) continue;
      if (seen[ny][nx]) continue;
      const ch = map[ny][nx];
      if (ch === '#' || ch === 'G') continue; // G صلبة لكن تكفي مجاورتها
      seen[ny][nx] = true;
      queue.push([nx, ny]);
    }
  }
  const reachable = (x, y) =>
    seen[y][x] ||
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && ny < map.length && nx < w && seen[ny][nx];
    });
  for (const [mark, list] of Object.entries(marks)) {
    for (const [x, y] of list) {
      if (!reachable(x, y)) fail(`${id}: mark '${mark}' at (${x},${y}) unreachable from P`);
    }
  }
}

if (problems === 0) console.log('OK   all maps valid: ' + Object.keys(DATA.zones).length + ' zones');
process.exit(problems ? 1 : 0);
