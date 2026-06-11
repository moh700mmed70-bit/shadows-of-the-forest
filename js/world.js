'use strict';
/* ============================================================
   world.js : تحليل خرائط البلاطات، التصادم، خصائص المنطقة
   ============================================================ */

class World {
  constructor(zoneId) {
    this.zoneId = zoneId;
    this.zone = DATA.zones[zoneId];
    const map = this.zone.map;
    this.h = map.length;
    this.w = map[0].length;
    this.pxW = this.w * TS;
    this.pxH = this.h * TS;

    this.tiles = [];          // مصفوفة الأحرف بعد تجريد العلامات
    this.playerSpawn = { x: TS * 2, y: TS * 2 };
    this.bonfire = null;      // {x,y}
    this.gate = null;         // {x,y}
    this.exit = null;         // {x,y} بوابة عودة الساحة
    this.altar = null;        // {x,y}
    this.bossSpawn = null;    // {x,y}
    this.chests = [];         // {x,y,key}
    this.npcSpots = [];       // {id,x,y}
    this.spawns = [];         // {x,y,type}
    this.roots = [];          // {x,y,cd} جذور ساحة الغابة

    for (let y = 0; y < this.h; y++) {
      const row = [];
      for (let x = 0; x < this.w; x++) {
        let ch = map[y][x];
        const cx = x * TS + TS / 2, cy = y * TS + TS / 2;
        switch (ch) {
          case 'P': this.playerSpawn = { x: cx, y: cy }; ch = '.'; break;
          case 'B': this.bonfire = { x: cx, y: cy }; ch = '.'; break;
          case 'G': this.gate = { x: cx, y: cy, tx: x, ty: y }; ch = 'G'; break;
          case 'X': this.exit = { x: cx, y: cy }; ch = '.'; break;
          case 'A': this.altar = { x: cx, y: cy }; ch = '.'; break;
          case 'Z': this.bossSpawn = { x: cx, y: cy }; ch = '.'; break;
          case 'c': case 'd': case 'e':
            this.chests.push({ x: cx, y: cy, key: ch }); ch = '.'; break;
          case 'N': this.npcSpots.push({ id: 'monk', x: cx, y: cy }); ch = '.'; break;
          case 'H': this.npcSpots.push({ id: 'hunter', x: cx, y: cy }); ch = '.'; break;
          case 'M': this.npcSpots.push({ id: 'mystic', x: cx, y: cy }); ch = '.'; break;
          case 'R': this.roots.push({ x: cx, y: cy, cd: 0 }); ch = 'R'; break;
          default:
            if (ch >= '1' && ch <= '6') {
              const type = (this.zone.spawnTable || {})[ch];
              if (type) this.spawns.push({ x: cx, y: cy, type });
              ch = '.';
            }
        }
        row.push(ch);
      }
      this.tiles.push(row);
    }
  }

  at(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return '#';
    return this.tiles[ty][tx];
  }

  atPx(px, py) {
    return this.at(Math.floor(px / TS), Math.floor(py / TS));
  }

  solid(tx, ty) {
    const ch = this.at(tx, ty);
    return ch === '#' || ch === 'G';
  }

  solidPx(px, py) {
    return this.solid(Math.floor(px / TS), Math.floor(py / TS));
  }

  /* تصادم دائرة مع البلاطات الصلبة — يُرجع موضعًا مُصححًا */
  collideCircle(x, y, r) {
    const minTx = Math.floor((x - r) / TS), maxTx = Math.floor((x + r) / TS);
    const minTy = Math.floor((y - r) / TS), maxTy = Math.floor((y + r) / TS);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!this.solid(tx, ty)) continue;
        // أقرب نقطة على البلاطة
        const cx = Math.max(tx * TS, Math.min(x, tx * TS + TS));
        const cy = Math.max(ty * TS, Math.min(y, ty * TS + TS));
        const dx = x - cx, dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r * r && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          x = cx + (dx / d) * r;
          y = cy + (dy / d) * r;
        } else if (d2 <= 0.0001) {
          // مركز داخل بلاطة — ادفع لأقرب حافة
          y = ty * TS - r;
        }
      }
    }
    return { x, y };
  }

  /* تحريك كيان دائري مع انزلاق على الجدران */
  moveCircle(ent, dx, dy) {
    let nx = ent.x + dx;
    let ny = ent.y;
    let p = this.collideCircle(nx, ny, ent.r);
    nx = p.x; ny = p.y;
    ny += dy;
    p = this.collideCircle(nx, ny, ent.r);
    ent.x = Math.max(ent.r, Math.min(this.pxW - ent.r, p.x));
    ent.y = Math.max(ent.r, Math.min(this.pxH - ent.r, p.y));
  }

  /* خط رؤية مبسط (عينات كل 10px) */
  los(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.floor(d / 10));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.solidPx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
  }

  /* نوع الخطر تحت نقطة معينة */
  hazardAt(px, py) {
    const ch = this.atPx(px, py);
    if (ch === '~') return this.zone.hazard || 'water';
    if (ch === '^') return 'quicksand';
    if (ch === '-') return 'ice';
    return null;
  }
}
