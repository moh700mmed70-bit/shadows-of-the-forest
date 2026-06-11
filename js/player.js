'use strict';
/* ============================================================
   player.js : الحارس — حركة، قتال، تحمل، قوارير، أدوات وقدرات
   ============================================================ */

class Player {
  constructor() {
    const P = DATA.player;
    this.stats = { ...P.baseStats };
    this.level = 1;
    this.souls = 0;
    this.x = 100; this.y = 100;
    this.r = 11;
    this.face = { x: 1, y: 0 };
    this.state = 'free';     // free / roll / attack / dead
    this.t = 0;
    this.hp = this.maxHp();
    this.st = this.maxSt();
    this.stDelay = 0;
    this.iframes = 0;
    this.hurtCd = 0;
    this.flasks = P.flasksStart;
    this.flasksMax = P.flasksStart;
    this.weapons = ['guard_sword'];
    this.weapon = 'guard_sword';
    this.tools = { trap: 0, bomb: 0 };
    this.spells = [];        // monk_buff / light_spell / heal_spell
    this.toolIdx = 0;
    this.cds = { monk_buff: 0, light_spell: 0, heal_spell: 0 };
    this.buffT = 0;          // سحر الراهب
    this.regenT = 0;         // الشفاء
    this.mysticPower = false;
    this.chillT = 0;
    this.attackDir = 0;
    this.attackKind = 'light';
    this.attackDone = false;
    this.combo = 0;
    this.comboWindow = 0;
    this.flaskT = 0;
    this.dead = false;
    this.walkAnim = 0;
    this.activeTraps = [];
    this.kills = 0;
  }

  maxHp() { return DATA.player.hpBase + DATA.player.hpPerVit * this.stats.vit; }
  maxSt() { return DATA.player.stamBase + DATA.player.stamPerEnd * this.stats.end; }
  dmgMult() {
    let m = 1 + DATA.player.dmgPerStr * (this.stats.str - 5);
    if (this.buffT > 0) m *= 1.35;
    if (this.mysticPower) m *= 1.12;
    return m;
  }
  magMult() { return 1 + DATA.player.magPerPoint * (this.stats.mag - 5); }
  weaponDef() { return DATA.weapons[this.weapon]; }

  gainSouls(n) {
    this.souls += n;
    if (n >= 100) Sfx.play('souls');
  }

  /* بركة الحارس: استعادة صحة عند القتل */
  onKillHeal() {
    this.kills++;
    const heal = 4 + this.maxHp() * 0.015;
    this.hp = Math.min(this.maxHp(), this.hp + heal);
    spawnBurst(this.x, this.y, { n: 5, color: '#bfe8c8', spMax: 60, life: 0.5, glow: true });
  }

  /* قائمة الأدوات المتاحة للتدوير */
  toolList() {
    const list = [];
    if (this.tools.trap > 0 || Game.flags.npc.hunterMet) list.push('trap');
    if (this.tools.bomb > 0) list.push('bomb');
    for (const s of this.spells) list.push(s);
    return list;
  }

  currentTool() {
    const list = this.toolList();
    if (list.length === 0) return null;
    this.toolIdx = ((this.toolIdx % list.length) + list.length) % list.length;
    return list[this.toolIdx];
  }

  useStamina(n) {
    this.st = Math.max(0, this.st - n);
    this.stDelay = 0.5;
  }

  aimAngle() {
    // الفأرة إن كانت حديثة الاستخدام، وإلا اتجاه الحركة
    if (!Input.touchMode && Input.mouse.moved < 2.5) {
      const wx = Input.mouse.x + Game.camera.x;
      const wy = Input.mouse.y + Game.camera.y;
      return Math.atan2(wy - this.y, wx - this.x);
    }
    return Math.atan2(this.face.y, this.face.x);
  }

  update(dt) {
    if (this.dead) return;
    const W = Game.world;
    if (this.iframes > 0) this.iframes -= dt;
    if (this.hurtCd > 0) this.hurtCd -= dt;
    if (this.chillT > 0) this.chillT -= dt;
    if (this.buffT > 0) this.buffT -= dt;
    if (this.comboWindow > 0) this.comboWindow -= dt;
    for (const k of Object.keys(this.cds)) if (this.cds[k] > 0) this.cds[k] -= dt;
    if (this.regenT > 0) {
      this.regenT -= dt;
      this.hp = Math.min(this.maxHp(), this.hp + this.maxHp() * 0.04 * dt);
      if (U.chance(0.25)) spawnBurst(this.x, this.y - 8, { n: 1, color: '#bfe8c8', spMax: 30, life: 0.5 });
    }

    // الخطر الأرضي
    const hazard = W.hazardAt(this.x, this.y);
    let speedMult = 1;
    let stRegenMult = 1;
    if (hazard === 'swamp') { speedMult = 0.55; stRegenMult = 0.4; }
    else if (hazard === 'quicksand') { speedMult = 0.5; }
    else if (hazard === 'freeze' || hazard === 'water') {
      speedMult = 0.55;
      if (hazard === 'freeze' && this.state !== 'roll') {
        this.hp -= 7 * dt;
        if (U.chance(0.2)) spawnBurst(this.x, this.y, { n: 1, color: '#bfe9ff', spMax: 30 });
        if (this.hp <= 0) { this.die(); return; }
      }
    }
    if (this.chillT > 0) speedMult *= 0.7;
    if (Game.blizzard) { speedMult *= 0.75; stRegenMult *= 0.7; }

    // تجدد التحمل
    if (this.stDelay > 0) this.stDelay -= dt;
    else if (this.state !== 'roll' && this.state !== 'attack') {
      this.st = Math.min(this.maxSt(), this.st + 38 * stRegenMult * dt);
    }

    switch (this.state) {
      case 'free': this.updateFree(dt, speedMult); break;
      case 'roll': this.updateRoll(dt); break;
      case 'attack': this.updateAttack(dt); break;
      case 'flask': {
        this.flaskT -= dt;
        const ax = Input.axis();
        if (ax.x || ax.y) { // يمكن المشي ببطء أثناء الشرب
          W.moveCircle(this, ax.x * 60 * speedMult * dt, ax.y * 60 * speedMult * dt);
        }
        if (this.flaskT <= 0) {
          this.state = 'free';
          this.hp = Math.min(this.maxHp(), this.hp + this.maxHp() * DATA.player.flaskHeal);
          Sfx.play('flask');
          spawnBurst(this.x, this.y, { n: 14, color: '#ffe9a8', spMax: 80, life: 0.7, glow: true });
        }
        break;
      }
    }
  }

  updateFree(dt, speedMult) {
    const W = Game.world;
    const ax = Input.axis();
    const sp = DATA.player.walkSpeed * speedMult;

    // رياح الصحراء تدفع
    let wx = 0, wy = 0;
    if (Game.windForce) { wx = Game.windForce.x; wy = Game.windForce.y; }

    if (ax.x || ax.y) {
      this.face = { x: ax.x || this.face.x * 0.0001, y: ax.y };
      const n = U.norm(this.face.x, this.face.y);
      this.face = n;
      this.walkAnim += dt * 9;
    }
    const slippery = W.zone.slippery && W.atPx(this.x, this.y) === '-';
    if (slippery) {
      // انزلاق: تسارع بدل سرعة مباشرة
      this.slideVx = (this.slideVx || 0) + ax.x * 480 * dt;
      this.slideVy = (this.slideVy || 0) + ax.y * 480 * dt;
      const cap = sp * 1.25;
      const l = Math.hypot(this.slideVx, this.slideVy);
      if (l > cap) { this.slideVx *= cap / l; this.slideVy *= cap / l; }
      W.moveCircle(this, (this.slideVx + wx) * dt, (this.slideVy + wy) * dt);
    } else {
      this.slideVx = (this.slideVx || 0) * (1 - 8 * dt);
      this.slideVy = (this.slideVy || 0) * (1 - 8 * dt);
      W.moveCircle(this, (ax.x * sp + wx) * dt, (ax.y * sp + wy) * dt);
    }

    // أفعال
    if (Input.pressed('roll') && this.st >= DATA.player.rollCost && (ax.x || ax.y)) {
      this.state = 'roll';
      this.t = DATA.player.rollTime;
      this.useStamina(DATA.player.rollCost);
      this.iframes = 0.32;
      Sfx.play('roll');
      this.rollDir = U.norm(ax.x, ax.y);
      return;
    }
    const w = this.weaponDef();
    if (Input.pressed('light') && this.st >= w.stamina) {
      this.startAttack('light');
      return;
    }
    if (Input.pressed('heavy') && this.st >= w.stamina * 1.8) {
      this.startAttack('heavy');
      return;
    }
    if (Input.pressed('flask')) {
      if (this.flasks > 0 && this.hp < this.maxHp()) {
        this.flasks--;
        this.state = 'flask';
        this.flaskT = 0.85;
      } else {
        Sfx.play('deny');
      }
      return;
    }
    if (Input.pressed('cycle')) {
      const list = this.toolList();
      if (list.length > 0) { this.toolIdx = (this.toolIdx + 1) % list.length; Sfx.play('ui'); }
    }
    if (Input.pressed('tool')) this.useTool();
    if (Input.pressed('weaponCycle') && this.weapons.length > 1) {
      const i = this.weapons.indexOf(this.weapon);
      this.weapon = this.weapons[(i + 1) % this.weapons.length];
      Sfx.play('ui');
      Game.toast(DATA.weapons[this.weapon].name);
    }
    for (let i = 1; i <= 4; i++) {
      if (Input.pressed('w' + i) && this.weapons[i - 1]) {
        this.weapon = this.weapons[i - 1];
        Sfx.play('ui');
        Game.toast(DATA.weapons[this.weapon].name);
      }
    }
  }

  updateRoll(dt) {
    this.t -= dt;
    Game.world.moveCircle(this,
      this.rollDir.x * DATA.player.rollSpeed * dt,
      this.rollDir.y * DATA.player.rollSpeed * dt);
    if (U.chance(0.4)) spawnBurst(this.x, this.y + 6, { n: 1, color: 'rgba(200,200,200,0.5)', spMax: 30, life: 0.3 });
    if (this.t <= 0) this.state = 'free';
  }

  startAttack(kind) {
    const w = this.weaponDef();
    this.state = 'attack';
    this.attackKind = kind;
    this.attackDone = false;
    this.attackDir = this.aimAngle();
    this.face = { x: Math.cos(this.attackDir), y: Math.sin(this.attackDir) };

    if (w.tags.includes('ranged')) {
      this.t = w.speed;
      this.useStamina(w.stamina * (kind === 'heavy' ? 1.4 : 1));
      return;
    }
    if (kind === 'heavy') {
      this.t = w.speed * 2.0;
      this.useStamina(w.stamina * 1.8);
      Sfx.play('swingHeavy');
    } else {
      // كومبو: الضربة الثالثة أقوى
      if (this.comboWindow > 0) this.combo = (this.combo + 1) % 3;
      else this.combo = 0;
      this.t = w.speed;
      this.useStamina(w.stamina);
      Sfx.play('swing');
    }
  }

  updateAttack(dt) {
    const w = this.weaponDef();
    const total = w.tags.includes('ranged') ? w.speed : (this.attackKind === 'heavy' ? w.speed * 2.0 : w.speed);
    this.t -= dt;
    const progress = 1 - this.t / total;

    // خطوة أمامية صغيرة
    if (!w.tags.includes('ranged') && progress < 0.5) {
      Game.world.moveCircle(this, Math.cos(this.attackDir) * 60 * dt, Math.sin(this.attackDir) * 60 * dt);
    }

    const hitPoint = w.tags.includes('ranged') ? 0.55 : (this.attackKind === 'heavy' ? 0.62 : 0.45);
    if (!this.attackDone && progress >= hitPoint) {
      this.attackDone = true;
      if (w.tags.includes('ranged')) {
        // سهم الريح
        Sfx.play('shoot');
        const a = this.attackDir;
        Game.projectiles.push(new Projectile({
          x: this.x + Math.cos(a) * 14, y: this.y + Math.sin(a) * 14,
          vx: Math.cos(a) * 520, vy: Math.sin(a) * 520,
          dmg: w.dmg * this.dmgMult() * (this.attackKind === 'heavy' ? 1.5 : 1),
          from: 'player', color: '#cfe8d8', r: 4,
          tags: [...w.tags], life: 1.2, trail: true,
        }));
      } else {
        const isHeavy = this.attackKind === 'heavy';
        let dmg = w.dmg * this.dmgMult();
        if (isHeavy) dmg *= 2.1;
        else if (this.combo === 2) dmg *= 1.35;
        const tags = [...w.tags, 'direct'];
        if (isHeavy && !tags.includes('heavy')) tags.push('heavy');
        const arc = isHeavy ? Math.PI * 1.15 : Math.PI * 0.85;
        const hit = meleeSweep(this.x, this.y, this.attackDir, arc, w.reach, {
          amount: dmg, tags,
        });
        if (hit) {
          Game.freeze = Math.max(Game.freeze, isHeavy ? 0.06 : 0.025);
          Game.camera.shake = Math.min(Game.camera.shake + (isHeavy ? 4 : 2), 9);
        }
        // قطع سيف النور يضيء
        if (w.tags.includes('light')) {
          spawnBurst(this.x + Math.cos(this.attackDir) * 30, this.y + Math.sin(this.attackDir) * 30,
            { n: 6, color: '#ffe9a8', ang: this.attackDir, spread: 0.7, spMax: 140, life: 0.4, glow: true });
        }
      }
    }
    if (this.t <= 0) {
      this.state = 'free';
      this.comboWindow = 0.7;
    }
  }

  useTool() {
    const tool = this.currentTool();
    if (!tool) { Sfx.play('deny'); return; }
    const mag = this.magMult();
    switch (tool) {
      case 'trap': {
        if (this.tools.trap <= 0) { Sfx.play('deny'); Game.toast('لا فخاخ لديك — الصياد يبيعها'); return; }
        this.tools.trap--;
        const a = this.aimAngle();
        const tx = this.x + Math.cos(a) * 30, ty = this.y + Math.sin(a) * 30;
        Game.traps.push(new TrapEnt(tx, ty, 22 * mag));
        if (Game.traps.length > 4) Game.traps.shift();
        Sfx.play('trap');
        break;
      }
      case 'bomb': {
        if (this.tools.bomb <= 0) { Sfx.play('deny'); return; }
        this.tools.bomb--;
        const a = this.aimAngle();
        const dist = Math.min(210, U.dist(this.x, this.y, Input.mouse.x + Game.camera.x, Input.mouse.y + Game.camera.y) || 160);
        const tx = this.x + Math.cos(a) * dist, ty = this.y + Math.sin(a) * dist;
        Game.pulses.push(new Pulse({
          x: tx, y: ty, from: 'player', r: 66, delay: 0.55,
          dmg: 38 * mag, color: '#ffae5e', tags: ['fire'],
        }));
        Sfx.play('shoot');
        setTimeoutSafe(() => Sfx.play('bomb'), 0.55);
        break;
      }
      case 'monk_buff': {
        if (this.cds.monk_buff > 0) { Sfx.play('deny'); return; }
        this.cds.monk_buff = DATA.tools.monk_buff.cd;
        this.buffT = 12 * (1 + 0.04 * (this.stats.mag - 5));
        Sfx.play('spell');
        spawnBurst(this.x, this.y, { n: 18, color: '#caa5ff', spMax: 120, life: 0.8, glow: true });
        Game.toast('سحر الراهب: ضررك يشتد');
        break;
      }
      case 'light_spell': {
        if (this.cds.light_spell > 0) { Sfx.play('deny'); return; }
        this.cds.light_spell = DATA.tools.light_spell.cd;
        Sfx.play('spell');
        Game.pulses.push(new Pulse({
          x: this.x, y: this.y, from: 'player', r: 135, delay: 0.12,
          dmg: 30 * mag, color: '#ffe9a8', tags: ['light'],
        }));
        spawnBurst(this.x, this.y, { n: 30, color: '#ffe9a8', spMax: 260, life: 0.7, glow: true });
        break;
      }
      case 'heal_spell': {
        if (this.cds.heal_spell > 0) { Sfx.play('deny'); return; }
        this.cds.heal_spell = DATA.tools.heal_spell.cd;
        this.regenT = 8;
        Sfx.play('heal');
        break;
      }
    }
  }

  /* يُرجع true إذا أُصيب فعلاً */
  hurt(amount, src, opts = {}) {
    if (this.dead || this.iframes > 0 || this.hurtCd > 0) return false;
    if (this.state === 'roll') return false;
    this.hp -= amount;
    this.hurtCd = 0.45;
    this.iframes = Math.max(this.iframes, 0.5);
    if (opts.chill) this.chillT = 1.3;
    Sfx.play('hurt');
    Game.camera.shake = Math.min(Game.camera.shake + 5, 12);
    spawnBurst(this.x, this.y, { n: 12, color: '#c83c3c', spMax: 170 });
    addFloat(this.x, this.y - 18, String(Math.round(amount)), '#ff8a7a');
    if (opts.knock && src && src.x !== undefined) {
      const v = U.norm(this.x - src.x, this.y - src.y);
      Game.world.moveCircle(this, v.x * opts.knock * 0.08, v.y * opts.knock * 0.08);
    }
    if (this.hp <= 0) this.die();
    return true;
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.state = 'free';
    Sfx.play('death');
    spawnBurst(this.x, this.y, { n: 30, color: '#c83c3c', spMax: 200, life: 1 });
    Game.onPlayerDeath();
  }

  draw(ctx) {
    if (this.dead) return;
    ctx.save();
    ctx.translate(this.x, this.y);

    // ظل
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 9, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const rolling = this.state === 'roll';
    if (rolling) ctx.rotate((1 - this.t / DATA.player.rollTime) * Math.PI * 2 * (this.rollDir.x >= 0 ? 1 : -1));

    const faceA = Math.atan2(this.face.y, this.face.x);

    // عباءة الحارس
    ctx.fillStyle = '#2c4a52';
    ctx.beginPath();
    ctx.ellipse(-Math.cos(faceA) * 3, 2 - Math.sin(faceA) * 1.5, 9, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    // الجسد/الدرع
    ctx.fillStyle = '#aab6c8';
    ctx.beginPath();
    ctx.ellipse(0, -1, 7.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    // الخوذة
    ctx.fillStyle = '#cfd8e8';
    ctx.beginPath();
    ctx.arc(0, -8, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a2630';
    ctx.fillRect(-4, -9.5, 8, 2.6);

    // وهج البركات
    if (this.buffT > 0) {
      ctx.globalAlpha = 0.4 + Math.sin(this.walkAnim * 2) * 0.15;
      ctx.strokeStyle = '#caa5ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -2, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // السلاح
    if (!rolling) this.drawWeapon(ctx, faceA);
    ctx.restore();

    // أثناء الشرب: توهج
    if (this.state === 'flask') {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(this.x, this.y - 14, 4 + Math.sin(this.walkAnim * 4) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawWeapon(ctx, faceA) {
    const w = this.weaponDef();
    const attacking = this.state === 'attack';
    let swing = 0;
    if (attacking && !w.tags.includes('ranged')) {
      const total = this.attackKind === 'heavy' ? w.speed * 2.0 : w.speed;
      const progress = 1 - this.t / total;
      // قوس التلويح من -70° إلى +70°
      swing = U.lerp(-1.3, 1.5, U.clamp((progress - 0.2) / 0.5, 0, 1));
    }
    const a = (attacking ? this.attackDir : faceA) + swing;

    ctx.save();
    ctx.rotate(a);
    if (w.tags.includes('ranged')) {
      // القوس
      ctx.strokeStyle = '#cfae62';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(10, 0, 8, -Math.PI / 2.4, Math.PI / 2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10 + Math.cos(-Math.PI / 2.4) * 8, Math.sin(-Math.PI / 2.4) * 8);
      ctx.lineTo(10 + Math.cos(Math.PI / 2.4) * 8, Math.sin(Math.PI / 2.4) * 8);
      ctx.strokeStyle = '#e8e0d0';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (w.tags.includes('heavy')) {
      // الفأس
      ctx.strokeStyle = '#8a7747';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(22, 0);
      ctx.stroke();
      ctx.fillStyle = '#bfe9ff';
      ctx.beginPath();
      ctx.moveTo(22, -8);
      ctx.quadraticCurveTo(30, 0, 22, 8);
      ctx.lineTo(18, 4);
      ctx.lineTo(18, -4);
      ctx.closePath();
      ctx.fill();
    } else {
      // سيف
      const isLight = w.tags.includes('light');
      ctx.strokeStyle = isLight ? '#ffe9a8' : '#d8dde8';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(24, 0);
      ctx.stroke();
      ctx.strokeStyle = '#8a7747';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, -4);
      ctx.lineTo(8, 4);
      ctx.stroke();
      if (isLight) {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = '#ffe9a8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(24, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    // قوس التلويح (أثر بصري)
    if (attacking && !w.tags.includes('ranged') && swing > -1.2 && swing < 1.45) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = w.tags.includes('light') ? '#ffe9a8' : '#cfd8e8';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w.reach * 0.85, this.attackDir - 0.8, this.attackDir + swing);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}
