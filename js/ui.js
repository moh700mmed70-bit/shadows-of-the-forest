'use strict';
/* ============================================================
   ui.js : كل واجهات اللعبة — HUD، قوائم، حوارات، شاشات
   ============================================================ */

const UI = {
  menu: null,        // {title, items:[{label,desc,disabled}], idx, onPick, onBack, footer}
  dialog: null,      // {name, lines, idx, after}
  bgT: 0,
  _rects: [],

  setFont(ctx, size, weight = 600) {
    ctx.font = `${weight} ${size}px Tahoma, "Segoe UI", Arial, sans-serif`;
  },

  /* ---------------- قوائم عامة ---------------- */
  openMenu(opts) {
    this.menu = { idx: 0, ...opts };
    Sfx.play('ui');
  },

  updateMenu() {
    const m = this.menu;
    if (!m) return;
    const n = m.items.length;
    if (Input.pressed('down')) { m.idx = (m.idx + 1) % n; Sfx.play('ui'); }
    if (Input.pressed('up')) { m.idx = (m.idx - 1 + n) % n; Sfx.play('ui'); }
    let pick = -1;
    if (Input.pressed('interact') || Input.pressed('light')) pick = m.idx;
    for (const c of Input.clicks) {
      this._rects.forEach((r, i) => {
        if (c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) {
          if (m.idx === i) pick = i;
          else { m.idx = i; Sfx.play('ui'); }
        }
      });
    }
    if (pick >= 0) {
      const it = m.items[pick];
      if (it.disabled) Sfx.play('deny');
      else { Sfx.play('confirm'); m.onPick(pick); }
    } else if (Input.pressed('pause') && m.onBack) {
      m.onBack();
    }
  },

  drawMenu(ctx) {
    const m = this.menu;
    if (!m) return;
    this._rects = [];
    const w = 460;
    const lineH = 44;
    const h = 90 + m.items.length * lineH + (m.footer ? 40 : 0);
    const x = (VIEW_W - w) / 2, y = Math.max(40, (VIEW_H - h) / 2);

    this.panel(ctx, x, y, w, h);
    ctx.fillStyle = '#e8dcc0';
    ctx.textAlign = 'center';
    this.setFont(ctx, 24, 700);
    ctx.fillText(m.title, VIEW_W / 2, y + 42);

    ctx.textAlign = 'right';
    m.items.forEach((it, i) => {
      const iy = y + 76 + i * lineH;
      const selected = i === m.idx;
      this._rects.push({ x: x + 14, y: iy - 14, w: w - 28, h: lineH - 6 });
      if (selected) {
        ctx.fillStyle = 'rgba(232,220,192,0.12)';
        ctx.fillRect(x + 14, iy - 14, w - 28, lineH - 6);
        ctx.fillStyle = '#ffd98a';
        ctx.textAlign = 'left';
        this.setFont(ctx, 18);
        ctx.fillText('◄', x + 26, iy + 8);
        ctx.textAlign = 'right';
      }
      ctx.fillStyle = it.disabled ? '#6e6452' : (selected ? '#ffe9c8' : '#cfc4a8');
      this.setFont(ctx, 18, selected ? 700 : 600);
      ctx.fillText(it.label, x + w - 30, iy + 8);
      if (it.note) {
        ctx.fillStyle = it.disabled ? '#5a523f' : '#9a8f74';
        this.setFont(ctx, 13);
        ctx.textAlign = 'left';
        ctx.fillText(it.note, x + 44, iy + 8);
        ctx.textAlign = 'right';
      }
    });

    const sel = m.items[m.idx];
    if (sel && sel.desc) {
      ctx.fillStyle = '#9a8f74';
      this.setFont(ctx, 13);
      ctx.textAlign = 'center';
      ctx.fillText(sel.desc, VIEW_W / 2, y + h - (m.footer ? 52 : 18));
    }
    if (m.footer) {
      ctx.fillStyle = '#cfae62';
      this.setFont(ctx, 15, 700);
      ctx.textAlign = 'center';
      ctx.fillText(m.footer(), VIEW_W / 2, y + h - 18);
    }
    ctx.textAlign = 'right';
  },

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(10,12,16,0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(207,174,98,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  },

  /* ---------------- المتجر ---------------- */
  openShop() {
    const p = Game.player;
    const build = () => {
      const items = [];
      for (const id of ['trap', 'bomb']) {
        const t = DATA.tools[id];
        const have = p.tools[id];
        const full = have >= t.max;
        items.push({
          label: `${t.name} — ${t.price} ✦`,
          note: `لديك ${have}/${t.max}`,
          desc: t.desc,
          disabled: full || p.souls < t.price,
          toolId: id,
        });
      }
      items.push({ label: DATA.strings.back, desc: 'عُد سالمًا يا حارس.' });
      return items;
    };
    Game.mode = 'shop';
    this.openMenu({
      title: 'بضاعة الصياد',
      items: build(),
      footer: () => `أرواحك: ${p.souls} ✦`,
      onPick: (i) => {
        const it = this.menu.items[i];
        if (!it.toolId) { Game.mode = 'play'; this.menu = null; return; }
        const t = DATA.tools[it.toolId];
        if (p.souls >= t.price && p.tools[it.toolId] < t.max) {
          p.souls -= t.price;
          p.tools[it.toolId]++;
          Sfx.play('buy');
          Save.write();
        }
        this.menu.items = build();
        if (this.menu.idx >= this.menu.items.length) this.menu.idx = 0;
      },
      onBack: () => { Game.mode = 'play'; this.menu = null; },
    });
  },

  /* ---------------- الحوار ---------------- */
  openDialog(name, lines, after) {
    this.dialog = { name, lines, idx: 0, after };
    Game.mode = 'dialog';
  },

  updateDialog() {
    const d = this.dialog;
    if (!d) { Game.mode = 'play'; return; }
    const advance = Input.pressed('interact') || Input.pressed('light') || Input.clicks.length > 0;
    if (advance) {
      Sfx.play('ui');
      d.idx++;
      if (d.idx >= d.lines.length) this.closeDialog();
    } else if (Input.pressed('pause')) {
      this.closeDialog();
    }
  },

  closeDialog() {
    const d = this.dialog;
    this.dialog = null;
    Game.mode = 'play';
    if (d && d.after) d.after();
  },

  drawDialog(ctx) {
    const d = this.dialog;
    if (!d) return;
    const h = 120;
    const y = VIEW_H - h - 16;
    this.panel(ctx, 60, y, VIEW_W - 120, h);
    ctx.fillStyle = '#ffd98a';
    this.setFont(ctx, 17, 700);
    ctx.textAlign = 'right';
    ctx.fillText(d.name, VIEW_W - 90, y + 30);
    ctx.fillStyle = '#e8dcc0';
    this.setFont(ctx, 16);
    this.wrapText(ctx, d.lines[d.idx] || '', VIEW_W - 90, y + 60, VIEW_W - 180, 24);
    ctx.fillStyle = '#9a8f74';
    this.setFont(ctx, 12);
    ctx.textAlign = 'left';
    ctx.fillText(`(${d.idx + 1}/${d.lines.length}) E للمتابعة`, 86, y + h - 14);
    ctx.textAlign = 'right';
  },

  wrapText(ctx, text, x, y, maxW, lineH) {
    const words = String(text).split(' ');
    let line = '';
    let yy = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, yy);
        line = word;
        yy += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, yy);
    return yy;
  },

  /* ---------------- HUD ---------------- */
  drawHUD(ctx) {
    const p = Game.player;
    const pad = 16;
    // أشرطة الصحة والتحمل (يمين أعلى)
    const barW = U.clamp(p.maxHp() * 1.35, 150, 320);
    const stW = U.clamp(p.maxSt() * 1.2, 120, 280);
    const bx = VIEW_W - pad;
    this.bar(ctx, bx - barW, 18, barW, 13, p.hp / p.maxHp(), '#b03030', '#5e1818');
    this.bar(ctx, bx - stW, 36, stW, 9, p.st / p.maxSt(), '#3f9950', '#1d4226');

    // اسم السلاح + القوارير
    ctx.fillStyle = '#cfc4a8';
    this.setFont(ctx, 12);
    ctx.textAlign = 'right';
    ctx.fillText(p.weaponDef().name, bx, 62);
    // قوارير
    for (let i = 0; i < p.flasksMax; i++) {
      const fx = bx - 10 - i * 18;
      ctx.fillStyle = i < p.flasks ? '#ffd98a' : 'rgba(255,217,138,0.18)';
      ctx.beginPath();
      ctx.arc(fx, 78, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i < p.flasks ? '#8a6f3e' : 'rgba(138,111,62,0.3)';
      ctx.fillRect(fx - 2.5, 68, 5, 4);
    }

    // البركات الفعالة
    let by = 96;
    ctx.textAlign = 'right';
    this.setFont(ctx, 11);
    if (p.buffT > 0) { ctx.fillStyle = '#caa5ff'; ctx.fillText(`سحر الراهب ${Math.ceil(p.buffT)}`, bx, by); by += 16; }
    if (p.regenT > 0) { ctx.fillStyle = '#bfe8c8'; ctx.fillText(`الشفاء ${Math.ceil(p.regenT)}`, bx, by); by += 16; }
    if (Game.blizzard) { ctx.fillStyle = '#bfe9ff'; ctx.fillText('عاصفة ثلجية!', bx, by); by += 16; }

    // الأرواح (يمين أسفل)
    ctx.fillStyle = 'rgba(10,12,16,0.6)';
    ctx.fillRect(VIEW_W - 150, VIEW_H - 44, 134, 28);
    ctx.fillStyle = '#bfe8c8';
    this.setFont(ctx, 16, 700);
    ctx.textAlign = 'right';
    ctx.fillText(`✦ ${p.souls}`, VIEW_W - 26, VIEW_H - 24);

    // الأداة الحالية (يسار أسفل)
    const tool = p.currentTool();
    if (tool) {
      const t = DATA.tools[tool];
      ctx.fillStyle = 'rgba(10,12,16,0.6)';
      ctx.fillRect(pad, VIEW_H - 52, 190, 36);
      ctx.strokeStyle = 'rgba(207,174,98,0.4)';
      ctx.strokeRect(pad, VIEW_H - 52, 190, 36);
      ctx.fillStyle = '#e8dcc0';
      this.setFont(ctx, 14, 700);
      ctx.textAlign = 'left';
      let label = t.name;
      if (t.kind === 'item') label += ` ×${p.tools[tool]}`;
      else if (p.cds[tool] > 0) label += ` (${Math.ceil(p.cds[tool])})`;
      ctx.fillText(label, pad + 10, VIEW_H - 28);
      ctx.fillStyle = '#9a8f74';
      this.setFont(ctx, 11);
      ctx.textAlign = 'right';
      ctx.fillText('F استخدام | Tab تبديل', pad + 182, VIEW_H - 28);
      // مؤشر تبريد
      if (t.kind === 'spell' && p.cds[tool] > 0) {
        const frac = p.cds[tool] / t.cd;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(pad, VIEW_H - 52, 190 * frac, 36);
      }
    }
    ctx.textAlign = 'right';

    // المنطقة الحالية (يسار أعلى صغير)
    ctx.fillStyle = 'rgba(232,220,192,0.5)';
    this.setFont(ctx, 12);
    ctx.textAlign = 'left';
    ctx.fillText(Game.world.zone.name, pad + (Input.touchMode ? 52 : 0), 28);
    ctx.textAlign = 'right';
  },

  bar(ctx, x, y, w, h, frac, color, bg) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x + w * (1 - U.clamp(frac, 0, 1)), y, w * U.clamp(frac, 0, 1), h);
  },

  /* شريط الزعيم */
  drawBossBar(ctx) {
    const b = Game.boss;
    if (!b || b.dead) return;
    const w = 520;
    const x = (VIEW_W - w) / 2, y = VIEW_H - 64;
    ctx.fillStyle = '#e8dcc0';
    this.setFont(ctx, 17, 700);
    ctx.textAlign = 'center';
    ctx.fillText(`${b.def.name} — ${b.def.title}`, VIEW_W / 2, y - 8);
    this.bar(ctx, x, y, w, 11, b.hp / b.maxHp, '#a33028', '#3d1410');
    // حالة خاصة
    const status = this.bossStatus(b);
    if (status) {
      ctx.fillStyle = status.color;
      this.setFont(ctx, 13, 700);
      ctx.fillText(status.text, VIEW_W / 2, y + 30);
    }
    // درع حارس الأطلال
    if (b.id === 'ruins_guardian' && b.shield > 0) {
      this.bar(ctx, x + w * 0.2, y + 14, w * 0.6, 5, b.shield / b.shieldMax, '#e8d28a', '#4a4030');
    }
    ctx.textAlign = 'right';
  },

  bossStatus(b) {
    switch (b.id) {
      case 'forest_spirit':
        return b.snareT > 0 ? { text: 'مُقيَّد بالجذور — اضرب الآن!', color: '#9be07c' } : null;
      case 'storm_ice':
        return b.burnT > 0 ? { text: 'الدرع ذائب — اضرب!', color: '#ffae5e' }
          : { text: 'درع الصقيع يصد الضربات… النار تذيبه', color: '#bfe9ff' };
      case 'ruins_guardian':
        if (b.stunnedT > 0) return { text: 'مصعوق — مزّقه!', color: '#ffd98a' };
        return b.shield > 0 ? { text: 'درع سحري… السلاح الثقيل يكسره', color: '#e8d28a' } : null;
      case 'swamp_beast':
        return b.shrouded ? { text: 'يلتئم في غلالته المظلمة… النور يبددها', color: '#9ab86a' }
          : { text: 'الغلالة منقشعة — اضرب!', color: '#ffe9a8' };
      case 'sand_storm':
        if (b.state === 'vulnerable') return { text: 'متجسدة — الضربات المباشرة الآن!', color: '#ffce7a' };
        return b.coreT > 0 ? { text: 'القلب مكشوف!', color: '#ff8a4a' } : { text: 'دوامة لا تُجرَح… انتظر تجسدها', color: '#e8c27a' };
      case 'wandering_shadow':
        return b.snareT > 0 ? { text: 'انكشف — اضرب!', color: '#cfae62' } : { text: 'الفخاخ تمسك به حين يتجسد', color: '#b18cff' };
    }
    return null;
  },

  /* ---------------- لافتات وإشعارات ---------------- */
  drawBanner(ctx) {
    const b = Game.banner;
    if (!b) return;
    const a = b.t < 0.5 ? b.t / 0.5 : (b.t > b.dur - 0.7 ? Math.max(0, (b.dur - b.t) / 0.7) : 1);
    ctx.save();
    ctx.globalAlpha = a;
    if (b.big) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, VIEW_H * 0.3, VIEW_W, 110);
      ctx.strokeStyle = 'rgba(207,174,98,0.7)';
      ctx.beginPath();
      ctx.moveTo(VIEW_W * 0.2, VIEW_H * 0.3); ctx.lineTo(VIEW_W * 0.8, VIEW_H * 0.3);
      ctx.moveTo(VIEW_W * 0.2, VIEW_H * 0.3 + 110); ctx.lineTo(VIEW_W * 0.8, VIEW_H * 0.3 + 110);
      ctx.stroke();
    }
    ctx.fillStyle = b.color || '#e8dcc0';
    ctx.textAlign = 'center';
    this.setFont(ctx, b.big ? 38 : 26, 700);
    ctx.fillText(b.title, VIEW_W / 2, VIEW_H * 0.3 + (b.big ? 52 : 30));
    if (b.sub) {
      ctx.fillStyle = '#cfae62';
      this.setFont(ctx, 16);
      ctx.fillText(b.sub, VIEW_W / 2, VIEW_H * 0.3 + (b.big ? 86 : 60));
    }
    ctx.restore();
    ctx.textAlign = 'right';
  },

  drawToasts(ctx) {
    let y = VIEW_H - 90;
    ctx.textAlign = 'center';
    for (const t of Game.toasts) {
      const a = t.t < 0.3 ? t.t / 0.3 : (t.t > t.dur - 0.5 ? Math.max(0, (t.dur - t.t) / 0.5) : 1);
      ctx.globalAlpha = a;
      this.setFont(ctx, 14, 700);
      const w = ctx.measureText(t.text).width + 30;
      ctx.fillStyle = 'rgba(10,12,16,0.75)';
      ctx.fillRect((VIEW_W - w) / 2, y - 17, w, 24);
      ctx.fillStyle = '#ffe9c8';
      ctx.fillText(t.text, VIEW_W / 2, y);
      y -= 30;
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'right';
  },

  drawPrompt(ctx) {
    if (!Game.prompt) return;
    ctx.textAlign = 'center';
    this.setFont(ctx, 15, 700);
    const text = Input.touchMode ? Game.prompt : `[E] ${Game.prompt}`;
    const w = ctx.measureText(text).width + 36;
    ctx.fillStyle = 'rgba(10,12,16,0.7)';
    ctx.fillRect((VIEW_W - w) / 2, VIEW_H - 152, w, 28);
    ctx.strokeStyle = 'rgba(207,174,98,0.5)';
    ctx.strokeRect((VIEW_W - w) / 2, VIEW_H - 152, w, 28);
    ctx.fillStyle = '#ffe9c8';
    ctx.fillText(text, VIEW_W / 2, VIEW_H - 132);
    ctx.textAlign = 'right';
  },

  /* ---------------- أزرار اللمس ---------------- */
  drawTouch(ctx) {
    if (!Input.touchMode) return;
    ctx.save();
    // العصا
    if (Input.joy.active) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(Input.joy.baseX, Input.joy.baseY, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      const l = Math.min(40, Math.hypot(Input.joy.dx, Input.joy.dy));
      const a = Math.atan2(Input.joy.dy, Input.joy.dx);
      ctx.beginPath();
      ctx.arc(Input.joy.baseX + Math.cos(a) * l, Input.joy.baseY + Math.sin(a) * l, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    // الأزرار
    for (const b of Input.touchBtns) {
      if (Game.mode !== 'play' && b.action !== 'pause' && b.action !== 'interact' && b.action !== 'light') continue;
      ctx.globalAlpha = Input.down[b.action] ? 0.6 : 0.28;
      ctx.fillStyle = '#d8cfb8';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#1a1c22';
      this.setFont(ctx, Math.max(11, b.r * 0.42), 700);
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x, b.y + 5);
    }
    ctx.restore();
    ctx.textAlign = 'right';
  },

  /* ---------------- الشاشات ---------------- */
  drawTitle(ctx) {
    this.bgT += 1 / 60;
    // خلفية متدرجة + ظلال أشجار + جسيمات
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#070c10');
    g.addColorStop(0.6, '#0c1810');
    g.addColorStop(1, '#13261a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // أشجار ظلية
    ctx.fillStyle = 'rgba(5,10,7,0.9)';
    for (let i = 0; i < 14; i++) {
      const tx = (i * 73) % VIEW_W;
      const th = 120 + ((i * 47) % 140);
      ctx.beginPath();
      ctx.moveTo(tx, VIEW_H);
      ctx.lineTo(tx + 16, VIEW_H - th);
      ctx.lineTo(tx + 32, VIEW_H);
      ctx.closePath();
      ctx.fill();
    }
    // جسيمات ضوء
    for (let i = 0; i < 26; i++) {
      const px = (i * 137 + this.bgT * 12 * (1 + i % 3)) % VIEW_W;
      const py = (i * 91 + Math.sin(this.bgT * 0.6 + i) * 24) % VIEW_H;
      ctx.globalAlpha = 0.18 + 0.14 * Math.sin(this.bgT * 2 + i);
      ctx.fillStyle = '#9be07c';
      ctx.beginPath();
      ctx.arc(px, py, 1.8 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // العنوان
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(207,174,98,0.25)';
    this.setFont(ctx, 64, 700);
    ctx.fillText(DATA.strings.title, VIEW_W / 2 + 3, 153);
    ctx.fillStyle = '#e8dcc0';
    ctx.fillText(DATA.strings.title, VIEW_W / 2, 150);
    ctx.fillStyle = '#cfae62';
    this.setFont(ctx, 18);
    ctx.fillText(DATA.strings.subtitle, VIEW_W / 2, 190);
    ctx.textAlign = 'right';

    this.drawMenu(ctx);

    ctx.fillStyle = 'rgba(232,220,192,0.35)';
    this.setFont(ctx, 11);
    ctx.textAlign = 'center';
    ctx.fillText('لعبة سولز-لايك عربية — تعمل في المتصفح', VIEW_W / 2, VIEW_H - 16);
    ctx.textAlign = 'right';
  },

  drawStoryScreen(ctx, lines, t, hint) {
    ctx.fillStyle = '#06070a';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    const shown = Math.floor(t / 0.9);
    let y = VIEW_H / 2 - lines.length * 14 + 10;
    lines.forEach((line, i) => {
      if (i > shown) return;
      const age = t - i * 0.9;
      ctx.globalAlpha = U.clamp(age / 0.8, 0, 1) * 0.95;
      ctx.fillStyle = i === lines.length - 1 ? '#ffd98a' : '#d8cfb8';
      this.setFont(ctx, 17, i === 0 ? 700 : 600);
      ctx.fillText(line, VIEW_W / 2, y);
      y += 28;
    });
    ctx.globalAlpha = 0.5 + Math.sin(t * 3) * 0.2;
    ctx.fillStyle = '#9a8f74';
    this.setFont(ctx, 13);
    ctx.fillText(hint, VIEW_W / 2, VIEW_H - 28);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'right';
  },

  drawHelp(ctx) {
    ctx.fillStyle = 'rgba(6,7,10,0.96)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#e8dcc0';
    ctx.textAlign = 'center';
    this.setFont(ctx, 26, 700);
    ctx.fillText(DATA.strings.helpTitle, VIEW_W / 2, 56);
    ctx.textAlign = 'right';
    let y = 100;
    for (const line of DATA.strings.help) {
      if (line.startsWith('•')) { ctx.fillStyle = '#cfae62'; this.setFont(ctx, 14); }
      else if (line.includes(':')) { ctx.fillStyle = '#d8cfb8'; this.setFont(ctx, 15); }
      else { ctx.fillStyle = '#ffd98a'; this.setFont(ctx, 16, 700); }
      ctx.fillText(line, VIEW_W - 150, y);
      y += line === '' ? 12 : 26;
    }
    ctx.fillStyle = '#9a8f74';
    this.setFont(ctx, 13);
    ctx.textAlign = 'center';
    ctx.fillText('Esc للعودة', VIEW_W / 2, VIEW_H - 22);
    ctx.textAlign = 'right';
  },

  drawDead(ctx, t) {
    ctx.fillStyle = `rgba(10,0,0,${U.clamp(t * 0.8, 0, 0.75)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = U.clamp(t / 0.7, 0, 1);
    ctx.fillStyle = '#a32020';
    ctx.textAlign = 'center';
    this.setFont(ctx, 54, 700);
    ctx.fillText(DATA.strings.youDied, VIEW_W / 2, VIEW_H / 2 + 10);
    const p = Game.player;
    if (Game.flags.drop && Game.flags.drop.amt > 0) {
      ctx.fillStyle = '#cfc4a8';
      this.setFont(ctx, 15);
      ctx.fillText(`سقطت ${Game.flags.drop.amt} ✦ حيث مُتّ — عُد لاستعادتها`, VIEW_W / 2, VIEW_H / 2 + 48);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'right';
  },

  /* ---------------- قوائم اللعب ---------------- */
  openPause() {
    Game.mode = 'pause';
    const S = DATA.strings;
    this.openMenu({
      title: S.paused,
      items: [
        { label: S.pauseMenu[0] },
        { label: S.pauseMenu[1] },
        { label: Sfx.enabled ? S.soundOn : S.soundOff, desc: 'تشغيل/إيقاف المؤثرات' },
        { label: S.pauseMenu[3], desc: 'يُحفظ تقدمك تلقائيًا عند الشعلات' },
      ],
      onPick: (i) => {
        if (i === 0) { Game.mode = 'play'; this.menu = null; }
        else if (i === 1) { Game.helpReturn = 'pause'; Game.mode = 'help'; }
        else if (i === 2) {
          Sfx.setEnabled(!Sfx.enabled);
          Game.flags.settings.sound = Sfx.enabled;
          this.menu.items[2].label = Sfx.enabled ? S.soundOn : S.soundOff;
        }
        else { Save.write(); Game.toTitle(); }
      },
      onBack: () => { Game.mode = 'play'; this.menu = null; },
    });
  },

  openRest() {
    Game.mode = 'rest';
    const S = DATA.strings;
    this.openMenu({
      title: S.bonfireRest + ' — ' + Game.world.zone.name,
      items: [
        { label: S.restMenu[0], desc: 'تستعيد صحتك وقواريرك… وتستيقظ الظلال' },
        { label: S.restMenu[1], desc: 'استبدل الأرواح بقوة دائمة' },
        { label: S.restMenu[2], desc: 'سافر بين الشعلات الموقدة والمناطق المحررة' },
        { label: S.restMenu[3] },
      ],
      onPick: (i) => {
        if (i === 0) { Game.doRest(); this.menu = null; Game.mode = 'play'; }
        else if (i === 1) this.openLevelUp();
        else if (i === 2) this.openTravel();
        else { this.menu = null; Game.mode = 'play'; }
      },
      onBack: () => { this.menu = null; Game.mode = 'play'; },
    });
  },

  openLevelUp() {
    Game.mode = 'levelup';
    const p = Game.player;
    const S = DATA.strings;
    const build = () => {
      const cost = DATA.player.levelCost(p.level);
      const items = Object.keys(p.stats).map((k) => ({
        label: `${S.statNames[k]}: ${p.stats[k]}`,
        note: `+1 → ${cost} ✦`,
        desc: S.statDesc[k],
        disabled: p.souls < cost,
        stat: k,
      }));
      items.push({ label: S.back });
      return items;
    };
    this.openMenu({
      title: `${S.levelUp} — ${S.level} ${p.level}`,
      items: build(),
      footer: () => `أرواحك: ${p.souls} ✦ | ${S.cost}: ${DATA.player.levelCost(p.level)} ✦`,
      onPick: (i) => {
        const it = this.menu.items[i];
        if (!it.stat) { this.openRest(); return; }
        const cost = DATA.player.levelCost(p.level);
        if (p.souls >= cost) {
          p.souls -= cost;
          p.stats[it.stat]++;
          p.level++;
          if (it.stat === 'vit') p.hp = Math.min(p.maxHp(), p.hp + DATA.player.hpPerVit);
          if (it.stat === 'end') p.st = p.maxSt();
          Sfx.play('levelup');
          spawnBurst(p.x, p.y, { n: 24, color: '#ffe9a8', spMax: 160, life: 0.9, glow: true });
          Save.write();
          this.menu.title = `${S.levelUp} — ${S.level} ${p.level}`;
          this.menu.items = build();
        }
      },
      onBack: () => this.openRest(),
    });
  },

  openTravel() {
    Game.mode = 'travel';
    const S = DATA.strings;
    const items = [];
    for (const zid of DATA.zoneOrder) {
      const z = DATA.zones[zid];
      const unlocked = !z.unlock || Game.flags.bosses.includes(z.unlock);
      const lit = Game.flags.lit.includes(zid);
      const cleared = z.boss && Game.flags.bosses.includes(z.boss);
      let note = z.kind === 'main' ? 'منطقة رئيسية' : 'منطقة جانبية';
      if (cleared) note += ' — ✓ استُعيد النور';
      else if (z.boss && unlocked) note += ' — زعيم ينتظر';
      items.push({
        label: unlocked ? `${z.name}${lit ? ' 🔥' : ''}` : S.locked,
        note: unlocked ? note : '',
        desc: unlocked ? z.sub : 'اهزم أسياد الظلال لفتح الطريق',
        disabled: !unlocked || zid === Game.zoneId,
        zid,
      });
    }
    items.push({ label: S.back });
    this.openMenu({
      title: S.travel,
      items,
      onPick: (i) => {
        const it = this.menu.items[i];
        if (!it.zid) { this.openRest(); return; }
        this.menu = null;
        Game.travelTo(it.zid);
      },
      onBack: () => this.openRest(),
    });
  },

  openTitleMenu() {
    const S = DATA.strings;
    const has = Save.load() !== null;
    const items = [];
    if (has) items.push({ label: S.continueGame, act: 'continue' });
    items.push({ label: S.newGame, act: 'new', desc: has ? 'يمحو الحفظ السابق' : undefined });
    items.push({ label: S.howTo, act: 'help' });
    items.push({ label: Sfx.enabled ? S.soundOn : S.soundOff, act: 'sound' });
    this.openMenu({
      title: '',
      items,
      onPick: (i) => {
        const act = this.menu.items[i].act;
        if (act === 'continue') { this.menu = null; Game.continueGame(); }
        else if (act === 'new') { this.menu = null; Game.newGame(); }
        else if (act === 'help') { Game.helpReturn = 'title'; Game.mode = 'help'; }
        else if (act === 'sound') {
          Sfx.setEnabled(!Sfx.enabled);
          this.menu.items[i].label = Sfx.enabled ? S.soundOn : S.soundOff;
        }
      },
    });
  },
};
