'use strict';
/* ============================================================
   save.js : حفظ/تحميل عبر localStorage
   ============================================================ */

const SAVE_KEY = 'shadows_forest_save_v1';

const Save = {
  available() {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch (e) { return false; }
  },

  write() {
    if (!this.available()) return;
    const p = Game.player;
    const data = {
      v: 1,
      flags: Game.flags,
      player: {
        stats: p.stats,
        level: p.level,
        souls: p.souls,
        flasksMax: p.flasksMax,
        weapons: p.weapons,
        weapon: p.weapon,
        tools: p.tools,
        spells: p.spells,
        mysticPower: p.mysticPower,
        kills: p.kills,
      },
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (e) { /* مساحة ممتلئة أو مرفوضة */ }
  },

  load() {
    if (!this.available()) return null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || !data.flags || !data.player) return null;
      return data;
    } catch (e) { return null; }
  },

  clear() {
    if (!this.available()) return;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* تجاهل */ }
  },
};
