'use strict';
/* ============================================================
   input.js : لوحة المفاتيح + الفأرة + اللمس (عصا افتراضية وأزرار)
   ============================================================ */

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyJ: 'light', KeyZ: 'light',
  KeyK: 'heavy', KeyX: 'heavy',
  Space: 'roll', ShiftLeft: 'roll', ShiftRight: 'roll',
  KeyE: 'interact', Enter: 'interact',
  KeyQ: 'flask', KeyR: 'flask',
  KeyF: 'tool',
  Tab: 'cycle', KeyC: 'cycle',
  KeyV: 'weaponCycle',
  Digit1: 'w1', Digit2: 'w2', Digit3: 'w3', Digit4: 'w4',
  Escape: 'pause', KeyP: 'pause',
  KeyH: 'help',
  KeyM: 'mute',
};

const Input = {
  down: {},        // أفعال مضغوطة حاليًا
  press: {},       // أفعال ضُغطت هذه اللحظة (حافة)
  anyPress: false,
  mouse: { x: 480, y: 270, down: false, rdown: false, moved: 0 },
  clicks: [],      // نقرات للواجهة [{x,y}]
  touchMode: false,
  joy: { active: false, id: -1, baseX: 0, baseY: 0, dx: 0, dy: 0 },
  touchBtns: [],   // تُملأ في layoutTouch
  canvas: null,
  scale: 1, offX: 0, offY: 0,

  init(canvas) {
    this.canvas = canvas;
    if (typeof window === 'undefined' || !window.addEventListener) return;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      Sfx.init(); Sfx.resume();
      const a = KEYMAP[e.code];
      if (a) {
        if (!this.down[a]) this.press[a] = true;
        this.down[a] = true;
        e.preventDefault();
      }
      this.anyPress = true;
    });
    window.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (a) this.down[a] = false;
    });
    window.addEventListener('blur', () => { this.down = {}; });

    canvas.addEventListener('mousemove', (e) => {
      const p = this.toCanvas(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y;
      this.mouse.moved = 0.001;
    });
    canvas.addEventListener('mousedown', (e) => {
      Sfx.init(); Sfx.resume();
      const p = this.toCanvas(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y;
      if (e.button === 0) {
        this.mouse.down = true;
        if (!this.down.light) this.press.light = true;
        this.down.light = true;
        this.clicks.push({ x: p.x, y: p.y });
      } else if (e.button === 2) {
        this.mouse.rdown = true;
        if (!this.down.heavy) this.press.heavy = true;
        this.down.heavy = true;
      }
      this.anyPress = true;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouse.down = false; this.down.light = false; }
      if (e.button === 2) { this.mouse.rdown = false; this.down.heavy = false; }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    /* ---- اللمس ---- */
    canvas.addEventListener('touchstart', (e) => {
      Sfx.init(); Sfx.resume();
      this.touchMode = true;
      this.anyPress = true;
      for (const t of e.changedTouches) {
        const p = this.toCanvas(t.clientX, t.clientY);
        if (p.x < VIEW_W * 0.42 && !this.joy.active) {
          this.joy.active = true; this.joy.id = t.identifier;
          this.joy.baseX = p.x; this.joy.baseY = p.y;
          this.joy.dx = 0; this.joy.dy = 0;
        } else {
          const btn = this.btnAt(p.x, p.y);
          if (btn) {
            btn.touchId = t.identifier;
            if (!this.down[btn.action]) this.press[btn.action] = true;
            this.down[btn.action] = true;
          } else {
            this.clicks.push({ x: p.x, y: p.y });
          }
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          const p = this.toCanvas(t.clientX, t.clientY);
          this.joy.dx = p.x - this.joy.baseX;
          this.joy.dy = p.y - this.joy.baseY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          this.joy.active = false; this.joy.dx = 0; this.joy.dy = 0;
        }
        for (const btn of this.touchBtns) {
          if (btn.touchId === t.identifier) { this.down[btn.action] = false; btn.touchId = null; }
        }
      }
      e.preventDefault();
    };
    canvas.addEventListener('touchend', endTouch, { passive: false });
    canvas.addEventListener('touchcancel', endTouch, { passive: false });

    this.layoutTouch();
  },

  /* تحويل إحداثيات النافذة → إحداثيات الكانفس الداخلية */
  toCanvas(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (cx - r.left) * (VIEW_W / Math.max(1, r.width)),
      y: (cy - r.top) * (VIEW_H / Math.max(1, r.height)),
    };
  },

  layoutTouch() {
    const bx = VIEW_W - 70, by = VIEW_H - 70;
    this.touchBtns = [
      { action: 'light',    label: 'هجوم',  x: bx,       y: by,       r: 38 },
      { action: 'heavy',    label: 'ثقيل',  x: bx - 86,  y: by + 6,   r: 30 },
      { action: 'roll',     label: 'تدحرج', x: bx - 40,  y: by - 78,  r: 32 },
      { action: 'flask',    label: 'قارورة', x: bx - 124, y: by - 64, r: 26 },
      { action: 'tool',     label: 'أداة',  x: bx - 188, y: by - 6,   r: 26 },
      { action: 'cycle',    label: '↺',     x: bx - 188, y: by - 64,  r: 18 },
      { action: 'interact', label: 'تفاعل', x: bx + 10,  y: by - 92,  r: 24 },
      { action: 'pause',    label: '❚❚',    x: 40,       y: 36,       r: 20 },
    ];
  },

  btnAt(x, y) {
    for (const b of this.touchBtns) {
      const dx = x - b.x, dy = y - b.y;
      if (dx * dx + dy * dy <= (b.r + 8) * (b.r + 8)) return b;
    }
    return null;
  },

  /* متجه الحركة */
  axis() {
    let x = 0, y = 0;
    if (this.down.left) x -= 1;
    if (this.down.right) x += 1;
    if (this.down.up) y -= 1;
    if (this.down.down) y += 1;
    if (this.joy.active) {
      const len = Math.hypot(this.joy.dx, this.joy.dy);
      if (len > 12) { x = this.joy.dx / len; y = this.joy.dy / len; }
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  },

  pressed(a) { return !!this.press[a]; },
  held(a) { return !!this.down[a]; },

  /* نهاية الإطار: مسح الحوافّ */
  endFrame(dt) {
    this.press = {};
    this.clicks.length = 0;
    this.anyPress = false;
    this.mouse.moved += dt;
  },
};
