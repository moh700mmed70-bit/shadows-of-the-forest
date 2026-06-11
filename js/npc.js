'use strict';
/* ============================================================
   npc.js : الراهب الحكيم، الصياد، المرأة الغامضة
   ============================================================ */

class NPC {
  constructor(id, x, y) {
    this.id = id;
    this.def = DATA.npcs[id];
    this.x = x; this.y = y;
    this.r = 12;
    this.bob = U.rand(0, 9);
  }

  update(dt) {
    this.bob += dt * 2;
  }

  /* بناء الحوار حسب حالة التقدم */
  dialogue() {
    const F = Game.flags;
    const zoneId = Game.world.zone.parent || Game.zoneId;

    if (this.id === 'monk') {
      if (!F.npc.monkMet) {
        return {
          lines: DATA.dialog.monk_first,
          after: () => {
            F.npc.monkMet = true;
            Game.grantSpell('monk_buff');
          },
        };
      }
      const zone = DATA.zones[Game.zoneId];
      if (zone.boss && !F.bosses.includes(zone.boss) && DATA.dialog.monk_hint[Game.zoneId]) {
        return { lines: DATA.dialog.monk_hint[Game.zoneId] };
      }
      return { lines: DATA.dialog.monk_repeat };
    }

    if (this.id === 'hunter') {
      if (!F.npc.hunterMet) {
        return {
          lines: DATA.dialog.hunter_first,
          after: () => {
            F.npc.hunterMet = true;
            Game.player.tools.trap = Math.min(DATA.tools.trap.max, Game.player.tools.trap + 3);
            Game.toast(DATA.strings.got + ': فخ شائك ×3');
            Sfx.play('pickup');
          },
        };
      }
      const hintIdx = F.npc.hunterHints || 0;
      const lines = [...DATA.dialog.hunter_repeat];
      if (hintIdx < DATA.dialog.hunter_hints.length) {
        lines.push(DATA.dialog.hunter_hints[hintIdx]);
        F.npc.hunterHints = hintIdx + 1;
      }
      return { lines, after: () => UI.openShop() };
    }

    if (this.id === 'mystic') {
      if (zoneId === 'cave' && !F.npc.mysticHeal) {
        return {
          lines: DATA.dialog.mystic_cave,
          after: () => {
            F.npc.mysticHeal = true;
            Game.grantSpell('heal_spell');
          },
        };
      }
      if (zoneId === 'temple' && !F.npc.mysticPower) {
        return {
          lines: DATA.dialog.mystic_temple,
          after: () => {
            F.npc.mysticPower = true;
            Game.player.mysticPower = true;
            Game.toast(DATA.strings.newAbility + ': تعزيز القوة (+12٪ ضرر دائم)');
            Sfx.play('levelup');
          },
        };
      }
      return { lines: DATA.dialog.mystic_repeat };
    }
    return { lines: ['...'] };
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(this.bob) * 1.2);

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (this.id === 'monk') {
      // راهب جالس برداء بني
      ctx.fillStyle = '#6e5a3a';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(11, 0, 8, 10);
      ctx.lineTo(-8, 10);
      ctx.quadraticCurveTo(-11, 0, 0, -14);
      ctx.fill();
      ctx.fillStyle = '#d8b890';
      ctx.beginPath();
      ctx.arc(0, -10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // هالة خفيفة
      ctx.globalAlpha = 0.25 + Math.sin(this.bob * 2) * 0.1;
      ctx.strokeStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(0, -10, 8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.id === 'hunter') {
      // صياد بقلنسوة خضراء وقوس
      ctx.strokeStyle = '#8a7747';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-7, -2, 9, Math.PI * 0.3, Math.PI * 1.4);
      ctx.stroke();
      ctx.fillStyle = '#3d5230';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c3d24';
      ctx.beginPath();
      ctx.moveTo(-6, -10);
      ctx.lineTo(6, -10);
      ctx.lineTo(0, -18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8b890';
      ctx.beginPath();
      ctx.arc(0, -8, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // المرأة الغامضة: طيف بنفسجي
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#4a3a6e';
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.quadraticCurveTo(10, -2, 7, 12);
      ctx.quadraticCurveTo(0, 8, -7, 12);
      ctx.quadraticCurveTo(-10, -2, 0, -16);
      ctx.fill();
      ctx.fillStyle = '#c8b8e8';
      ctx.beginPath();
      ctx.arc(0, -11, 4, 0, Math.PI * 2);
      ctx.fill();
      if (U.chance(0.15)) {
        spawnBurst(this.x + U.rand(-8, 8), this.y + U.rand(-6, 8), { n: 1, color: '#8a7bd8', spMax: 20, life: 0.8, size: 2 });
      }
    }
    ctx.restore();
  }
}
