'use strict';
/* ============================================================
   bosses.js : أسياد الظلال الستة — لكل واحد نمط قتال ونقطة ضعف
   روح الغابة      : سريع — تقيده الجذور والفخاخ
   جليد العاصفة    : درع صقيع — تذيبه النار
   حارس الأطلال    : درع سحري — يكسره السلاح الثقيل
   وحش المستنقع    : يلتئم في الظلمة — يبدده النور
   عاصفة الرمال    : دوامة لا تُجرح — تنكشف عند تجسدها
   الظل المتجول    : يتنقل ويستنسخ — تمسكه الفخاخ ويكشفه النور
   ============================================================ */

class BossBase {
  constructor(id, x, y) {
    this.id = id;
    this.def = DATA.bosses[id];
    this.name = this.def.name;
    this.x = x; this.y = y;
    this.hp = this.def.hp;
    this.maxHp = this.def.hp;
    this.r = 26;
    this.face = Math.PI / 2;
    this.state = 'intro';
    this.t = 1.2;
    this.dead = false;
    this.snareT = 0;
    this.flashT = 0;
    this.touchCd = 0;
    this.phase = 1;
    this.bob = 0;
  }

  distP() { return U.dist(this.x, this.y, Game.player.x, Game.player.y); }
  faceP() { this.face = U.angTo(this.x, this.y, Game.player.x, Game.player.y); }

  chase(dt, speed) {
    const p = Game.player;
    this.faceP();
    const v = U.norm(p.x - this.x, p.y - this.y);
    Game.world.moveCircle(this, v.x * speed * dt, v.y * speed * dt);
  }

  fireProj(a, speed, dmg, opts = {}) {
    Game.projectiles.push(new Projectile({
      x: this.x + Math.cos(a) * (this.r + 6),
      y: this.y + Math.sin(a) * (this.r + 6),
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      dmg, from: 'enemy',
      color: opts.color || '#cfd8ff',
      homing: opts.homing || 0,
      trail: opts.trail !== undefined ? opts.trail : true,
      life: opts.life || 4,
      r: opts.r || 6,
    }));
  }

  pulse(x, y, opts = {}) {
    Game.pulses.push(new Pulse({
      x, y, from: 'enemy',
      r: opts.r || 60, delay: opts.delay !== undefined ? opts.delay : 0.85,
      dmg: opts.dmg || 20, color: opts.color || '#ff7755',
      lingering: opts.lingering || 0, dps: opts.dps || 0,
    }));
  }

  contactDamage(dt, dmg, knock = 200) {
    this.touchCd -= dt;
    const p = Game.player;
    if (this.touchCd <= 0 && !p.dead && U.dist(this.x, this.y, p.x, p.y) < this.r + p.r - 2) {
      if (p.hurt(dmg, this, { knock })) this.touchCd = 0.7;
    }
  }

  /* يُعاد تعريفها في الزعماء */
  invulnerable() { return false; }
  damageMult(tags) { return 1; }
  onDamaged(info) {}
  snare(dur) { this.snareT = Math.max(this.snareT, 0.5); }

  hurt(info) {
    if (this.dead) return;
    if (this.invulnerable()) {
      addFloat(this.x, this.y - this.r - 10, 'لا يُجرح!', '#aab6c8');
      Sfx.play('hitBlock');
      return;
    }
    let amount = info.amount * this.damageMult(info.tags || []);
    if (this.snareT > 0) amount *= this.snareBonus || 1;
    amount = Math.max(1, Math.round(amount));
    this.hp -= amount;
    this.flashT = 0.1;
    Sfx.play('hit');
    spawnBurst(info.x !== undefined ? this.x : this.x, this.y, { n: 8, color: '#ff8866', spMax: 160 });
    addFloat(this.x, this.y - this.r - 12, String(amount), '#ffd9b0', 15);
    this.onDamaged(info);
    const frac = this.hp / this.maxHp;
    if (this.phase === 1 && frac < 0.55) { this.phase = 2; this.onPhase2(); }
    if (this.hp <= 0) this.die();
  }

  onPhase2() {
    Sfx.play('bossRoar');
    spawnBurst(this.x, this.y, { n: 30, color: '#ff5544', spMax: 240, life: 0.8 });
    Game.camera.shake = 10;
  }

  die() {
    this.dead = true;
    Sfx.play('bossDie');
    spawnBurst(this.x, this.y, { n: 60, color: '#ffe9a8', spMax: 320, life: 1.2, glow: true });
    Game.onBossDefeated(this.id);
  }

  updateBase(dt) {
    this.bob += dt * 5;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.state === 'intro') {
      this.t -= dt;
      if (this.t <= 0) { this.state = 'main'; this.t = 0.5; }
      return false;
    }
    if (this.snareT > 0) {
      this.snareT -= dt;
      return false;
    }
    return true;
  }

  drawSnare(ctx) {
    if (this.snareT <= 0) return;
    ctx.strokeStyle = '#cfae62';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = this.bob * 1.3 + i * 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 5, a, a + 1.2);
      ctx.stroke();
    }
  }

  drawShadow(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(0, this.r * 0.85, this.r * 1.05, this.r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ==================== روح الغابة ==================== */
class ForestSpirit extends BossBase {
  constructor(x, y) {
    super('forest_spirit', x, y);
    this.r = 24;
    this.speed = 205;
    this.snareBonus = 1.6;
    this.attackCd = 1.2;
    this.chargeT = 0;
    this.combo = 0;
    this.queuedCharges = 0;
  }

  snare(dur) {
    this.snareT = Math.max(this.snareT, dur);
    this.state = 'main';
    addFloat(this.x, this.y - this.r - 10, 'قُيِّد بالجذور!', '#9be07c', 15);
    Sfx.play('snare');
  }

  update(dt) {
    if (this.dead || !this.updateBase(dt)) return;
    const p = Game.player;
    const d = this.distP();
    this.attackCd -= dt;

    switch (this.state) {
      case 'main':
        if (d > 46) this.chase(dt, this.speed * (this.phase === 2 ? 1.15 : 1));
        if (this.attackCd <= 0) {
          if (d < 70) { this.state = 'combo'; this.combo = 3; this.t = 0.26; }
          else if (d < 190 && U.chance(0.45)) { this.state = 'whip_wind'; this.t = 0.5; }
          else { this.state = 'charge_wind'; this.t = 0.55; this.queuedCharges = this.phase === 2 ? 2 : 1; }
        }
        break;

      case 'combo':
        this.t -= dt;
        if (this.t <= 0) {
          this.faceP();
          Sfx.play('swing');
          const px = this.x + Math.cos(this.face) * this.r;
          const py = this.y + Math.sin(this.face) * this.r;
          spawnBurst(px, py, { n: 8, color: '#9be07c', ang: this.face, spread: 0.8, spMax: 180 });
          if (!p.dead && U.inArc(this.x, this.y, this.face, Math.PI * 0.9, this.r + 34, p.x, p.y, p.r)) {
            p.hurt(16, this, { knock: 190 });
          }
          this.combo--;
          this.t = 0.3;
          if (this.combo <= 0) { this.state = 'main'; this.attackCd = 1.4; }
        }
        break;

      case 'whip_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          // سوط أغصان: نبضات على خط نحو اللاعب
          for (let i = 1; i <= 3; i++) {
            this.pulse(this.x + Math.cos(this.face) * i * 62, this.y + Math.sin(this.face) * i * 62,
              { r: 38, delay: 0.45 + i * 0.1, dmg: 18, color: '#9be07c' });
          }
          this.state = 'main';
          this.attackCd = 1.7;
        }
        break;

      case 'charge_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          this.state = 'charging';
          this.chargeT = 0.85;
          Sfx.play('swingHeavy');
        }
        break;

      case 'charging': {
        this.chargeT -= dt;
        const ox = this.x, oy = this.y;
        Game.world.moveCircle(this, Math.cos(this.face) * 560 * dt, Math.sin(this.face) * 560 * dt);
        if (U.chance(0.6)) spawnBurst(this.x, this.y, { n: 2, color: '#9be07c', spMax: 60, life: 0.4 });
        this.contactDamage(dt, 24, 260);
        // اصطدام بجدار يوقفه
        const moved = U.dist(ox, oy, this.x, this.y);
        if (moved < 560 * dt * 0.35 && this.chargeT < 0.7) this.chargeT = 0;
        // *** نقطة الضعف: المرور فوق جذور متوهجة يقيده ***
        for (const root of Game.world.roots) {
          if (root.cd <= 0 && U.dist(this.x, this.y, root.x, root.y) < 30) {
            root.cd = 18;
            this.snare(2.8);
            this.chargeT = 0;
            this.queuedCharges = 0;
            spawnBurst(root.x, root.y, { n: 24, color: '#9be07c', spMax: 200, life: 0.8 });
            break;
          }
        }
        if (this.chargeT <= 0 && this.state === 'charging') {
          this.queuedCharges--;
          if (this.queuedCharges > 0) { this.state = 'charge_wind'; this.t = 0.4; }
          else { this.state = 'main'; this.attackCd = 1.6; }
        }
        break;
      }
    }
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob) * 2);
    this.drawShadow(ctx);
    const flash = this.flashT > 0;
    // جسد روح الغابة: كتلة أغصان
    ctx.fillStyle = flash ? '#ffffff' : '#2e5232';
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.fill();
    // أغصان شائكة
    ctx.strokeStyle = flash ? '#ffffff' : '#9be07c';
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + this.bob * 0.18;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * this.r * 0.5, Math.sin(a) * this.r * 0.5);
      ctx.lineTo(Math.cos(a) * (this.r + 9 + Math.sin(this.bob + i) * 3), Math.sin(a) * (this.r + 9 + Math.sin(this.bob + i) * 3));
      ctx.stroke();
    }
    // عينان
    ctx.fillStyle = '#d4ff7c';
    const ex = Math.cos(this.face) * 9, ey = Math.sin(this.face) * 9;
    ctx.beginPath();
    ctx.arc(ex - Math.sin(this.face) * 6, ey + Math.cos(this.face) * 6 - 4, 3.4, 0, Math.PI * 2);
    ctx.arc(ex + Math.sin(this.face) * 6, ey - Math.cos(this.face) * 6 - 4, 3.4, 0, Math.PI * 2);
    ctx.fill();
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* ==================== جليد العاصفة ==================== */
class StormIce extends BossBase {
  constructor(x, y) {
    super('storm_ice', x, y);
    this.r = 30;
    this.speed = 92;
    this.burnT = 0;
    this.attackCd = 1.5;
    this.blizzardT = 0;
  }

  damageMult(tags) {
    // *** نقطة الضعف: النار تذيب درع الصقيع ***
    if (tags.includes('fire')) return 1.6;
    return this.burnT > 0 ? 1.35 : 0.35;
  }

  onDamaged(info) {
    const tags = info.tags || [];
    if (tags.includes('fire')) {
      this.burnT = 8;
      this.blizzardT = 0;
      addFloat(this.x, this.y - this.r - 14, 'ذاب الدرع!', '#ffae5e', 16);
      spawnBurst(this.x, this.y, { n: 26, color: '#ffae5e', spMax: 220, life: 0.8 });
    }
  }

  update(dt) {
    if (this.dead || !this.updateBase(dt)) return;
    const p = Game.player;
    const d = this.distP();
    this.attackCd -= dt;
    if (this.burnT > 0) {
      this.burnT -= dt;
      if (U.chance(0.4)) spawnBurst(this.x + U.rand(-this.r, this.r), this.y + U.rand(-this.r, this.r), { n: 1, color: '#ffae5e', spMax: 50, life: 0.4 });
    }
    if (this.blizzardT > 0) {
      this.blizzardT -= dt;
      Game.blizzard = true;
    } else {
      Game.blizzard = false;
    }

    switch (this.state) {
      case 'main':
        if (d > 60) this.chase(dt, this.speed);
        this.contactDamage(dt, 18);
        if (this.attackCd <= 0) {
          const roll = Math.random();
          if (d < 110 && roll < 0.4) { this.state = 'nova_wind'; this.t = 0.7; }
          else if (roll < 0.6) { this.state = 'fan_wind'; this.t = 0.55; }
          else if (this.phase === 2 && this.blizzardT <= 0 && roll < 0.75 && this.burnT <= 0) {
            this.blizzardT = 8;
            this.attackCd = 2.2;
            addFloat(this.x, this.y - this.r - 14, 'عاصفة ثلجية!', '#bfe9ff', 15);
            Sfx.play('bossRoar');
          }
          else { this.state = 'rain_wind'; this.t = 0.6; }
        }
        break;

      case 'fan_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          Sfx.play('shoot');
          for (let v = 0; v < (this.phase === 2 ? 2 : 1); v++) {
            for (let i = -3; i <= 3; i++) {
              const a = this.face + i * 0.18 + v * 0.09;
              setTimeoutSafe(() => { if (!this.dead) this.fireProj(a, 250, 14, { color: '#bfe9ff' }); }, v * 0.25);
            }
          }
          this.state = 'main';
          this.attackCd = 1.8;
        }
        break;

      case 'nova_wind':
        this.t -= dt;
        if (this.t <= 0) {
          this.pulse(this.x, this.y, { r: 125, delay: 0.5, dmg: 24, color: '#bfe9ff' });
          this.state = 'main';
          this.attackCd = 2.0;
        }
        break;

      case 'rain_wind':
        this.t -= dt;
        if (this.t <= 0) {
          for (let i = 0; i < 5; i++) {
            this.pulse(p.x + U.rand(-90, 90), p.y + U.rand(-90, 90),
              { r: 42, delay: 0.8 + i * 0.14, dmg: 16, color: '#bfe9ff' });
          }
          this.state = 'main';
          this.attackCd = 2.3;
        }
        break;
    }
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob * 0.7) * 2);
    this.drawShadow(ctx);
    const flash = this.flashT > 0;
    // جسد جليدي ضخم
    ctx.fillStyle = flash ? '#ffffff' : '#3a5e80';
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.fill();
    // بلورات
    ctx.fillStyle = flash ? '#ffffff' : '#bfe9ff';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + 0.3;
      const len = this.r + 10 + Math.sin(this.bob + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.18) * this.r * 0.7, Math.sin(a - 0.18) * this.r * 0.7);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineTo(Math.cos(a + 0.18) * this.r * 0.7, Math.sin(a + 0.18) * this.r * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    // الدرع/الاحتراق
    if (this.burnT > 0) {
      ctx.strokeStyle = '#ffae5e';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.7 + Math.sin(this.bob * 5) * 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = 'rgba(191,233,255,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // عينان
    ctx.fillStyle = '#e8f6ff';
    ctx.beginPath();
    ctx.arc(Math.cos(this.face) * 10 - Math.sin(this.face) * 7, Math.sin(this.face) * 10 + Math.cos(this.face) * 7 - 4, 3.6, 0, Math.PI * 2);
    ctx.arc(Math.cos(this.face) * 10 + Math.sin(this.face) * 7, Math.sin(this.face) * 10 - Math.cos(this.face) * 7 - 4, 3.6, 0, Math.PI * 2);
    ctx.fill();
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* ==================== حارس الأطلال ==================== */
class RuinsGuardian extends BossBase {
  constructor(x, y) {
    super('ruins_guardian', x, y);
    this.r = 28;
    this.speed = 115;
    this.shieldMax = 220;
    this.shield = this.shieldMax;
    this.shieldRegenT = 0;
    this.stunnedT = 0;
    this.attackCd = 1.4;
    this.beamA = 0;
  }

  damageMult(tags) {
    if (this.stunnedT > 0) return 1.5;
    if (this.shield > 0) return tags.includes('heavy') ? 1 : 0.12;
    return 1;
  }

  hurt(info) {
    if (this.dead) return;
    // *** نقطة الضعف: السلاح الثقيل يكسر الدرع السحري ***
    if (this.shield > 0 && this.stunnedT <= 0) {
      const tags = info.tags || [];
      const toShield = tags.includes('heavy') ? info.amount * 1.4 : info.amount * 0.12;
      this.shield -= toShield;
      this.flashT = 0.1;
      Sfx.play(tags.includes('heavy') ? 'hit' : 'hitBlock');
      spawnBurst(this.x, this.y, { n: 6, color: '#e8d28a', spMax: 130 });
      addFloat(this.x, this.y - this.r - 12, tags.includes('heavy') ? String(Math.round(toShield)) : 'الدرع يصد!', '#e8d28a');
      if (this.shield <= 0) {
        this.shield = 0;
        this.stunnedT = 4;
        this.shieldRegenT = 12;
        addFloat(this.x, this.y - this.r - 16, 'تحطم الدرع!', '#ffd98a', 17);
        Sfx.play('bossRoar');
        spawnBurst(this.x, this.y, { n: 30, color: '#e8d28a', spMax: 260, life: 0.9 });
      }
      return;
    }
    super.hurt(info);
  }

  update(dt) {
    if (this.dead || !this.updateBase(dt)) return;
    const p = Game.player;
    const d = this.distP();
    this.attackCd -= dt;

    if (this.stunnedT > 0) {
      this.stunnedT -= dt;
      return;
    }
    if (this.shield <= 0) {
      this.shieldRegenT -= dt;
      if (this.shieldRegenT <= 0) {
        this.shield = this.shieldMax;
        addFloat(this.x, this.y - this.r - 14, 'عاد الدرع السحري', '#e8d28a');
        spawnBurst(this.x, this.y, { n: 16, color: '#e8d28a', spMax: 160 });
      }
    }

    switch (this.state) {
      case 'main': {
        // يحوم محافظًا على مسافة متوسطة
        this.faceP();
        const v = U.norm(p.x - this.x, p.y - this.y);
        const want = d > 240 ? 1 : (d < 150 ? -0.8 : 0);
        const side = Math.sin(this.bob * 0.5) * 0.7;
        Game.world.moveCircle(this,
          (v.x * want * this.speed - v.y * side * this.speed * 0.6) * dt,
          (v.y * want * this.speed + v.x * side * this.speed * 0.6) * dt);
        if (this.attackCd <= 0) {
          const roll = Math.random();
          if (d < 110 && roll < 0.35) { this.blink(); this.attackCd = 0.8; }
          else if (roll < 0.5) { this.state = 'orbs'; this.t = 0.55; }
          else if (roll < 0.75) { this.state = 'beam_wind'; this.t = 0.7; }
          else { this.state = 'mines'; this.t = 0.5; }
        }
        break;
      }

      case 'orbs':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          Sfx.play('spell');
          for (let i = -1; i <= 1; i++) {
            this.fireProj(this.face + i * 0.5, 170, 15, { homing: 1.8, color: '#e8d28a', r: 7 });
          }
          this.state = 'main';
          this.attackCd = this.phase === 2 ? 1.5 : 2.0;
        }
        break;

      case 'beam_wind':
        this.t -= dt;
        this.faceP();
        this.beamA = this.face;
        if (this.t <= 0) { this.state = 'beam'; this.t = 1.6; }
        break;

      case 'beam': {
        // شعاع يكتسح بقوس: نبضات متتابعة على خط دوار
        this.t -= dt;
        this.beamA += dt * (this.phase === 2 ? 1.7 : 1.3);
        if (!this.beamTick || this.beamTick <= 0) {
          this.beamTick = 0.12;
          for (let i = 1; i <= 4; i++) {
            this.pulse(this.x + Math.cos(this.beamA) * i * 55, this.y + Math.sin(this.beamA) * i * 55,
              { r: 30, delay: 0.22, dmg: 14, color: '#e8d28a' });
          }
        }
        this.beamTick -= dt;
        if (this.t <= 0) { this.state = 'main'; this.attackCd = 2.2; }
        break;
      }

      case 'mines':
        this.t -= dt;
        if (this.t <= 0) {
          for (let i = 0; i < (this.phase === 2 ? 6 : 4); i++) {
            this.pulse(p.x + U.rand(-130, 130), p.y + U.rand(-130, 130),
              { r: 46, delay: 1.2, dmg: 20, color: '#caa5ff' });
          }
          this.state = 'main';
          this.attackCd = 2.4;
        }
        break;
    }
  }

  blink() {
    spawnBurst(this.x, this.y, { n: 14, color: '#e8d28a', spMax: 140 });
    Sfx.play('teleport');
    const p = Game.player;
    const a = U.rand(0, Math.PI * 2);
    const fix = Game.world.collideCircle(p.x + Math.cos(a) * 200, p.y + Math.sin(a) * 200, this.r);
    this.x = fix.x; this.y = fix.y;
    spawnBurst(this.x, this.y, { n: 14, color: '#e8d28a', spMax: 140 });
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob * 0.8) * 3);
    this.drawShadow(ctx);
    const flash = this.flashT > 0;
    const stunned = this.stunnedT > 0;
    // رداء حجري عائم
    ctx.fillStyle = flash ? '#ffffff' : (stunned ? '#6e5f3a' : '#4a4030');
    ctx.beginPath();
    ctx.moveTo(0, -this.r - 8);
    ctx.lineTo(this.r * 0.9, this.r * 0.6);
    ctx.lineTo(-this.r * 0.9, this.r * 0.6);
    ctx.closePath();
    ctx.fill();
    // رأس/قناع
    ctx.fillStyle = flash ? '#ffffff' : '#e8d28a';
    ctx.beginPath();
    ctx.arc(0, -this.r * 0.45, 9, 0, Math.PI * 2);
    ctx.fill();
    // أحجار رونية تدور
    ctx.fillStyle = '#caa5ff';
    for (let i = 0; i < 3; i++) {
      const a = this.bob * 1.4 + i * 2.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (this.r + 14), Math.sin(a) * (this.r + 14) * 0.5 - 6, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // الدرع السحري
    if (this.shield > 0 && !stunned) {
      ctx.globalAlpha = 0.45 + Math.sin(this.bob * 2) * 0.12;
      ctx.strokeStyle = '#e8d28a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -2, this.r + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (stunned) {
      ctx.fillStyle = '#ffd98a';
      for (let i = 0; i < 3; i++) {
        const a = this.bob * 3 + i * 2.1;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, -this.r - 14 + Math.sin(a) * 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* ==================== وحش المستنقع ==================== */
class SwampBeast extends BossBase {
  constructor(x, y) {
    super('swamp_beast', x, y);
    this.r = 34;
    this.speed = 62;
    this.shroudOffT = 0;
    this.attackCd = 1.6;
    this.submergeT = 0;
  }

  get shrouded() { return this.shroudOffT <= 0; }

  invulnerable() { return this.state === 'submerged'; }

  damageMult(tags) {
    return this.shrouded ? 0.45 : 1;
  }

  onDamaged(info) {
    const tags = info.tags || [];
    // *** نقطة الضعف: النور يبدد الغلالة ***
    if (tags.includes('light')) {
      if (this.shrouded) {
        addFloat(this.x, this.y - this.r - 16, 'انقشعت الغلالة!', '#ffe9a8', 16);
        spawnBurst(this.x, this.y, { n: 26, color: '#ffe9a8', spMax: 220, life: 0.8 });
        Sfx.play('spell');
      }
      this.shroudOffT = 9;
    }
  }

  update(dt) {
    if (this.dead || !this.updateBase(dt)) return;
    const p = Game.player;
    const d = this.distP();
    this.attackCd -= dt;
    if (this.shroudOffT > 0) this.shroudOffT -= dt;
    // يلتئم في الظلمة
    if (this.shrouded && this.state !== 'submerged') {
      this.hp = Math.min(this.maxHp, this.hp + 7 * dt);
    }

    switch (this.state) {
      case 'main':
        if (d > 56) this.chase(dt, this.speed * (this.shrouded ? 1 : 0.8));
        this.contactDamage(dt, 20);
        if (this.attackCd <= 0) {
          const roll = Math.random();
          if (d < 95 && roll < 0.45) { this.state = 'slam_wind'; this.t = 0.65; }
          else if (roll < 0.75) { this.state = 'spit_wind'; this.t = 0.6; }
          else { this.state = 'submerged'; this.submergeT = 4.2; Sfx.play('teleport'); spawnBurst(this.x, this.y, { n: 22, color: '#3d5230', spMax: 190 }); }
        }
        break;

      case 'slam_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          Sfx.play('swingHeavy');
          this.pulse(this.x + Math.cos(this.face) * 36, this.y + Math.sin(this.face) * 36,
            { r: this.phase === 2 ? 78 : 62, delay: 0.05, dmg: 28, color: '#9ab86a' });
          Game.camera.shake = 8;
          this.state = 'main';
          this.attackCd = 1.8;
        }
        break;

      case 'spit_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          const n = this.phase === 2 ? 5 : 3;
          for (let i = 0; i < n; i++) {
            const tx = p.x + U.rand(-70, 70), ty = p.y + U.rand(-70, 70);
            // بِرك سامة باقية
            this.pulse(tx, ty, { r: 42, delay: 0.9 + i * 0.12, dmg: 12, color: '#7ca648', lingering: 4, dps: 9 });
          }
          Sfx.play('shoot');
          this.state = 'main';
          this.attackCd = 2.4;
        }
        break;

      case 'submerged': {
        this.submergeT -= dt;
        // يزحف تحت الوحل نحو اللاعب
        const v = U.norm(p.x - this.x, p.y - this.y);
        Game.world.moveCircle(this, v.x * 150 * dt, v.y * 150 * dt);
        if (U.chance(0.5)) spawnBurst(this.x, this.y, { n: 2, color: '#3d5230', spMax: 40, life: 0.5 });
        if (this.submergeT <= 0) {
          this.state = 'main';
          this.attackCd = 1.6;
          this.pulse(this.x, this.y, { r: 80, delay: 0.45, dmg: 26, color: '#9ab86a' });
          Sfx.play('bossRoar');
        }
        break;
      }
    }
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob * 0.6) * 2);
    if (this.state === 'submerged') {
      // تموجات فقط
      ctx.strokeStyle = 'rgba(154,184,106,0.6)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, 16 + ((this.bob * 30 + i * 20) % 40), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    this.drawShadow(ctx);
    const flash = this.flashT > 0;
    // جسد ضخم متوحل
    ctx.fillStyle = flash ? '#ffffff' : '#3d5230';
    ctx.beginPath();
    ctx.ellipse(0, 0, this.r * 1.1, this.r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    // طحالب متدلية
    ctx.strokeStyle = flash ? '#ffffff' : '#7ca648';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * this.r * 0.8, Math.sin(a) * this.r * 0.8);
      ctx.quadraticCurveTo(Math.cos(a) * (this.r + 8), Math.sin(a) * (this.r + 8) + 6, Math.cos(a) * (this.r + 4), Math.sin(a) * (this.r + 4) + 12);
      ctx.stroke();
    }
    // الغلالة المظلمة
    if (this.shrouded) {
      ctx.globalAlpha = 0.5 + Math.sin(this.bob * 1.5) * 0.15;
      ctx.fillStyle = '#0a0f0a';
      ctx.beginPath();
      ctx.arc(0, 0, this.r + 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // عيون كثيرة
    ctx.fillStyle = this.shrouded ? '#d4ff7c' : '#ffe9a8';
    for (let i = 0; i < 4; i++) {
      const a = this.face + (i - 1.5) * 0.4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 14, Math.sin(a) * 14 - 6, i % 2 ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* ==================== عاصفة الرمال ==================== */
class SandStorm extends BossBase {
  constructor(x, y) {
    super('sand_storm', x, y);
    this.r = 26;
    this.state = 'intro';
    this.whirlT = 8;
    this.coreT = 0;
    this.coreHits = 0;
    this.bladeCd = 2.0;
    this.vulnT = 0;
  }

  invulnerable() {
    // *** نقطة الضعف: لا تُجرح إلا متجسدةً أو لحظة انكشاف قلبها ***
    return this.state === 'whirl' && this.coreT <= 0;
  }

  damageMult(tags) {
    if (this.state === 'vulnerable') return tags.includes('direct') ? 1.7 : 1.5;
    return 1;
  }

  onDamaged(info) {
    if (this.state === 'vulnerable') {
      this.vulnT = Math.min(this.vulnT + 0.2, 6.5);
    } else if (this.state === 'whirl' && this.coreT > 0) {
      this.coreHits++;
      addFloat(this.x, this.y - this.r - 12, 'أصبت القلب!', '#ffce7a', 15);
      if (this.coreHits >= 2) {
        this.coreHits = 0;
        this.materialize();
      }
    }
  }

  materialize() {
    this.state = 'vulnerable';
    this.vulnT = 4.5;
    this.coreT = 0;
    addFloat(this.x, this.y - this.r - 16, 'تجسّدت!', '#ffce7a', 17);
    Sfx.play('bossRoar');
    spawnBurst(this.x, this.y, { n: 30, color: '#ffce7a', spMax: 240, life: 0.8 });
  }

  update(dt) {
    if (this.dead) return;
    this.bob += dt * 5;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.state === 'intro') {
      this.t -= dt;
      if (this.t <= 0) { this.state = 'whirl'; this.whirlT = this.phase === 2 ? 7 : 9; }
      return;
    }
    if (this.snareT > 0) { this.snareT -= dt; return; }
    const p = Game.player;
    const d = this.distP();

    if (this.state === 'whirl') {
      this.whirlT -= dt;
      this.coreT -= dt;
      this.bladeCd -= dt;
      this.chase(dt, this.phase === 2 ? 260 : 225);
      this.contactDamage(dt, 13, 230);
      // رمال متناثرة
      if (U.chance(0.7)) spawnBurst(this.x + U.rand(-20, 20), this.y + U.rand(-20, 20), { n: 1, color: '#e8c27a', spMax: 90, life: 0.35 });
      if (this.bladeCd <= 0) {
        this.bladeCd = this.phase === 2 ? 1.7 : 2.2;
        this.coreT = 1.2; // القلب ينكشف أثناء الرمي
        this.coreHits = 0;
        Sfx.play('shoot');
        const base = U.angTo(this.x, this.y, p.x, p.y);
        const n = this.phase === 2 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          this.fireProj(base + (i - (n - 1) / 2) * 0.22, 290, 13, { color: '#e8c27a', trail: false });
        }
      }
      if (this.whirlT <= 0) this.materialize();
    } else if (this.state === 'vulnerable') {
      this.vulnT -= dt;
      this.faceP();
      // رقصة نصال أثناء التجسد
      this.bladeCd -= dt;
      if (this.bladeCd <= 0) {
        this.bladeCd = 1.5;
        Sfx.play('swing');
        for (let i = 0; i < 8; i++) {
          this.fireProj(i * Math.PI / 4 + this.bob, 200, 12, { color: '#ffce7a', trail: false });
        }
      }
      if (d > 70) this.chase(dt, 70);
      if (this.vulnT <= 0) {
        this.state = 'whirl';
        this.whirlT = this.phase === 2 ? 7 : 9;
        addFloat(this.x, this.y - this.r - 14, 'عادت الدوامة!', '#e8c27a');
        spawnBurst(this.x, this.y, { n: 20, color: '#e8c27a', spMax: 200 });
      }
    }
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    const flash = this.flashT > 0;
    if (this.state === 'whirl' || this.state === 'intro') {
      // دوامة رملية
      for (let i = 0; i < 3; i++) {
        const rr = this.r + 6 - i * 7;
        ctx.strokeStyle = flash ? '#ffffff' : `rgba(232,194,122,${0.5 + i * 0.18})`;
        ctx.lineWidth = 5 - i;
        const a0 = this.bob * (3 + i) + i * 2;
        ctx.beginPath();
        ctx.arc(0, -i * 4, rr, a0, a0 + 4.2);
        ctx.stroke();
      }
      // القلب المكشوف
      if (this.coreT > 0) {
        ctx.fillStyle = '#ff8a4a';
        ctx.globalAlpha = 0.7 + Math.sin(this.bob * 6) * 0.3;
        ctx.beginPath();
        ctx.arc(0, -4, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      this.drawShadow(ctx);
      // متجسدة: راقصة رملية نحيلة
      ctx.fillStyle = flash ? '#ffffff' : '#c89a52';
      ctx.beginPath();
      ctx.ellipse(0, 0, this.r * 0.62, this.r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#e8c27a';
      ctx.beginPath();
      ctx.arc(0, -this.r * 0.8, 10, 0, Math.PI * 2);
      ctx.fill();
      // وشاحان يدوران
      ctx.strokeStyle = 'rgba(232,194,122,0.7)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        const a = this.bob * 2 + i * Math.PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 8, -this.r * 0.4);
        ctx.quadraticCurveTo(Math.cos(a) * 30, Math.sin(a) * 18, Math.cos(a) * 38, Math.sin(a) * 26 + 8);
        ctx.stroke();
      }
      // عينان
      ctx.fillStyle = '#fff3d8';
      ctx.beginPath();
      ctx.arc(-4, -this.r * 0.82, 2.4, 0, Math.PI * 2);
      ctx.arc(4, -this.r * 0.82, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* ==================== الظل المتجول ==================== */
class WanderingShadow extends BossBase {
  constructor(x, y) {
    super('wandering_shadow', x, y);
    this.r = 24;
    this.speed = 190;
    this.snareBonus = 1.7;
    this.blinkCd = 2.4;
    this.attackCd = 0.8;
    this.clonesAlive = 0;
    this.cloneCd = 6;
  }

  snare(dur) {
    // *** نقطة الضعف: الفخاخ تمسك به وتكشف حقيقته ***
    this.snareT = Math.max(this.snareT, dur);
    addFloat(this.x, this.y - this.r - 14, 'أمسكه الفخ — انكشف!', '#cfae62', 16);
    Sfx.play('snare');
    this.killClones();
  }

  damageMult(tags) {
    let m = 1;
    if (tags.includes('light')) m *= 1.3;
    return m;
  }

  onDamaged(info) {
    if ((info.tags || []).includes('light') && U.chance(0.4)) {
      this.killClones();
    }
  }

  killClones() {
    for (const e of Game.enemies) {
      if (e.type === 'shade_clone' && !e.dead) e.poof();
    }
    this.clonesAlive = 0;
  }

  update(dt) {
    if (this.dead || !this.updateBase(dt)) return;
    const p = Game.player;
    const d = this.distP();
    this.attackCd -= dt;
    this.blinkCd -= dt;
    this.cloneCd -= dt;

    // عتمة الساحة تشتد في الطور الثاني
    Game.bossDark = this.phase === 2 ? 0.22 : 0.1;

    if (this.blinkCd <= 0) {
      this.blinkCd = this.hp / this.maxHp < 0.35 ? 1.6 : 2.4;
      spawnBurst(this.x, this.y, { n: 14, color: '#8f6fd9', spMax: 150 });
      Sfx.play('teleport');
      const a = U.angTo(p.x, p.y, this.x, this.y) + U.rand(-1.4, 1.4);
      const fix = Game.world.collideCircle(p.x + Math.cos(a) * U.rand(70, 110), p.y + Math.sin(a) * U.rand(70, 110), this.r);
      this.x = fix.x; this.y = fix.y;
      spawnBurst(this.x, this.y, { n: 14, color: '#8f6fd9', spMax: 150 });
      this.attackCd = Math.min(this.attackCd, 0.25);
    }

    if (this.phase === 2 && this.cloneCd <= 0 && this.clonesAlive <= 0) {
      this.cloneCd = 11;
      this.clonesAlive = 2;
      for (let i = 0; i < 2; i++) {
        const c = new Enemy('shade_clone', this.x + U.rand(-50, 50), this.y + U.rand(-50, 50));
        c.aggro = true; c.clonesSpawned = true;
        Game.enemies.push(c);
      }
      addFloat(this.x, this.y - this.r - 14, 'أوهامٌ تتكاثر…', '#b18cff');
    }

    switch (this.state) {
      case 'main':
        if (d > 52) this.chase(dt, this.speed);
        if (this.attackCd <= 0) {
          if (d < 80) { this.state = 'combo'; this.combo = this.phase === 2 ? 3 : 2; this.t = 0.24; }
          else { this.state = 'fan_wind'; this.t = 0.45; }
        }
        break;

      case 'combo':
        this.t -= dt;
        if (this.t <= 0) {
          this.faceP();
          Sfx.play('swing');
          const px = this.x + Math.cos(this.face) * this.r;
          const py = this.y + Math.sin(this.face) * this.r;
          spawnBurst(px, py, { n: 8, color: '#8f6fd9', ang: this.face, spread: 0.7, spMax: 190 });
          if (!p.dead && U.inArc(this.x, this.y, this.face, Math.PI, this.r + 36, p.x, p.y, p.r)) {
            p.hurt(20, this, { knock: 200 });
          }
          this.combo--;
          this.t = 0.26;
          if (this.combo <= 0) { this.state = 'main'; this.attackCd = 1.2; }
        }
        break;

      case 'fan_wind':
        this.t -= dt;
        this.faceP();
        if (this.t <= 0) {
          Sfx.play('shoot');
          for (let i = -2; i <= 2; i++) {
            this.fireProj(this.face + i * 0.22, 260, 15, { color: '#b18cff' });
          }
          this.state = 'main';
          this.attackCd = 1.5;
        }
        break;
    }
  }

  die() {
    Game.bossDark = 0;
    this.killClones();
    super.die();
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob) * 2);
    this.drawShadow(ctx);
    const flash = this.flashT > 0;
    // عباءة ظل
    ctx.fillStyle = flash ? '#ffffff' : '#1a1426';
    ctx.beginPath();
    ctx.moveTo(0, -this.r - 10);
    ctx.quadraticCurveTo(this.r + 8, -4, this.r * 0.7, this.r);
    ctx.quadraticCurveTo(0, this.r * 0.5, -this.r * 0.7, this.r);
    ctx.quadraticCurveTo(-this.r - 8, -4, 0, -this.r - 10);
    ctx.fill();
    // حواف بنفسجية متوهجة
    ctx.strokeStyle = flash ? '#ffffff' : '#8f6fd9';
    ctx.lineWidth = 2;
    ctx.stroke();
    // عينان بيضاوان باردتان
    ctx.fillStyle = '#e8e0ff';
    ctx.beginPath();
    ctx.arc(-5, -this.r * 0.45, 3, 0, Math.PI * 2);
    ctx.arc(5, -this.r * 0.45, 3, 0, Math.PI * 2);
    ctx.fill();
    // دخان ظل
    if (U.chance(0.4)) {
      spawnBurst(this.x + U.rand(-10, 10), this.y + U.rand(-6, 10), { n: 1, color: '#3d2f5e', spMax: 26, life: 0.6, size: 3.5 });
    }
    this.drawSnare(ctx);
    ctx.restore();
  }
}

/* مهلة آمنة مبنية على إطار اللعبة (لا setTimeout حقيقي) */
const _timers = [];
function setTimeoutSafe(fn, delay) {
  _timers.push({ fn, t: delay });
}
function updateTimers(dt) {
  for (let i = _timers.length - 1; i >= 0; i--) {
    _timers[i].t -= dt;
    if (_timers[i].t <= 0) {
      const fn = _timers[i].fn;
      _timers.splice(i, 1);
      fn();
    }
  }
}
function clearTimersSafe() { _timers.length = 0; }

function createBoss(id, x, y) {
  switch (id) {
    case 'forest_spirit':    return new ForestSpirit(x, y);
    case 'storm_ice':        return new StormIce(x, y);
    case 'ruins_guardian':   return new RuinsGuardian(x, y);
    case 'swamp_beast':      return new SwampBeast(x, y);
    case 'sand_storm':       return new SandStorm(x, y);
    case 'wandering_shadow': return new WanderingShadow(x, y);
  }
  return null;
}
