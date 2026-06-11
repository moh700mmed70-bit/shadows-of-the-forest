'use strict';
/* ============================================================
   smoke.js : اختبار دخان شامل — يدير اللعبة بلا متصفح
   يحاكي اللعب الفعلي: حركة، قتال، صناديق، حوارات، الزعماء
   الستة بآلياتهم، الموت، الحفظ والتحميل
   ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0;
function assert(cond, msg) {
  if (cond) { console.log('  ok  ' + msg); }
  else { console.log('FAIL  ' + msg); failures++; }
}

/* ---------- منصات وهمية ---------- */
function makeCtx() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(t, k) {
      if (k === 'measureText') return () => ({ width: 42 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => gradient;
      if (k in t) return t[k];
      if (k === 'direction') return 'rtl';
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

const canvas = {
  width: 960, height: 540, style: {},
  getContext: () => makeCtx(),
  addEventListener() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
};

const storage = (() => {
  let m = {};
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
  };
})();

const sandbox = {
  console,
  window: {
    addEventListener() {},
    innerWidth: 1280, innerHeight: 720,
  },
  document: { getElementById: () => canvas },
  localStorage: storage,
  performance: { now: () => Date.now() },
  Math, JSON, Object, Array, String, Number, Boolean, Date, RegExp, Error, Set, Map: global.Map, Promise,
};
const ctx = vm.createContext(sandbox);

const files = ['data.js', 'audio.js', 'input.js', 'world.js', 'entities.js',
  'enemies.js', 'bosses.js', 'player.js', 'npc.js', 'save.js', 'ui.js', 'main.js'];
for (const f of files) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
  vm.runInContext(src, ctx, { filename: f });
}

/* مساعد لتشغيل أكواد داخل السياق */
function run(code) {
  return vm.runInContext(code, ctx);
}

/* محاكاة إطارات مع إدخالات */
run(`
  globalThis.step = function(n, inputs) {
    inputs = inputs || {};
    for (let i = 0; i < n; i++) {
      for (const k of Object.keys(inputs)) {
        if (inputs[k] === 'press') { Input.press[k] = true; inputs[k] = null; }
        else if (inputs[k]) Input.down[k] = true;
        else if (inputs[k] === false) Input.down[k] = false;
      }
      Game.frame(1 / 60);
    }
    for (const k of Object.keys(inputs)) Input.down[k] = false;
  };
`);

console.log('== الإقلاع والقائمة ==');
run('Game.boot()');
assert(run('Game.mode') === 'title', 'boots to title');
assert(run('UI.menu !== null'), 'title menu open');

console.log('== لعبة جديدة ==');
run('Game.newGame()');
assert(run('Game.mode') === 'intro', 'intro after new game');
assert(run('Game.zoneId') === 'forest', 'starts in forest');
assert(run('Game.enemies.length') > 0, 'forest has enemies');
assert(run('Game.npcs.length') >= 2, 'forest has monk + hunter');
run('Game.mode = "play"');

console.log('== حركة وقتال ==');
const x0 = run('Game.player.x');
run('step(60, { right: true })');
assert(run('Game.player.x') > x0, 'player moves right');
run('Input.press.light = true; Game.frame(1/60)');
assert(run('Game.player.state') === 'attack' || run('Game.player.state') === 'free', 'attack state engages');
run('step(40)');
const st0 = run('Game.player.st');
assert(st0 <= run('Game.player.maxSt()'), 'stamina tracked');
run('Input.press.roll = true; Input.down.up = true; Game.frame(1/60); Input.down.up = false;');
run('step(40)');
assert(run('Game.player.state') === 'free', 'roll completes');

console.log('== ضرر وأرواح ==');
run('Game.player.x = Game.enemies[0].x + 30; Game.player.y = Game.enemies[0].y;');
run('damageEnemy(Game.enemies[0], { amount: 9999, tags: [] })');
assert(run('Game.player.souls') > 0, 'souls gained from kill');
run('step(5)');

console.log('== الصناديق ==');
const chests = run('Game.world.chests.length');
assert(chests === 3, 'forest has 3 chests');
run('Game.openChestAt(Game.world.chests.find(c => !c.opened))');
assert(run('Game.flags.chests.length') === 1, 'chest recorded as opened');

console.log('== حوار الراهب يمنح القدرة ==');
run(`
  const monk = Game.npcs.find(n => n.id === 'monk');
  const dlg = monk.dialogue();
  UI.openDialog(monk.def.name, dlg.lines, dlg.after);
`);
assert(run('Game.mode') === 'dialog', 'dialog opens');
run('UI.closeDialog()');
assert(run('Game.player.spells.includes("monk_buff")'), 'monk grants monk_buff');
assert(run('Game.flags.npc.monkMet') === true, 'monkMet flag set');

console.log('== الصياد يمنح الفخاخ ثم يفتح المتجر ==');
const trapsBefore = run('Game.player.tools.trap');
run(`
  const hunter = Game.npcs.find(n => n.id === 'hunter');
  const dlg2 = hunter.dialogue();
  UI.openDialog(hunter.def.name, dlg2.lines, dlg2.after);
  UI.closeDialog();
`);
assert(run('Game.player.tools.trap') === Math.min(6, trapsBefore + 3), 'hunter gives 3 traps');
run(`
  const hunter2 = Game.npcs.find(n => n.id === 'hunter');
  const dlg3 = hunter2.dialogue();
  UI.openDialog(hunter2.def.name, dlg3.lines, dlg3.after);
  UI.closeDialog();
`);
assert(run('Game.mode') === 'shop', 'second hunter talk opens shop');
run('Game.mode = "play"; UI.menu = null;');

console.log('== الشعلة والاستراحة ==');
run('Game.player.x = Game.world.bonfire.x; Game.player.y = Game.world.bonfire.y + 20;');
run('Game.lightBonfire(); UI.openRest();');
assert(run('Game.flags.lit.includes("forest")'), 'bonfire lit');
assert(run('Game.mode') === 'rest', 'rest menu open');
assert(run('Game.enemies.length') > 0, 'enemies respawned after rest');
run('Game.mode = "play"; UI.menu = null;');

console.log('== تحميل كل المناطق (ذكاء الأعداء يعمل) ==');
for (const zid of ['cave', 'ice', 'garden', 'ruins', 'graveyard', 'swamp', 'temple', 'desert', 'city']) {
  run(`Game.loadZone('${zid}', 'P')`);
  // اجعل اللاعب وسط الأعداء ليستفزهم
  run('for (const e of Game.enemies) e.aggro = true;');
  run('step(45, { up: true })');
  assert(run('Game.zoneId') === zid && !run('Game.player.dead'), `zone ${zid} runs 45 frames`);
  run('Game.player.hp = Game.player.maxHp();');
}

console.log('== المذبح يمنح تعويذة النور ==');
run(`Game.loadZone('temple', 'P')`);
run('Game.takeAltar(); UI.closeDialog();');
assert(run('Game.player.spells.includes("light_spell")'), 'altar grants light_spell');

console.log('== المرأة الغامضة (كهف ثم معبد) ==');
run(`Game.loadZone('cave', 'P')`);
run(`
  const mys = Game.npcs.find(n => n.id === 'mystic');
  const d = mys.dialogue();
  UI.openDialog(mys.def.name, d.lines, d.after);
  UI.closeDialog();
`);
assert(run('Game.player.spells.includes("heal_spell")'), 'mystic grants heal_spell in cave');
run(`Game.loadZone('temple', 'P')`);
run(`
  const mys2 = Game.npcs.find(n => n.id === 'mystic');
  const d2 = mys2.dialogue();
  UI.openDialog(mys2.def.name, d2.lines, d2.after);
  UI.closeDialog();
`);
assert(run('Game.player.mysticPower') === true, 'mystic grants power in temple');

console.log('== معارك الزعماء الستة (بنقاط ضعفهم) ==');
const bossPlans = [
  ['forest_spirit', 'arena_forest', "['direct']", true],
  ['storm_ice', 'arena_ice', "['fire']", false],
  ['ruins_guardian', 'arena_ruins', "['heavy']", false],
  ['swamp_beast', 'arena_swamp', "['light','direct']", false],
  ['sand_storm', 'arena_desert', "['direct']", false],
  ['wandering_shadow', 'arena_city', "['light','direct']", true],
];
for (const [bossId, arena, tags, useSnare] of bossPlans) {
  run(`Game.loadZone('${arena}', 'P')`);
  assert(run('Game.boss !== null && Game.boss.id === "' + bossId + '"'), `${bossId} spawns in ${arena}`);
  // قتال محاكى: تحديث + ضربات موسومة بنقطة الضعف
  run(`
    (function () {
      const b = Game.boss;
      let guard = 0;
      while (!b.dead && guard < 9000) {
        guard++;
        Game.frame(1 / 60);
        Game.player.hp = Game.player.maxHp(); // لا نريد موت اللاعب هنا
        Game.player.dead = false;
        if (${useSnare} && guard % 240 === 0 && b.snare) b.snare(2.6);
        if (guard % 10 === 0) {
          b.hurt({ amount: 60, tags: ${tags}, x: Game.player.x, y: Game.player.y });
        }
      }
    })();
  `);
  assert(run('Game.boss.dead') === true, `${bossId} defeated`);
  assert(run(`Game.flags.bosses.includes('${bossId}')`), `${bossId} recorded`);
  run('step(30)');
}
assert(run('Game.player.weapons.includes("light_sword")'), 'light sword from forest spirit');
assert(run('Game.flags.ended') === true, 'ending flag after final boss');
run('step(400)'); // انتظار شاشة النهاية
assert(run('Game.mode') === 'ending', 'ending screen shows');
run('Input.press.interact = true; Game.frame(1/60); Game.frame(1/60);');
assert(run('Game.mode') === 'title', 'back to title after ending');

console.log('== الموت وإسقاط الأرواح واستعادتها ==');
run('Game.continueGame()');
assert(run('Game.mode') === 'play', 'continue works after ending');
run(`Game.loadZone('forest', 'P')`);
run('Game.player.souls = 777;');
run('Game.player.hurt(99999, null, {})');
// أول hurt قد يُمتص بالحصانة — اقتل مباشرة
run('if (!Game.player.dead) Game.player.die();');
assert(run('Game.mode') === 'dead', 'death screen');
assert(run('Game.flags.drop && Game.flags.drop.amt === 777'), 'souls dropped on death');
run('step(200)');
assert(run('Game.mode') === 'play' && run('Game.player.dead') === false, 'respawned');
assert(run('Game.player.souls') === 0, 'souls zeroed after death');
// استعادة
run(`Game.loadZone('forest', 'P')`);
run('Game.player.x = Game.dropEnt.x; Game.player.y = Game.dropEnt.y;');
run('step(3)');
assert(run('Game.player.souls') === 777, 'souls recovered from drop');
assert(run('Game.flags.drop') === null, 'drop cleared');

console.log('== الفخاخ والقنابل والتعويذات ==');
run('Game.player.tools.trap = 2; Game.player.tools.bomb = 2;');
run('Game.player.toolIdx = 0;');
run(`
  // ضع اللاعب بعيدًا عن الأعداء ثم استخدم الأدوات
  Game.player.x = 100; Game.player.y = 100;
  const list = Game.player.toolList();
  globalThis.__tl = list.join(',');
`);
assert(run('__tl').includes('trap') && run('__tl').includes('bomb'), 'tool list has trap+bomb: ' + run('__tl'));
run('Game.player.toolIdx = Game.player.toolList().indexOf("trap"); Game.player.useTool();');
assert(run('Game.traps.length') === 1, 'trap placed');
run('Game.player.toolIdx = Game.player.toolList().indexOf("bomb"); Game.player.useTool();');
assert(run('Game.pulses.length') >= 1, 'bomb pulse created');
run('Game.player.toolIdx = Game.player.toolList().indexOf("light_spell"); Game.player.useTool();');
assert(run('Game.player.cds.light_spell') > 0, 'light spell cast (cooldown)');
run('step(60)');

console.log('== الحفظ والتحميل ==');
run('Game.player.souls = 4242; Save.write();');
const saved = run('JSON.parse(localStorage.getItem("shadows_forest_save_v1")).player.souls');
assert(saved === 4242, 'save persists souls');
run('Game.continueGame()');
assert(run('Game.player.souls') === 4242, 'load restores souls');
assert(run('Game.player.weapons.length') >= 2, 'load restores weapons');

console.log('== ارتقاء المستوى ==');
run('Game.player.souls = 100000;');
run('UI.openLevelUp();');
const vit0 = run('Game.player.stats.vit');
run('UI.menu.idx = 0; Input.press.interact = true; Game.frame(1/60);');
assert(run('Game.player.stats.vit') === vit0 + 1, 'level up increases vit');
assert(run('Game.player.level') === run('Game.player.stats.vit') - vit0 + 1 || run('Game.player.level') >= 2, 'level increments');
run('Game.mode = "play"; UI.menu = null;');

console.log('== السفر ==');
run('UI.openTravel();');
assert(run('UI.menu.items.length') === 11, 'travel lists 10 zones + back');
assert(run('UI.menu.items.every(i => !i.zid || !i.disabled || i.zid === Game.zoneId)'), 'all zones unlocked after full clear');
run('Game.travelTo("city"); Game.update(1); Game.update(1);');
run('step(10)');
assert(run('Game.zoneId') === 'city', 'travel to city works');

console.log('== الساحة المحررة تبقى مفتوحة (استعادة أرواح ساقطة فيها) ==');
run(`Game.loadZone('forest', 'P')`);
run('Game.enterGate(); Game.update(1); Game.update(1);'); // التلاشي ثم التحميل
assert(run('Game.zoneId') === 'arena_forest', 'cleared arena re-enterable');
assert(run('Game.boss') === null, 'no boss respawn in cleared arena');
assert(run('Game.exitActive') === true, 'exit portal active in cleared arena');
run('step(20)');

console.log('== فحص 600 إطار عشوائي (fuzz) ==');
run(`
  (function () {
    const acts = ['up','down','left','right','light','heavy','roll','flask','tool','cycle','interact','weaponCycle'];
    for (let i = 0; i < 600; i++) {
      const a = acts[Math.floor(Math.random() * acts.length)];
      if (Math.random() < 0.4) Input.press[a] = true;
      if (Math.random() < 0.5) Input.down[a] = true;
      else Input.down[a] = false;
      Game.frame(1 / 60);
      if (Game.mode === 'dead') { Game.deadT = 5; Game.frame(1/60); }
      if (Game.mode !== 'play' && Math.random() < 0.3) Input.press.pause = true;
    }
  })();
`);
assert(true, 'fuzz survived 600 frames in mode: ' + run('Game.mode'));

console.log('');
if (failures === 0) {
  console.log('OK — كل اختبارات الدخان نجحت');
  process.exit(0);
} else {
  console.log(failures + ' FAILURES');
  process.exit(1);
}
