'use strict';
/* ============================================================
   main.js : حلقة اللعبة، الأطوار، تحميل المناطق، الرسم
   ============================================================ */

const Game = {
  canvas: null, ctx: null,
  mode: 'title',          // title/intro/help/play/pause/dialog/rest/levelup/travel/shop/dead/ending
  world: null, zoneId: null,
  player: null,
  enemies: [], projectiles: [], pulses: [], particles: [], floaters: [], traps: [], npcs: [],
  boss: null,
  dropEnt: null,          // أرواح ساقطة قابلة للاستعادة
  camera: { x: 0, y: 0, shake: 0 },
  flags: null,
  banner: null, toasts: [], prompt: null, promptAction: null,
  freeze: 0,
  windT: 0, windForce: null,
  blizzard: false, bossDark: 0,
  weather: [],
  screenT: 0, deadT: 0, endingPending: 0,
  helpReturn: 'title',
  fade: null,             // {t, dir(1=out,-1=in), cb}
  lastTime: 0,

  /* ---------------- الإقلاع ---------------- */
  boot() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    Input.init(this.canvas);
    this.resize();
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('resize', () => this.resize());
    }
    const save = Save.load();
    if (save && save.flags.settings) Sfx.enabled = save.flags.settings.sound !== false;
    this.mode = 'title';
    UI.openTitleMenu();
    this.lastTime = (typeof performance !== 'undefined' ? performance.now() : 0);
    if (typeof requestAnimationFrame !== 'undefined') {
      const loop = (t) => {
        const dt = Math.min(0.05, (t - this.lastTime) / 1000 || 0.016);
        this.lastTime = t;
        this.frame(dt);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
  },

  resize() {
    if (typeof window === 'undefined' || !window.innerWidth) return;
    const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    this.canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
    this.canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
  },

  frame(dt) {
    this.update(dt);
    this.render();
    Input.endFrame(dt);
  },

  /* ---------------- حالة جديدة ---------------- */
  newFlags() {
    return {
      bosses: [],          // زعماء مهزومون
      lit: [],             // شعلات موقدة
      chests: [],          // صناديق مفتوحة zone:key
      npc: {},             // أعلام الشخصيات
      altarTaken: false,
      drop: null,          // {zone,x,y,amt}
      lastBonfire: 'forest',
      ended: false,
      settings: { sound: Sfx.enabled },
    };
  },

  newGame() {
    Save.clear();
    this.flags = this.newFlags();
    this.player = new Player();
    this.loadZone('forest', 'P');
    this.mode = 'intro';
    this.screenT = 0;
    UI.menu = null;
  },

  continueGame() {
    const data = Save.load();
    this.flags = (data && data.flags) || this.newFlags();
    // ضمان وجود الحقول
    this.flags.npc = this.flags.npc || {};
    this.flags.settings = this.flags.settings || { sound: true };
    this.player = new Player();
    if (data && data.player) {
      const sp = data.player;
      Object.assign(this.player.stats, sp.stats || {});
      this.player.level = sp.level || 1;
      this.player.souls = sp.souls || 0;
      this.player.flasksMax = sp.flasksMax || 3;
      this.player.weapons = sp.weapons || ['guard_sword'];
      this.player.weapon = sp.weapon || 'guard_sword';
      this.player.tools = Object.assign({ trap: 0, bomb: 0 }, sp.tools || {});
      this.player.spells = sp.spells || [];
      this.player.mysticPower = !!sp.mysticPower;
      this.player.kills = sp.kills || 0;
      this.player.hp = this.player.maxHp();
      this.player.st = this.player.maxSt();
      this.player.flasks = this.player.flasksMax;
    }
    const zone = this.flags.lastBonfire || 'forest';
    this.loadZone(zone, 'bonfire');
    this.mode = 'play';
    UI.menu = null;
    if (this.flags.ended) this.toast(DATA.strings.freeRoam);
  },

  toTitle() {
    this.mode = 'title';
    this.boss = null;
    this.blizzard = false;
    this.bossDark = 0;
    UI.openTitleMenu();
  },

  /* ---------------- تحميل منطقة ---------------- */
  loadZone(zoneId, spawnAt) {
    this.zoneId = zoneId;
    this.world = new World(zoneId);
    const z = this.world.zone;
    this.enemies = [];
    this.projectiles = [];
    this.pulses = [];
    this.traps = [];
    this.npcs = [];
    this.floaters = [];
    this.boss = null;
    this.dropEnt = null;
    this.blizzard = false;
    this.bossDark = 0;
    this.windT = 0;
    this.windForce = null;
    clearTimersSafe();

    // الأعداء
    for (const s of this.world.spawns) {
      this.enemies.push(new Enemy(s.type, s.x, s.y));
    }
    // الشخصيات
    for (const n of this.world.npcSpots) {
      this.npcs.push(new NPC(n.id, n.x, n.y));
    }
    // الصناديق المفتوحة سابقًا
    this.world.chests = this.world.chests.map((c) => ({
      ...c, opened: this.flags.chests.includes(zoneId + ':' + c.key),
    }));
    // الزعيم في الساحات
    if (z.kind === 'arena' && z.bossFight && !this.flags.bosses.includes(z.bossFight)) {
      this.boss = createBoss(z.bossFight, this.world.bossSpawn.x, this.world.bossSpawn.y);
      const bd = DATA.bosses[z.bossFight];
      this.banner = { title: bd.name, sub: bd.title, t: 0, dur: 3, big: true, color: '#c8b8e8' };
      Sfx.play('bossRoar');
    }
    this.exitActive = z.kind === 'arena' && (!z.bossFight || this.flags.bosses.includes(z.bossFight));

    // موضع اللاعب
    const p = this.player;
    if (spawnAt === 'bonfire' && this.world.bonfire) {
      p.x = this.world.bonfire.x + TS;
      p.y = this.world.bonfire.y;
    } else if (spawnAt && typeof spawnAt === 'object') {
      p.x = spawnAt.x; p.y = spawnAt.y;
    } else {
      p.x = this.world.playerSpawn.x;
      p.y = this.world.playerSpawn.y;
    }
    p.activeTraps = [];

    // أرواح ساقطة هنا؟
    if (this.flags.drop && this.flags.drop.zone === zoneId) {
      this.dropEnt = { x: this.flags.drop.x, y: this.flags.drop.y, amt: this.flags.drop.amt, bob: 0 };
    }

    // الكاميرا والطقس
    this.camera.x = U.clamp(p.x - VIEW_W / 2, 0, Math.max(0, this.world.pxW - VIEW_W));
    this.camera.y = U.clamp(p.y - VIEW_H / 2, 0, Math.max(0, this.world.pxH - VIEW_H));
    this.initWeather();

    if (z.kind !== 'arena') {
      this.banner = { title: z.name, sub: z.sub, t: 0, dur: 2.8, big: true };
    }
  },

  respawnEnemies() {
    this.enemies = [];
    for (const s of this.world.spawns) {
      this.enemies.push(new Enemy(s.type, s.x, s.y));
    }
    this.projectiles = [];
    this.pulses = [];
    for (const r of this.world.roots) r.cd = 0;
  },

  /* ---------------- أحداث رئيسية ---------------- */
  onPlayerDeath() {
    const p = this.player;
    this.flags.drop = p.souls > 0 ? { zone: this.zoneId, x: p.x, y: p.y, amt: p.souls } : this.flags.drop;
    if (p.souls > 0) this.dropEnt = null;
    p.souls = 0;
    this.blizzard = false;
    this.bossDark = 0;
    Save.write();
    this.mode = 'dead';
    this.deadT = 0;
  },

  respawn() {
    const zone = this.flags.lit.includes(this.flags.lastBonfire) ? this.flags.lastBonfire : 'forest';
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp();
    p.st = p.maxSt();
    p.flasks = p.flasksMax;
    p.state = 'free';
    p.buffT = 0; p.regenT = 0;
    this.loadZone(zone, this.flags.lit.includes(zone) ? 'bonfire' : 'P');
    this.mode = 'play';
  },

  onBossDefeated(id) {
    this.flags.bosses.push(id);
    const bd = DATA.bosses[id];
    this.player.gainSouls(bd.souls);
    this.banner = { title: DATA.strings.bossDefeated, sub: `${bd.name} — ${DATA.strings.lightReturned}`, t: 0, dur: 4, big: true, color: '#ffd98a' };
    this.exitActive = true;
    this.blizzard = false;
    this.bossDark = 0;

    if (bd.rewardWeapon) this.grantWeapon(bd.rewardWeapon);

    // ماذا انفتح؟
    for (const zid of DATA.zoneOrder) {
      const z = DATA.zones[zid];
      if (z.unlock === id) {
        setTimeoutSafe(() => this.toast(`انفتح الطريق: ${z.name}`), 1.2);
      }
    }
    Save.write();

    if (id === 'wandering_shadow') {
      this.flags.ended = true;
      Save.write();
      this.endingPending = 4.5;
    }
  },

  grantWeapon(id) {
    const p = this.player;
    if (!p.weapons.includes(id)) {
      p.weapons.push(id);
      p.weapon = id;
      this.toast(`${DATA.strings.newWeapon}: ${DATA.weapons[id].name}`);
      Sfx.play('levelup');
    }
  },

  grantSpell(id) {
    const p = this.player;
    if (!p.spells.includes(id)) {
      p.spells.push(id);
      this.toast(`${DATA.strings.newAbility}: ${DATA.tools[id].name}`);
      Sfx.play('levelup');
    }
  },

  doRest() {
    const p = this.player;
    p.hp = p.maxHp();
    p.st = p.maxSt();
    p.flasks = p.flasksMax;
    p.buffT = 0;
    this.respawnEnemies();
    this.flags.lastBonfire = this.zoneId;
    Save.write();
    Sfx.play('bonfire');
    spawnBurst(this.world.bonfire.x, this.world.bonfire.y - 10, { n: 22, color: '#ffd98a', spMax: 110, life: 0.9, glow: true });
  },

  lightBonfire() {
    this.flags.lit.push(this.zoneId);
    this.flags.lastBonfire = this.zoneId;
    this.banner = { title: DATA.strings.bonfireLit, sub: this.world.zone.name, t: 0, dur: 2.6, big: false, color: '#ffd98a' };
    Sfx.play('bonfire');
    this.doRest();
    Save.write();
  },

  travelTo(zoneId) {
    this.fadeTo(() => {
      this.loadZone(zoneId, this.flags.lit.includes(zoneId) ? 'bonfire' : 'P');
      this.mode = 'play';
      UI.menu = null;
      Save.write();
    });
  },

  enterGate() {
    const z = this.world.zone;
    const bossId = z.boss;
    if (!bossId) return;
    // الساحة تبقى مفتوحة بعد النصر (لاستعادة أرواح ساقطة فيها)
    Sfx.play('gate');
    const arenaId = DATA.bosses[bossId].arena;
    this.fadeTo(() => {
      this.loadZone(arenaId, 'P');
      this.mode = 'play';
    });
  },

  exitArena() {
    const parent = this.world.zone.parent;
    this.fadeTo(() => {
      const w = new World(parent);
      let pos = 'P';
      if (w.gate) {
        pos = { x: w.gate.x - TS, y: w.gate.y + TS };
      }
      this.loadZone(parent, pos);
      this.mode = 'play';
      Save.write();
    });
  },

  openChestAt(chest) {
    chest.opened = true;
    this.flags.chests.push(this.zoneId + ':' + chest.key);
    Sfx.play('chest');
    const c = this.world.zone.chests[chest.key];
    const S = DATA.strings;
    if (!c) return;
    if (c.type === 'souls') {
      this.player.gainSouls(c.amt);
      this.toast(`${S.got}: ${c.amt} ✦`);
    } else if (c.type === 'tool') {
      const t = DATA.tools[c.id];
      this.player.tools[c.id] = Math.min(t.max, this.player.tools[c.id] + c.amt);
      this.toast(`${S.got}: ${t.name} ×${c.amt}`);
    } else if (c.type === 'weapon') {
      this.grantWeapon(c.id);
    } else if (c.type === 'crystal') {
      if (this.player.flasksMax < DATA.player.flasksMax) {
        this.player.flasksMax++;
        this.player.flasks = this.player.flasksMax;
        this.toast(S.flaskUpgraded);
      } else {
        this.player.gainSouls(500);
        this.toast(S.crystalSpare);
      }
      Sfx.play('crystal');
    }
    Save.write();
  },

  takeAltar() {
    this.flags.altarTaken = true;
    UI.openDialog('مذبح النور', DATA.dialog.altar, () => {
      this.grantSpell('light_spell');
      Save.write();
    });
  },

  toast(text) {
    this.toasts.push({ text, t: 0, dur: 3 });
    if (this.toasts.length > 4) this.toasts.shift();
  },

  fadeTo(cb) {
    this.fade = { t: 0, dir: 1, cb };
  },

  /* ---------------- التحديث ---------------- */
  update(dt) {
    // التلاشي بين المناطق
    if (this.fade) {
      this.fade.t += dt * 2.4;
      if (this.fade.dir === 1 && this.fade.t >= 1) {
        this.fade.dir = -1;
        this.fade.t = 1;
        if (this.fade.cb) this.fade.cb();
        this.fade.cb = null;
      } else if (this.fade.dir === -1) {
        this.fade.t -= dt * 4.4;
        if (this.fade.t <= 0) this.fade = null;
      }
      return; // أثناء التلاشي لا تحديث
    }

    switch (this.mode) {
      case 'title':
        UI.bgT += dt;
        UI.updateMenu();
        break;
      case 'intro':
        this.screenT += dt;
        if (Input.pressed('pause') || (this.screenT > 1 && (Input.pressed('interact') || Input.pressed('light') || Input.clicks.length))) {
          this.mode = 'play';
          this.banner = { title: DATA.zones.forest.name, sub: DATA.zones.forest.sub, t: 0, dur: 2.8, big: true };
        }
        break;
      case 'ending':
        this.screenT += dt;
        if (this.screenT > 2 && (Input.pressed('interact') || Input.pressed('light') || Input.pressed('pause') || Input.clicks.length)) {
          this.toTitle();
        }
        break;
      case 'help':
        if (Input.pressed('pause') || Input.pressed('interact')) {
          if (this.helpReturn === 'pause') { UI.openPause(); }
          else if (this.helpReturn === 'title') { this.mode = 'title'; }
          else this.mode = this.helpReturn;
        }
        break;
      case 'pause': case 'rest': case 'levelup': case 'travel': case 'shop':
        UI.updateMenu();
        break;
      case 'dialog':
        UI.updateDialog();
        break;
      case 'dead':
        this.deadT += dt;
        updateParticles(dt);
        if (this.deadT > 2.6) this.respawn();
        break;
      case 'play':
        this.tickWorld(dt);
        break;
    }

    // لافتات وإشعارات تتقدم دومًا
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur) this.banner = null;
    }
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].t += dt;
      if (this.toasts[i].t > this.toasts[i].dur) this.toasts.splice(i, 1);
    }
  },

  tickWorld(dt) {
    // توقف لحظي عند الضربات القوية
    if (this.freeze > 0) {
      this.freeze -= dt;
      return;
    }
    const p = this.player;

    if (Input.pressed('pause')) { UI.openPause(); return; }
    if (Input.pressed('help')) { this.helpReturn = 'play'; this.mode = 'help'; return; }
    if (Input.pressed('mute')) {
      Sfx.setEnabled(!Sfx.enabled);
      this.flags.settings.sound = Sfx.enabled;
      this.toast(Sfx.enabled ? DATA.strings.soundOn : DATA.strings.soundOff);
    }

    // نهاية اللعبة بعد الزعيم الأخير
    if (this.endingPending > 0) {
      this.endingPending -= dt;
      if (this.endingPending <= 0) {
        this.mode = 'ending';
        this.screenT = 0;
        return;
      }
    }

    // رياح الصحراء
    if (this.world.zone.wind) {
      this.windT += dt;
      const cycle = this.windT % 8;
      if (cycle < 1.8) {
        const a = Math.sin(this.windT * 0.13) * Math.PI;
        const k = Math.sin((cycle / 1.8) * Math.PI);
        this.windForce = { x: Math.cos(a) * 60 * k, y: Math.sin(a) * 24 * k };
      } else {
        this.windForce = null;
      }
    }

    p.update(dt);
    for (const n of this.npcs) n.update(dt);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.boss && !this.boss.dead) this.boss.update(dt);
    for (const t of this.traps) t.update(dt);
    this.traps = this.traps.filter((t) => !t.dead);
    for (const pr of this.projectiles) pr.update(dt);
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
    for (const pu of this.pulses) pu.update(dt);
    this.pulses = this.pulses.filter((pu) => !pu.dead);
    updateTimers(dt);
    updateParticles(dt);
    updateFloaters(dt);
    this.updateWeather(dt);

    // جذور الساحة تتجدد
    for (const r of this.world.roots) {
      if (r.cd > 0) r.cd -= dt;
    }

    // استعادة الأرواح الساقطة
    if (this.dropEnt) {
      this.dropEnt.bob += dt * 4;
      if (U.dist(p.x, p.y, this.dropEnt.x, this.dropEnt.y) < 26) {
        p.gainSouls(this.dropEnt.amt);
        this.banner = { title: DATA.strings.soulsRecovered, sub: `✦ ${this.dropEnt.amt}`, t: 0, dur: 2, big: false, color: '#bfe8c8' };
        this.dropEnt = null;
        this.flags.drop = null;
        Sfx.play('souls');
        Save.write();
      }
    }

    // الخروج من الساحة بعد النصر
    if (this.world.exit && this.exitActive && U.dist(p.x, p.y, this.world.exit.x, this.world.exit.y) < 26) {
      this.exitArena();
      return;
    }

    // الكاميرا
    const cam = this.camera;
    const tx = U.clamp(p.x - VIEW_W / 2, 0, Math.max(0, this.world.pxW - VIEW_W));
    const ty = U.clamp(p.y - VIEW_H / 2, 0, Math.max(0, this.world.pxH - VIEW_H));
    cam.x = U.lerp(cam.x, tx, Math.min(1, 6 * dt));
    cam.y = U.lerp(cam.y, ty, Math.min(1, 6 * dt));
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - 26 * dt);

    this.checkInteractions();
  },

  checkInteractions() {
    const p = this.player;
    this.prompt = null;
    this.promptAction = null;
    if (p.dead) return;
    const S = DATA.strings;
    let best = null;

    const consider = (x, y, range, prompt, action) => {
      const d = U.dist(p.x, p.y, x, y);
      if (d < range && (!best || d < best.d)) best = { d, prompt, action };
    };

    // الشخصيات
    for (const n of this.npcs) {
      consider(n.x, n.y, 42, `${S.talk}: ${n.def.name}`, () => {
        const dlg = n.dialogue();
        UI.openDialog(n.def.name, dlg.lines, dlg.after);
      });
    }
    // الشعلة
    if (this.world.bonfire) {
      const lit = this.flags.lit.includes(this.zoneId);
      consider(this.world.bonfire.x, this.world.bonfire.y, 44,
        lit ? S.bonfireRest : 'إيقاد الشعلة',
        () => {
          if (!this.flags.lit.includes(this.zoneId)) this.lightBonfire();
          UI.openRest();
        });
    }
    // الصناديق
    for (const c of this.world.chests) {
      if (!c.opened) consider(c.x, c.y, 36, S.openChest, () => this.openChestAt(c));
    }
    // بوابة الزعيم (تبقى قابلة للعبور بعد النصر)
    if (this.world.gate) {
      const z = this.world.zone;
      const defeated = z.boss && this.flags.bosses.includes(z.boss);
      consider(this.world.gate.x, this.world.gate.y, 52,
        defeated ? S.gateCleared : S.enterGate,
        () => this.enterGate());
    }
    // المذبح
    if (this.world.altar && !this.flags.altarTaken) {
      consider(this.world.altar.x, this.world.altar.y, 38, 'لمس المذبح', () => this.takeAltar());
    }

    if (best) {
      this.prompt = best.prompt;
      this.promptAction = best.action;
      if (Input.pressed('interact')) best.action();
    }
  },

  /* ---------------- الطقس ---------------- */
  initWeather() {
    this.weather = [];
    const type = this.world.zone.weather;
    if (!type) return;
    const n = type === 'fog' ? 10 : 40;
    for (let i = 0; i < n; i++) {
      this.weather.push(this.makeWeatherP(type, true));
    }
  },

  makeWeatherP(type, anywhere) {
    const cam = this.camera;
    const x = cam.x + U.rand(-60, VIEW_W + 60);
    const y = anywhere ? cam.y + U.rand(-40, VIEW_H + 40) : cam.y - 20;
    switch (type) {
      case 'snow':  return { type, x, y, vx: U.rand(-18, 14), vy: U.rand(28, 60), size: U.rand(1.2, 3), a: U.rand(0.4, 0.85) };
      case 'leaves': return { type, x, y, vx: U.rand(-24, 24), vy: U.rand(12, 30), size: U.rand(1.5, 3.2), a: U.rand(0.3, 0.7), spin: U.rand(0, 6) };
      case 'sand':  return { type, x: cam.x - 20, y: cam.y + U.rand(0, VIEW_H), vx: U.rand(160, 300), vy: U.rand(-12, 12), size: U.rand(1, 2.2), a: U.rand(0.25, 0.5) };
      case 'petals': return { type, x, y, vx: U.rand(-16, 16), vy: U.rand(16, 34), size: U.rand(1.5, 3), a: U.rand(0.4, 0.8) };
      case 'embers': return { type, x, y: cam.y + VIEW_H + 10, vx: U.rand(-10, 10), vy: U.rand(-50, -22), size: U.rand(1, 2.4), a: U.rand(0.3, 0.7) };
      case 'motes': return { type, x, y, vx: U.rand(-8, 8), vy: U.rand(-8, 8), size: U.rand(1, 2.2), a: U.rand(0.2, 0.55), ph: U.rand(0, 6) };
      case 'fog':   return { type, x, y, vx: U.rand(6, 18), vy: U.rand(-2, 2), size: U.rand(60, 150), a: U.rand(0.04, 0.1) };
      case 'rays':  return { type, x: cam.x + U.rand(0, VIEW_W), y: cam.y, vx: 0, vy: 0, size: U.rand(30, 80), a: U.rand(0.04, 0.1), ph: U.rand(0, 6) };
    }
    return { type, x, y, vx: 0, vy: 0, size: 2, a: 0.5 };
  },

  updateWeather(dt) {
    const type = this.world.zone.weather;
    if (!type) return;
    const cam = this.camera;
    for (let i = 0; i < this.weather.length; i++) {
      const w = this.weather[i];
      let wx = w.vx;
      if (this.windForce) wx += this.windForce.x * 2;
      w.x += wx * dt;
      w.y += w.vy * dt;
      if (w.ph !== undefined) w.ph += dt;
      // إعادة تدوير خارج الشاشة
      if (w.x < cam.x - 80 || w.x > cam.x + VIEW_W + 80 || w.y < cam.y - 60 || w.y > cam.y + VIEW_H + 60) {
        this.weather[i] = this.makeWeatherP(type, false);
        if (type === 'sand') this.weather[i].x = cam.x - 20;
        if (type === 'embers') this.weather[i].y = cam.y + VIEW_H + 10;
        if (type === 'motes' || type === 'fog' || type === 'rays') this.weather[i] = this.makeWeatherP(type, true);
      }
    }
  },

  /* ---------------- الرسم ---------------- */
  render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textBaseline = 'alphabetic';
    if (ctx.direction !== undefined) ctx.direction = 'rtl';

    switch (this.mode) {
      case 'title':
        UI.drawTitle(ctx);
        break;
      case 'intro':
        UI.drawStoryScreen(ctx, DATA.story.intro, this.screenT, DATA.strings.skip + ' / E للمتابعة');
        break;
      case 'ending':
        UI.drawStoryScreen(ctx, DATA.story.ending, this.screenT, DATA.strings.pressAnyKey);
        break;
      case 'help':
        UI.drawHelp(ctx);
        break;
      default:
        this.renderWorld(ctx);
        UI.drawHUD(ctx);
        UI.drawBossBar(ctx);
        UI.drawPrompt(ctx);
        UI.drawToasts(ctx);
        UI.drawBanner(ctx);
        if (this.mode === 'dialog') UI.drawDialog(ctx);
        if (this.mode === 'pause' || this.mode === 'rest' || this.mode === 'levelup' || this.mode === 'travel' || this.mode === 'shop') {
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(0, 0, VIEW_W, VIEW_H);
          UI.drawMenu(ctx);
        }
        if (this.mode === 'dead') UI.drawDead(ctx, this.deadT);
        UI.drawTouch(ctx);
    }

    // التلاشي
    if (this.fade) {
      ctx.fillStyle = `rgba(4,5,8,${U.clamp(this.fade.t, 0, 1)})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  },

  renderWorld(ctx) {
    const W = this.world;
    const z = W.zone;
    const pal = z.palette;
    const cam = this.camera;
    const shx = cam.shake > 0 ? U.rand(-cam.shake, cam.shake) * 0.5 : 0;
    const shy = cam.shake > 0 ? U.rand(-cam.shake, cam.shake) * 0.5 : 0;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.save();
    ctx.translate(-Math.round(cam.x + shx), -Math.round(cam.y + shy));

    // البلاطات المرئية
    const x0 = Math.max(0, Math.floor(cam.x / TS) - 1);
    const y0 = Math.max(0, Math.floor(cam.y / TS) - 1);
    const x1 = Math.min(W.w - 1, Math.ceil((cam.x + VIEW_W) / TS) + 1);
    const y1 = Math.min(W.h - 1, Math.ceil((cam.y + VIEW_H) / TS) + 1);
    const time = UI.bgT;

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const ch = W.tiles[ty][tx];
        const px = tx * TS, py = ty * TS;
        const hash = ((tx * 7 + ty * 13) % 5);
        if (ch === '#') {
          ctx.fillStyle = pal.wall;
          ctx.fillRect(px, py, TS, TS);
          // حافة علوية مضيئة (عمق زائف)
          if (!W.solid(tx, ty + 1)) {
            ctx.fillStyle = pal.wallTop;
            ctx.fillRect(px, py + TS - 6, TS, 6);
          }
          if (!W.solid(tx, ty - 1)) {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(px, py, TS, 4);
          }
        } else if (ch === '~') {
          ctx.fillStyle = pal.hazardC;
          ctx.fillRect(px, py, TS, TS);
          ctx.globalAlpha = 0.18 + 0.1 * Math.sin(time * 1.8 + tx + ty * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px + 4, py + 10 + Math.sin(time + tx) * 3, TS - 8, 2);
          ctx.globalAlpha = 1;
        } else if (ch === '^') {
          ctx.fillStyle = pal.hazardC;
          ctx.fillRect(px, py, TS, TS);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.arc(px + 10 + hash * 3, py + 12, 3, 0, Math.PI * 2);
          ctx.arc(px + 22 - hash * 2, py + 22, 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (ch === '-') {
          ctx.fillStyle = pal.iceC || '#3a5e80';
          ctx.fillRect(px, py, TS, TS);
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px + hash * 4, py + hash * 5, 10, 1.6);
          ctx.globalAlpha = 1;
        } else if (ch === 'R') {
          ctx.fillStyle = pal.floor;
          ctx.fillRect(px, py, TS, TS);
        } else {
          ctx.fillStyle = hash % 2 === 0 ? pal.floor : pal.floor2;
          ctx.fillRect(px, py, TS, TS);
          if (ch === ',') {
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = pal.accent;
            ctx.fillRect(px + 8 + hash * 3, py + 10 + hash * 2, 2.5, 2.5);
            ctx.fillRect(px + 20 - hash * 2, py + 22 - hash, 2, 2);
            ctx.globalAlpha = 1;
          }
        }
      }
    }

    // جذور ساحة الغابة
    for (const r of W.roots) {
      const ready = r.cd <= 0;
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.globalAlpha = ready ? 0.85 : 0.3;
      ctx.strokeStyle = ready ? '#9be07c' : '#4a6a4f';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = i * 1.55 + 0.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * 19, Math.sin(a) * 19);
        ctx.stroke();
      }
      if (ready) {
        ctx.globalAlpha = 0.25 + Math.sin(time * 3) * 0.12;
        ctx.fillStyle = '#9be07c';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    this.drawProps(ctx, time);

    // أرواح ساقطة
    if (this.dropEnt) {
      const d = this.dropEnt;
      ctx.save();
      ctx.translate(d.x, d.y + Math.sin(d.bob) * 3);
      ctx.globalAlpha = 0.85;
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 14);
      g.addColorStop(0, '#e8ffe8');
      g.addColorStop(0.5, '#7cc88a');
      g.addColorStop(1, 'rgba(124,200,138,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const t of this.traps) t.draw(ctx);
    for (const n of this.npcs) n.draw(ctx);
    for (const e of this.enemies) e.draw(ctx);
    if (this.boss && !this.boss.dead) this.boss.draw(ctx);
    this.player.draw(ctx);
    for (const pr of this.projectiles) pr.draw(ctx);
    for (const pu of this.pulses) pu.draw(ctx);

    // الجزيئات
    for (const p of this.particles) {
      ctx.globalAlpha = U.clamp(p.life / p.maxLife, 0, 1) * 0.9;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // الطقس
    this.drawWeather(ctx, time);

    // نصوص عائمة
    for (const f of this.floaters) {
      ctx.globalAlpha = U.clamp(f.t / 0.4, 0, 1);
      ctx.fillStyle = f.color;
      UI.setFont(ctx, f.size, 700);
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'right';

    ctx.restore();

    // العتمة (كهوف/مدينة/مقبرة) — هالة رؤية حول اللاعب
    const darkness = U.clamp((z.dark || 0) + this.bossDark, 0, 0.92);
    if (darkness > 0.05) {
      const p = this.player;
      const sx = p.x - cam.x, sy = p.y - cam.y;
      const lightR = this.player.weaponDef().tags.includes('light') ? 280 : 190;
      const g = ctx.createRadialGradient(sx, sy, lightR * 0.35, sx, sy, lightR);
      g.addColorStop(0, 'rgba(4,5,8,0)');
      g.addColorStop(1, `rgba(4,5,8,${darkness})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    // العاصفة الثلجية تبيّض الأطراف
    if (this.blizzard) {
      ctx.fillStyle = 'rgba(191,233,255,0.12)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  },

  drawProps(ctx, time) {
    const W = this.world;
    // الشعلة
    if (W.bonfire) {
      const b = W.bonfire;
      const lit = this.flags.lit.includes(this.zoneId);
      ctx.save();
      ctx.translate(b.x, b.y);
      // حجارة
      ctx.fillStyle = '#3a3a42';
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 12, Math.sin(a) * 12 * 0.6 + 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // سيف مغروس
      ctx.strokeStyle = '#8a8f9a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(0, -14);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, -10);
      ctx.lineTo(5, -10);
      ctx.stroke();
      if (lit) {
        // لهب
        const fl = 1 + Math.sin(time * 7) * 0.2;
        const g = ctx.createRadialGradient(0, -4, 1, 0, -4, 26 * fl);
        g.addColorStop(0, 'rgba(255,217,138,0.9)');
        g.addColorStop(0.4, 'rgba(255,150,60,0.45)');
        g.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -4, 26 * fl, 0, Math.PI * 2);
        ctx.fill();
        if (U.chance(0.3)) {
          spawnBurst(b.x + U.rand(-4, 4), b.y - 6, { n: 1, color: '#ffd98a', spMax: 24, life: 0.7, grav: -40, size: 2.5 });
        }
      } else {
        ctx.globalAlpha = 0.5 + Math.sin(time * 2) * 0.15;
        ctx.fillStyle = '#5e4a26';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    // بوابة الزعيم
    if (W.gate) {
      const g0 = W.gate;
      const defeated = W.zone.boss && this.flags.bosses.includes(W.zone.boss);
      ctx.save();
      ctx.translate(g0.x, g0.y);
      ctx.fillStyle = defeated ? 'rgba(255,217,138,0.25)' : 'rgba(20,8,30,0.85)';
      ctx.fillRect(-TS / 2, -TS / 2, TS, TS);
      ctx.strokeStyle = defeated ? '#ffd98a' : '#8f6fd9';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-TS / 2 + 2, -TS / 2 + 2, TS - 4, TS - 4);
      if (!defeated) {
        // دوامة ظلام
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = 0.5 - i * 0.13;
          ctx.strokeStyle = '#b18cff';
          ctx.beginPath();
          const a0 = time * (1.5 + i * 0.6) + i * 2;
          ctx.arc(0, 0, 5 + i * 4, a0, a0 + 3.5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    // الصناديق
    for (const c of W.chests) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = c.opened ? '#4a4030' : '#6e5a3a';
      ctx.fillRect(-10, -7, 20, 14);
      ctx.fillStyle = c.opened ? '#3a3226' : '#8a7747';
      ctx.fillRect(-10, -7, 20, 5);
      ctx.fillStyle = c.opened ? '#5a523f' : '#ffd98a';
      ctx.fillRect(-2, -4, 4, 5);
      if (!c.opened) {
        ctx.globalAlpha = 0.3 + Math.sin(time * 2.5 + c.x) * 0.15;
        ctx.strokeStyle = '#ffd98a';
        ctx.strokeRect(-12, -9, 24, 18);
      }
      ctx.restore();
    }
    // المذبح
    if (W.altar) {
      const a = W.altar;
      const taken = this.flags.altarTaken;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.fillStyle = '#8a6f3e';
      ctx.fillRect(-12, -4, 24, 12);
      ctx.fillRect(-8, -14, 16, 10);
      if (!taken) {
        const fl = 1 + Math.sin(time * 4) * 0.25;
        const g = ctx.createRadialGradient(0, -18, 1, 0, -18, 18 * fl);
        g.addColorStop(0, 'rgba(255,233,168,0.95)');
        g.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -18, 18 * fl, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // بوابة عودة الساحة
    if (W.exit && this.exitActive) {
      const e = W.exit;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.globalAlpha = 0.7 + Math.sin(time * 3) * 0.2;
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
      g.addColorStop(0, '#ffe9a8');
      g.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  },

  drawWeather(ctx, time) {
    const type = this.world.zone.weather;
    if (!type) return;
    for (const w of this.weather) {
      ctx.globalAlpha = w.a * (w.ph !== undefined ? 0.6 + 0.4 * Math.sin(w.ph * 1.4) : 1);
      switch (w.type) {
        case 'snow': ctx.fillStyle = '#e8f4ff'; ctx.fillRect(w.x, w.y, w.size, w.size); break;
        case 'leaves': ctx.fillStyle = '#79c97c'; ctx.fillRect(w.x, w.y, w.size, w.size * 0.7); break;
        case 'sand': ctx.fillStyle = '#e8c27a'; ctx.fillRect(w.x, w.y, w.size * 4, w.size * 0.8); break;
        case 'petals': ctx.fillStyle = '#ff9ad5'; ctx.fillRect(w.x, w.y, w.size, w.size); break;
        case 'embers': ctx.fillStyle = '#ff9a5e'; ctx.fillRect(w.x, w.y, w.size, w.size); break;
        case 'motes': ctx.fillStyle = this.world.zone.palette.accent; ctx.fillRect(w.x, w.y, w.size, w.size); break;
        case 'fog':
          ctx.fillStyle = '#aab6c8';
          ctx.beginPath();
          ctx.arc(w.x, w.y, w.size, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'rays':
          ctx.fillStyle = '#ffd98a';
          ctx.save();
          ctx.translate(w.x, w.y);
          ctx.rotate(0.5);
          ctx.fillRect(0, 0, w.size * 0.3, VIEW_H * 1.4);
          ctx.restore();
          break;
      }
    }
    ctx.globalAlpha = 1;
  },
};

/* إقلاع تلقائي في المتصفح */
if (typeof window !== 'undefined' && window.addEventListener && typeof document !== 'undefined') {
  window.addEventListener('load', () => Game.boot());
}
