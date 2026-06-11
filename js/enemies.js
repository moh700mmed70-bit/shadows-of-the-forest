'use strict';
/* ============================================================
   enemies.js : الأعداء العاديون — أنماط سلوك متعددة
   chaser / brute / shooter / assassin / illusion / wisp / blinker / guard
   ============================================================ */

class Enemy {
  constructor(type, x, y) {
    this.type = type;
    this.def = DATA.enemies[type];
    this.x = x; this.y = y;
    this.spawnX = x; this.spawnY = y;
    this.hp = this.def.hp;
    this.maxHp = this.def.hp;
    this.r = this.def.r;
    this.state = 'idle';
    this.t = 0;
    this.face = U.rand(0, Math.PI * 2);
    this.aggro = false;
    this.flinchT = 0;
    this.snareT = 0;
    this.attackCd = U.rand(0.2, 0.9);
    this.dead = false;
    this.clone = false;
    this.clonesSpawned = false;
    this.broken = 0;          // درع الحارس مكسور
    this.dashVx = 0; this.dashVy = 0;
    this.alpha = 1;
    this.bob = U.rand(0, 9);
    this.stunT = 0;           // صعق تعويذة النور
    this.burstLeft = 0;
    this.returning = false;
  }

  snare(dur) {
    this.snareT = Math.max(this.snareT, dur);
    this.state = 'idle';
    addFloat(this.x, this.y - this.r - 6, 'مُقيَّد!', '#cfae62');
  }

  hurt(amount, info = {}) {
    if (this.dead) return;
    const tags = info.tags || [];
    // درع حارس المعبد: يصد الهجمات الأمامية غير الثقيلة
    if (this.def.arch === 'guard' && this.broken <= 0 && info.x !== undefined) {
      const aAtk = Math.atan2(this.y - info.y, this.x - info.x); // اتجاه قدوم الضربة
      let diff = aAtk - (this.face + Math.PI);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const frontal = Math.abs(diff) > Math.PI * 0.45; // الضربة قادمة من أمامه
      if (frontal && !tags.includes('heavy') && !tags.includes('trap')) {
        amount *= 0.15;
        Sfx.play('hitBlock');
        spawnBurst(this.x, this.y, { n: 5, color: '#ffe9a8', spMax: 90 });
        addFloat(this.x, this.y - this.r - 6, 'صُدّ', '#ffe9a8');
      } else if (frontal && tags.includes('heavy')) {
        this.broken = 3;
        this.flinchT = 1.1;
        addFloat(this.x, this.y - this.r - 6, 'انكسر الدرع!', '#ffd98a');
      }
    }
    this.hp -= amount;
    this.aggro = true;
    this.returning = false;
    Sfx.play('hit');
    spawnBurst(info.x !== undefined ? this.x : this.x, this.y, { n: 7, color: '#ff6b5e', spMax: 150 });
    addFloat(this.x, this.y - this.r - 8, String(Math.round(amount)), '#ffd9b0');
    // الأوهام المستنسخة تتلاشى من ضربة واحدة
    if (this.clone) { this.poof(); return; }
    // ارتجاف (الضخام والحراس يصمدون أثناء هجومهم)
    const armored = (this.def.arch === 'brute' || this.def.arch === 'guard') && this.state === 'windup';
    if (!armored) this.flinchT = Math.max(this.flinchT, 0.22);
    if (tags.includes('light') && this.def.tags && this.def.tags.includes('shadow')) {
      this.stunT = Math.max(this.stunT, 0.8);
    }
    if (this.hp <= 0) this.die();
  }

  poof() {
    this.dead = true;
    Sfx.play('teleport');
    spawnBurst(this.x, this.y, { n: 16, color: this.def.tint, spMax: 130, life: 0.5 });
  }

  die() {
    this.dead = true;
    Sfx.play('souls');
    spawnBurst(this.x, this.y, { n: 18, color: this.def.tint, spMax: 170, life: 0.7 });
    spawnBurst(this.x, this.y, { n: 8, color: '#bfe8c8', spMax: 90, life: 0.9, glow: true });
    if (!this.clone) {
      Game.player.gainSouls(this.def.souls);
      Game.player.onKillHeal();
    }
  }

  /* محاولة إيذاء اللاعب في نطاق قطاعي أمامي */
  swipe(reach, arc, dmg) {
    const p = Game.player;
    if (!p.dead && U.inArc(this.x, this.y, this.face, arc, reach, p.x, p.y, p.r)) {
      p.hurt(dmg, this, { knock: 180, chill: this.def.chill });
    }
  }

  stepTowards(tx, ty, speed, dt) {
    const v = U.norm(tx - this.x, ty - this.y);
    this.face = Math.atan2(v.y, v.x);
    // تباعد ناعم عن بقية الأعداء
    let sx = 0, sy = 0;
    for (const o of Game.enemies) {
      if (o === this || o.dead) continue;
      const d = U.dist(this.x, this.y, o.x, o.y);
      if (d < this.r + o.r + 4 && d > 0.01) {
        sx += (this.x - o.x) / d;
        sy += (this.y - o.y) / d;
      }
    }
    Game.world.moveCircle(this,
      (v.x * speed + sx * 40) * dt,
      (v.y * speed + sy * 40) * dt);
  }

  update(dt) {
    if (this.dead) return;
    const p = Game.player;
    const d = U.dist(this.x, this.y, p.x, p.y);
    this.bob += dt * 6;

    if (this.snareT > 0) { this.snareT -= dt; return; }
    if (this.stunT > 0) { this.stunT -= dt; return; }
    if (this.flinchT > 0) { this.flinchT -= dt; return; }
    if (this.broken > 0) this.broken -= dt;
    if (this.attackCd > 0) this.attackCd -= dt;

    // العدوانية
    if (!this.aggro && !p.dead && d < this.def.aggro && Game.world.los(this.x, this.y, p.x, p.y)) {
      this.aggro = true;
      Sfx.play('shoot');
    }
    if (this.aggro && !this.clonesSpawned && this.def.arch === 'illusion') {
      this.clonesSpawned = true;
      for (let i = 0; i < 2; i++) {
        const c = new Enemy(this.type, this.x + U.rand(-26, 26), this.y + U.rand(-26, 26));
        c.clone = true; c.aggro = true; c.clonesSpawned = true;
        c.hp = 1; c.alpha = 0.8;
        Game.enemies.push(c);
      }
    }

    // العودة للمرابض إن ابتعد كثيرًا
    const home = U.dist(this.x, this.y, this.spawnX, this.spawnY);
    if (this.aggro && (home > 460 || p.dead)) this.returning = true;
    if (this.returning) {
      if (home < 16) {
        this.returning = false; this.aggro = false;
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.5);
        this.state = 'idle';
      } else {
        this.stepTowards(this.spawnX, this.spawnY, this.def.speed * 0.8 || 80, dt);
      }
      return;
    }
    if (!this.aggro || p.dead) {
      // سكون مع تمايل بسيط
      return;
    }

    switch (this.def.arch) {
      case 'chaser':   this.doChaser(dt, d, p); break;
      case 'brute':    this.doBrute(dt, d, p); break;
      case 'shooter':  this.doShooter(dt, d, p); break;
      case 'assassin': this.doAssassin(dt, d, p); break;
      case 'illusion': this.doChaser(dt, d, p); break;
      case 'wisp':     this.doWisp(dt, d, p); break;
      case 'blinker':  this.doBlinker(dt, d, p); break;
      case 'guard':    this.doGuard(dt, d, p); break;
    }
  }

  doChaser(dt, d, p) {
    switch (this.state) {
      case 'idle': case 'chase':
        if (d > 42) this.stepTowards(p.x, p.y, this.def.speed, dt);
        if (d <= 52 && this.attackCd <= 0) { this.state = 'windup'; this.t = 0.3; this.face = U.angTo(this.x, this.y, p.x, p.y); }
        break;
      case 'windup':
        this.t -= dt;
        if (this.t <= 0) {
          this.state = 'strike'; this.t = 0.16;
          Sfx.play('swing');
          const v = U.norm(p.x - this.x, p.y - this.y);
          this.dashVx = v.x * 260; this.dashVy = v.y * 260;
        }
        break;
      case 'strike':
        this.t -= dt;
        Game.world.moveCircle(this, this.dashVx * dt, this.dashVy * dt);
        this.swipe(this.r + 26, Math.PI * 0.9, this.def.dmg);
        if (this.t <= 0) {
          // مقاتلو المقبرة يسلسلون الضربات
          if (this.def.combo && U.chance(0.55) && d < 90) {
            this.state = 'windup'; this.t = 0.22;
          } else {
            this.state = 'recover'; this.t = 0.55;
            this.attackCd = 1.0;
          }
        }
        break;
      case 'recover':
        this.t -= dt;
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  doBrute(dt, d, p) {
    switch (this.state) {
      case 'idle': case 'chase':
        if (d > 50) this.stepTowards(p.x, p.y, this.def.speed, dt);
        if (d <= 64 && this.attackCd <= 0) { this.state = 'windup'; this.t = 0.7; }
        break;
      case 'windup':
        this.t -= dt;
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.t <= 0) {
          this.state = 'recover'; this.t = 0.9;
          this.attackCd = 1.6;
          Sfx.play('swingHeavy');
          Game.pulses.push(new Pulse({
            x: this.x + Math.cos(this.face) * 30,
            y: this.y + Math.sin(this.face) * 30,
            r: 55, delay: 0.02, dmg: this.def.dmg, from: 'enemy', color: '#c8a96e',
          }));
          Game.camera.shake = Math.min(Game.camera.shake + 4, 10);
        }
        break;
      case 'recover':
        this.t -= dt;
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  doShooter(dt, d, p) {
    const band = this.def.speed > 0;
    switch (this.state) {
      case 'idle': case 'chase': {
        if (band) {
          if (d < 130) this.stepTowards(this.x * 2 - p.x, this.y * 2 - p.y, this.def.speed, dt);
          else if (d > 280) this.stepTowards(p.x, p.y, this.def.speed, dt);
        }
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.attackCd <= 0 && d < this.def.aggro && Game.world.los(this.x, this.y, p.x, p.y)) {
          this.state = 'windup'; this.t = 0.45;
          this.burstLeft = this.def.burst || 1;
        }
        break;
      }
      case 'windup':
        this.t -= dt;
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.t <= 0) { this.state = 'shooting'; this.t = 0; }
        break;
      case 'shooting': {
        this.t -= dt;
        if (this.t <= 0 && this.burstLeft > 0) {
          this.burstLeft--;
          this.t = 0.18;
          Sfx.play('shoot');
          const a = U.angTo(this.x, this.y, p.x, p.y) + U.rand(-0.06, 0.06);
          const sp = this.def.projSpeed || 220;
          Game.projectiles.push(new Projectile({
            x: this.x + Math.cos(a) * (this.r + 4),
            y: this.y + Math.sin(a) * (this.r + 4),
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            dmg: this.def.dmg, from: 'enemy', color: this.def.tint,
            homing: this.def.homing ? 1.6 : 0, trail: !!this.def.homing,
          }));
        }
        if (this.burstLeft <= 0) {
          this.state = 'recover'; this.t = 0.5;
          this.attackCd = 1.7;
        }
        break;
      }
      case 'recover':
        this.t -= dt;
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  doAssassin(dt, d, p) {
    switch (this.state) {
      case 'idle': case 'chase': {
        // يدور حول اللاعب
        const orbitA = U.angTo(p.x, p.y, this.x, this.y) + dt * 1.6;
        const ox = p.x + Math.cos(orbitA) * 120;
        const oy = p.y + Math.sin(orbitA) * 120;
        this.stepTowards(ox, oy, this.def.speed * 0.8, dt);
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        this.alpha = U.lerp(this.alpha, 1, dt * 4);
        if (this.attackCd <= 0 && d < 200) { this.state = 'windup'; this.t = 0.32; }
        break;
      }
      case 'windup':
        this.t -= dt;
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.t <= 0) {
          this.state = 'strike'; this.t = 0.3;
          Sfx.play('swing');
          const v = U.norm(p.x - this.x, p.y - this.y);
          this.dashVx = v.x * 460; this.dashVy = v.y * 460;
        }
        break;
      case 'strike':
        this.t -= dt;
        Game.world.moveCircle(this, this.dashVx * dt, this.dashVy * dt);
        this.swipe(this.r + 22, Math.PI, this.def.dmg);
        if (this.t <= 0) {
          this.state = 'recover'; this.t = 0.7;
          this.attackCd = 1.9;
          this.alpha = 0.35;
        }
        break;
      case 'recover':
        this.t -= dt;
        this.alpha = U.lerp(this.alpha, 0.4, dt * 3);
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  doWisp(dt, d, p) {
    // انجراف جيبي + مقذوف متتبع بطيء
    const want = d > 200 ? 1 : (d < 140 ? -1 : 0);
    const v = U.norm(p.x - this.x, p.y - this.y);
    const side = Math.sin(this.bob * 0.7);
    Game.world.moveCircle(this,
      (v.x * want * this.def.speed + -v.y * side * 40) * dt,
      (v.y * want * this.def.speed + v.x * side * 40) * dt);
    this.face = U.angTo(this.x, this.y, p.x, p.y);
    if (this.attackCd <= 0 && Game.world.los(this.x, this.y, p.x, p.y)) {
      this.attackCd = 2.3;
      Sfx.play('shoot');
      const sp = this.def.projSpeed || 150;
      Game.projectiles.push(new Projectile({
        x: this.x, y: this.y,
        vx: v.x * sp, vy: v.y * sp,
        dmg: this.def.dmg, from: 'enemy', color: this.def.tint,
        homing: 1.2, trail: true, life: 4,
      }));
    }
  }

  doBlinker(dt, d, p) {
    switch (this.state) {
      case 'idle': case 'chase':
        if (this.attackCd <= 0) {
          // وميض قرب اللاعب
          const a = U.rand(0, Math.PI * 2);
          spawnBurst(this.x, this.y, { n: 10, color: this.def.tint, spMax: 110 });
          let nx = p.x + Math.cos(a) * 64;
          let ny = p.y + Math.sin(a) * 64;
          const fix = Game.world.collideCircle(nx, ny, this.r);
          this.x = fix.x; this.y = fix.y;
          Sfx.play('teleport');
          spawnBurst(this.x, this.y, { n: 10, color: this.def.tint, spMax: 110 });
          this.state = 'windup'; this.t = 0.34;
        } else {
          this.attackCd -= 0; // يُنقص أعلاه
          if (d > 60) this.stepTowards(p.x, p.y, this.def.speed * 0.5, dt);
        }
        break;
      case 'windup':
        this.t -= dt;
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.t <= 0) {
          Sfx.play('swing');
          this.swipe(this.r + 30, Math.PI * 1.1, this.def.dmg);
          this.state = 'recover'; this.t = 0.6;
          this.attackCd = 2.6;
        }
        break;
      case 'recover':
        this.t -= dt;
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  doGuard(dt, d, p) {
    switch (this.state) {
      case 'idle': case 'chase':
        if (d > 46) this.stepTowards(p.x, p.y, this.def.speed, dt);
        else this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (d <= 58 && this.attackCd <= 0) { this.state = 'windup'; this.t = 0.5; }
        break;
      case 'windup':
        this.t -= dt;
        this.face = U.angTo(this.x, this.y, p.x, p.y);
        if (this.t <= 0) {
          this.state = 'recover'; this.t = 0.6;
          this.attackCd = 1.4;
          Sfx.play('swingHeavy');
          this.swipe(this.r + 34, Math.PI * 0.8, this.def.dmg);
        }
        break;
      case 'recover':
        this.t -= dt;
        if (this.t <= 0) this.state = 'chase';
        break;
    }
  }

  /* ---------------- الرسم ---------------- */
  draw(ctx) {
    if (this.dead) return;
    const def = this.def;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob) * 1.5);
    ctx.globalAlpha = this.alpha;

    // ظل
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, this.r * 0.8, this.r * 0.9, this.r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // وهج التحذير قبل الهجوم
    if (this.state === 'windup') {
      ctx.globalAlpha = 0.5 + Math.sin(this.bob * 4) * 0.2;
      ctx.strokeStyle = '#ff7755';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = this.alpha;
    }

    const arch = def.arch;
    ctx.fillStyle = def.tint;
    if (arch === 'brute' || arch === 'guard') {
      // جسد عريض
      ctx.beginPath();
      ctx.arc(0, 0, this.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.arc(0, -this.r * 0.3, this.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      // ذراعان
      ctx.fillStyle = def.tint;
      ctx.beginPath();
      ctx.arc(Math.cos(this.face + 0.9) * this.r, Math.sin(this.face + 0.9) * this.r, this.r * 0.4, 0, Math.PI * 2);
      ctx.arc(Math.cos(this.face - 0.9) * this.r, Math.sin(this.face - 0.9) * this.r, this.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
      if (arch === 'guard' && this.broken <= 0) {
        // درع أمامي متوهج
        ctx.strokeStyle = '#ffe9a8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, this.r + 5, this.face - 0.85, this.face + 0.85);
        ctx.stroke();
      }
    } else if (arch === 'wisp') {
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, this.r + 6);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.4, def.tint);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (arch === 'shooter' && def.speed === 0) {
      // نبتة جذورها ثابتة
      ctx.beginPath();
      ctx.ellipse(0, 2, this.r, this.r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = def.tint;
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 6, 0);
        ctx.quadraticCurveTo(i * 10, -this.r - 6, i * 4, -this.r - 10);
        ctx.stroke();
      }
    } else if (arch === 'assassin') {
      // شكل انسيابي مثلثي
      ctx.beginPath();
      ctx.moveTo(Math.cos(this.face) * (this.r + 6), Math.sin(this.face) * (this.r + 6));
      ctx.lineTo(Math.cos(this.face + 2.5) * this.r, Math.sin(this.face + 2.5) * this.r);
      ctx.lineTo(Math.cos(this.face - 2.5) * this.r, Math.sin(this.face - 2.5) * this.r);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, this.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(0, this.r * 0.2, this.r * 0.7, 0, Math.PI);
      ctx.fill();
    }

    // عيون متوهجة
    const eyeC = this.aggro ? '#ff5544' : '#cfd8c8';
    ctx.fillStyle = eyeC;
    const ex = Math.cos(this.face) * this.r * 0.45;
    const ey = Math.sin(this.face) * this.r * 0.45;
    const px = -Math.sin(this.face) * 4, py = Math.cos(this.face) * 4;
    ctx.beginPath();
    ctx.arc(ex + px, ey + py - 3, 2.2, 0, Math.PI * 2);
    ctx.arc(ex - px, ey - py - 3, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // قيد الفخ
    if (this.snareT > 0) {
      ctx.strokeStyle = '#cfae62';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = this.bob * 1.5 + i * 2.1;
        ctx.beginPath();
        ctx.arc(0, 0, this.r + 3, a, a + 1.4);
        ctx.stroke();
      }
    }

    // شريط صحة صغير
    if (this.hp < this.maxHp && !this.clone) {
      ctx.globalAlpha = 0.85;
      const w = this.r * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-w / 2, -this.r - 10, w, 4);
      ctx.fillStyle = '#c83c3c';
      ctx.fillRect(-w / 2, -this.r - 10, w * U.clamp(this.hp / this.maxHp, 0, 1), 4);
    }
    ctx.restore();
  }
}
