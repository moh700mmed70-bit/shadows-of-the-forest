'use strict';
/* ============================================================
   entities.js : أدوات رياضية + مقذوفات + نبضات + فخاخ + جزيئات
   ============================================================ */

const U = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),
  angTo: (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax),
  rand: (a, b) => a + Math.random() * (b - a),
  irand: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  chance: (p) => Math.random() < p,
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  norm(x, y) {
    const l = Math.hypot(x, y);
    return l > 0.0001 ? { x: x / l, y: y / l } : { x: 1, y: 0 };
  },
  /* هل النقطة داخل قطاع هجوم؟ */
  inArc(ox, oy, dirAng, arc, reach, tx, ty, tr) {
    const d = Math.hypot(tx - ox, ty - oy);
    if (d > reach + tr) return false;
    if (d < 18) return true;
    const a = Math.atan2(ty - oy, tx - ox);
    let diff = a - dirAng;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) <= arc / 2 + Math.atan2(tr, Math.max(d, 1));
  },
};

/* ---------------- الجزيئات ---------------- */
function spawnBurst(x, y, opts = {}) {
  const n = opts.n || 8;
  for (let i = 0; i < n; i++) {
    if (Game.particles.length > 420) break;
    const a = opts.ang !== undefined ? opts.ang + U.rand(-(opts.spread || 0.6), opts.spread || 0.6) : U.rand(0, Math.PI * 2);
    const sp = U.rand(opts.spMin || 30, opts.spMax || 130);
    Game.particles.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: U.rand(0.25, opts.life || 0.6),
      maxLife: opts.life || 0.6,
      size: U.rand(1.5, opts.size || 4),
      color: opts.color || '#ffffff',
      drag: opts.drag !== undefined ? opts.drag : 3,
      grav: opts.grav || 0,
      glow: opts.glow || false,
    });
  }
}

function updateParticles(dt) {
  const arr = Game.particles;
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.life -= dt;
    if (p.life <= 0) { arr.splice(i, 1); continue; }
    p.vx -= p.vx * p.drag * dt;
    p.vy -= p.vy * p.drag * dt;
    p.vy += (p.grav || 0) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

/* ---------------- نص عائم (أرقام الضرر وغيرها) ---------------- */
function addFloat(x, y, text, color = '#fff', size = 13) {
  if (Game.floaters.length > 40) Game.floaters.shift();
  Game.floaters.push({ x: x + U.rand(-6, 6), y, text, color, size, t: 0.9 });
}

function updateFloaters(dt) {
  const arr = Game.floaters;
  for (let i = arr.length - 1; i >= 0; i--) {
    const f = arr[i];
    f.t -= dt;
    f.y -= 26 * dt;
    if (f.t <= 0) arr.splice(i, 1);
  }
}

/* ---------------- المقذوفات ---------------- */
class Projectile {
  constructor(opts) {
    this.x = opts.x; this.y = opts.y;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.r = opts.r || 5;
    this.dmg = opts.dmg || 10;
    this.from = opts.from || 'enemy';   // 'player' أو 'enemy'
    this.color = opts.color || '#fff';
    this.life = opts.life || 3;
    this.homing = opts.homing || 0;     // قوة التتبع
    this.tags = opts.tags || [];
    this.trail = opts.trail || false;
    this.dead = false;
    this.knock = opts.knock || 120;
  }

  update(dt) {
    if (this.homing > 0) {
      let tx, ty;
      if (this.from === 'enemy') { tx = Game.player.x; ty = Game.player.y; }
      else if (Game.boss && !Game.boss.dead) { tx = Game.boss.x; ty = Game.boss.y; }
      if (tx !== undefined) {
        const want = U.norm(tx - this.x, ty - this.y);
        const sp = Math.hypot(this.vx, this.vy);
        this.vx = U.lerp(this.vx, want.x * sp, this.homing * dt);
        this.vy = U.lerp(this.vy, want.y * sp, this.homing * dt);
      }
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
    if (Game.world.solidPx(this.x, this.y)) {
      spawnBurst(this.x, this.y, { n: 5, color: this.color, spMax: 70 });
      this.dead = true;
      return;
    }
    if (this.trail && U.chance(0.5)) {
      spawnBurst(this.x, this.y, { n: 1, color: this.color, spMax: 16, life: 0.3, size: 2.4 });
    }

    if (this.from === 'enemy') {
      const p = Game.player;
      if (!p.dead && U.dist(this.x, this.y, p.x, p.y) < this.r + p.r) {
        p.hurt(this.dmg, this, { knock: this.knock });
        this.dead = true;
      }
    } else {
      for (const e of Game.enemies) {
        if (e.dead) continue;
        if (U.dist(this.x, this.y, e.x, e.y) < this.r + e.r) {
          damageEnemy(e, { amount: this.dmg, tags: this.tags, x: this.x, y: this.y });
          this.dead = true;
          return;
        }
      }
      const b = Game.boss;
      if (b && !b.dead && U.dist(this.x, this.y, b.x, b.y) < this.r + b.r) {
        b.hurt({ amount: this.dmg, tags: this.tags, x: this.x, y: this.y });
        this.dead = true;
      }
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/* ---------------- نبضة منطقة تأثير (مع تحذير مسبق) ---------------- */
class Pulse {
  constructor(opts) {
    this.x = opts.x; this.y = opts.y;
    this.r = opts.r || 60;
    this.delay = opts.delay !== undefined ? opts.delay : 0.8; // زمن التحذير
    this.dmg = opts.dmg || 15;
    this.from = opts.from || 'enemy';
    this.color = opts.color || '#ff5544';
    this.tags = opts.tags || [];
    this.lingering = opts.lingering || 0;  // بِركة باقية تؤذي بمرور الوقت
    this.dps = opts.dps || 0;
    this.knock = opts.knock !== undefined ? opts.knock : 170;
    this.t = 0;
    this.fired = false;
    this.dead = false;
    this.tick = 0;
  }

  update(dt) {
    this.t += dt;
    if (!this.fired && this.t >= this.delay) {
      this.fired = true;
      this.burst();
      if (this.lingering <= 0) this.dead = true;
    }
    if (this.fired && this.lingering > 0) {
      this.lingering -= dt;
      this.tick -= dt;
      if (this.tick <= 0) {
        this.tick = 0.5;
        this.applyLinger();
      }
      if (this.lingering <= 0) this.dead = true;
    }
  }

  burst() {
    spawnBurst(this.x, this.y, { n: 18, color: this.color, spMax: 200, life: 0.5, glow: true });
    if (this.from === 'enemy') {
      const p = Game.player;
      if (!p.dead && U.dist(this.x, this.y, p.x, p.y) < this.r + p.r * 0.5) {
        p.hurt(this.dmg, this, { knock: this.knock });
      }
    } else {
      for (const e of Game.enemies) {
        if (!e.dead && U.dist(this.x, this.y, e.x, e.y) < this.r + e.r) {
          damageEnemy(e, { amount: this.dmg, tags: this.tags, x: this.x, y: this.y });
        }
      }
      const b = Game.boss;
      if (b && !b.dead && U.dist(this.x, this.y, b.x, b.y) < this.r + b.r) {
        b.hurt({ amount: this.dmg, tags: this.tags, x: this.x, y: this.y });
      }
    }
    if (Game.camera) Game.camera.shake = Math.min(Game.camera.shake + 3, 10);
  }

  applyLinger() {
    if (this.from === 'enemy') {
      const p = Game.player;
      if (!p.dead && U.dist(this.x, this.y, p.x, p.y) < this.r) {
        p.hurt(this.dps * 0.5, this, { knock: 0, noFlash: true });
      }
    }
  }

  draw(ctx) {
    ctx.save();
    if (!this.fired) {
      // تحذير
      const k = U.clamp(this.t / this.delay, 0, 1);
      ctx.globalAlpha = 0.22 + k * 0.25;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.10 + k * 0.18;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r * k, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.lingering > 0) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ---------------- الفخ الشائك ---------------- */
class TrapEnt {
  constructor(x, y, dmg) {
    this.x = x; this.y = y;
    this.r = 26;
    this.dmg = dmg;
    this.state = 'arming';
    this.t = 0.7;
    this.dead = false;
  }

  update(dt) {
    if (this.state === 'arming') {
      this.t -= dt;
      if (this.t <= 0) this.state = 'armed';
      return;
    }
    if (this.state !== 'armed') return;
    // أمسك أقرب عدو أو الزعيم
    for (const e of Game.enemies) {
      if (!e.dead && U.dist(this.x, this.y, e.x, e.y) < this.r + e.r * 0.6) {
        this.spring(e);
        return;
      }
    }
    const b = Game.boss;
    if (b && !b.dead && U.dist(this.x, this.y, b.x, b.y) < this.r + b.r * 0.7) {
      this.spring(b);
    }
  }

  spring(target) {
    this.state = 'sprung';
    this.dead = true;
    Sfx.play('snare');
    spawnBurst(this.x, this.y, { n: 14, color: '#cfae62', spMax: 160 });
    if (target.snare) target.snare(2.4);
    if (target.hurt && target === Game.boss) {
      target.hurt({ amount: this.dmg, tags: ['trap'], x: this.x, y: this.y });
    } else {
      damageEnemy(target, { amount: this.dmg, tags: ['trap'], x: this.x, y: this.y });
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    const armed = this.state === 'armed';
    ctx.globalAlpha = armed ? 0.95 : 0.55;
    ctx.strokeStyle = armed ? '#cfae62' : '#8a7747';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
      ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ---------------- ضرر الأعداء العاديين ---------------- */
function damageEnemy(e, info) {
  if (e.dead) return;
  let amount = info.amount;
  const tags = info.tags || [];
  // كائنات الظل تتألم من النور
  if (e.def.tags && e.def.tags.includes('shadow') && tags.includes('light')) {
    amount *= 1.8;
  }
  e.hurt(amount, info);
}

/* مسح قطاعي لهجمات اللاعب القريبة */
function meleeSweep(ox, oy, dirAng, arc, reach, info) {
  let hitAny = false;
  for (const e of Game.enemies) {
    if (e.dead) continue;
    if (U.inArc(ox, oy, dirAng, arc, reach, e.x, e.y, e.r)) {
      damageEnemy(e, { ...info, x: ox, y: oy });
      hitAny = true;
    }
  }
  const b = Game.boss;
  if (b && !b.dead && U.inArc(ox, oy, dirAng, arc, reach + 6, b.x, b.y, b.r)) {
    b.hurt({ ...info, x: ox, y: oy });
    hitAny = true;
  }
  return hitAny;
}
