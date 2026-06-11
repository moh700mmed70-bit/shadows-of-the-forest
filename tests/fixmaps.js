'use strict';
/* أداة لمرة واحدة: تطبيع أطوال صفوف الخرائط في data.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const file = path.join(__dirname, '..', 'js', 'data.js');
let src = fs.readFileSync(file, 'utf8');

const ctx = vm.createContext({ window: {}, console });
vm.runInContext(src, ctx, { filename: 'data.js' });
const DATA = vm.runInContext('DATA', ctx);

function fixRow(row, target) {
  // الصفوف تنتهي بـ '#': نُدرج أو نحذف أرضية قبل الجدار الأخير
  while (row.length < target) {
    row = row.slice(0, row.length - 1) + '.' + '#';
  }
  while (row.length > target) {
    // احذف أقرب '.' أو ',' من جهة اليمين (مع تخطي الجدار الأخير)
    let cut = -1;
    for (let i = row.length - 2; i > 0; i--) {
      if (row[i] === '.' || row[i] === ',') { cut = i; break; }
    }
    if (cut === -1) throw new Error('cannot shrink row: ' + row);
    row = row.slice(0, cut) + row.slice(cut + 1);
  }
  return row;
}

for (const [id, z] of Object.entries(DATA.zones)) {
  const target = z.kind === 'arena' || z.kind === 'side' ? 32 : 40;
  const fixed = z.map.map((row) => fixRow(row, target));
  const oldBlock = 'map: M([\n' + z.map.map((r) => `      '${r}',`).join('\n') + '\n    ]),';
  const newBlock = 'map: M([\n' + fixed.map((r) => `      '${r}',`).join('\n') + '\n    ]),';
  if (!src.includes(oldBlock)) throw new Error('map block not found for ' + id);
  src = src.replace(oldBlock, newBlock);
}

fs.writeFileSync(file, src);
console.log('maps normalized');
