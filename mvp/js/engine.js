/* 梁山客星 MVP · 引擎层（纯逻辑，无DOM依赖，node可加载）
 * R3：布防制——一旬=一个并行布防阶段。
 *   点位（常驻/随机/章回）同时挂在地图上；好汉派出即驻外，一旬不可兼差；
 *   威望=同时在外容量（∑effectiveCost≤prestige）；银两用于点位开销·月薪·结交（好汉派人免扣）；
 *   settleXun统一掷骰结算所有点位，随机点位无人处理按ignore计后果。
 */
'use strict';
(function (root) {
  const D = (typeof require !== 'undefined') ? require('./data.js') : root.DATA;
  const { HEROES, WINDOWS, EVENTS, STATIONS, MAINLINE, ENDINGS, CFG } = D;

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function newGame(seed) {
    const rng = makeRng(seed || Date.now());
    const heroes = {};
    ['chaogai', 'liutang', 'baisheng'].forEach(id => { heroes[id] = JSON.parse(JSON.stringify(HEROES[id])); });
    return {
      seed: seed || 0,
      xun: 1, phase: 'plan', // plan布防 -> settle统一结算 -> ending
      prestige: CFG.startPrestige, prestigeUsed: 0,
      grain: CFG.startGrain, axis: CFG.startAxis,
      heroes, roster: ['chaogai', 'liutang', 'baisheng'],
      labor: { men: 0, soldiers: 0 }, // v0.7人力池：庄客/兵，不占威望
      windows: WINDOWS.map(w => ({ ...w, state: 'pending', cooldownUntil: 0 })),
      spots: [],       // 本旬点位实例 {uid,kind,data,assigned:[],laborN,resolved}
      mainChoice: null,
      flags: {}, log: [], monthReport: null, ending: null,
      _rng: rng
    };
  }

  /* —— 人力卡（v0.7）：虚拟id L0..L11，全维度1，不占威望 —— */
  function laborIds(g) {
    const n = g.labor.men + g.labor.soldiers, out = [];
    for (let i = 0; i < Math.min(n, CFG.laborCap); i++) out.push('L' + i);
    return out;
  }
  function isLabor(id) { return typeof id === 'string' && id[0] === 'L'; }
  function laborAttr(g, id) { return +id.slice(1) < g.labor.soldiers ? 3 : 1; } // 兵在前（id序）
  function unitAttr(g, id, key) { return isLabor(id) ? laborAttr(g, id) : g.heroes[id].attrs[key]; }
  function unitName(g, id) { return isLabor(id) ? (+id.slice(1) < g.labor.soldiers ? '兵' : '庄客') : g.heroes[id].name; }
  function laborPool(g) { return g.labor.men + g.labor.soldiers; }
  function addLabor(g, men, soldiers) {
    g.labor.men += men || 0; g.labor.soldiers += soldiers || 0;
    const over = laborPool(g) - CFG.laborCap;
    if (over > 0) { g.labor.men = Math.max(0, g.labor.men - over); } // 超上限先减庄客
  }

  /* —— 属性/成本 —— */
  function effectiveCost(g, id) {
    const h = g.heroes[id];
    const disc = Math.min(CFG.favorDiscountMax, h.favor / 100 * CFG.favorDiscountMax);
    return Math.max(1, Math.round(h.cost * (1 - disc)));
  }
  function budgetLeft(g) { return g.prestige - g.prestigeUsed; }
  function busyHeroes(g) {
    const s = new Set();
    g.spots.forEach(sp => sp.assigned.forEach(id => s.add(id)));
    return s;
  }
  function freeHeroes(g) { const b = busyHeroes(g); return g.roster.filter(id => !b.has(id)); }

  /* —— 骰子判定 v0.7：骰面=领队关键属性 d(attr)，助手+floor(attr/4)，人力+1/张 —— */
  function diceProfile(g, ev, ids) {
    const key = ev.key || 'yong';
    const heroIds = ids.filter(id => !isLabor(id));
    const laborN = ids.length - heroIds.length;
    let leader, sides, leadVal;
    if (ev.manpowerOnly || !heroIds.length) {
      leader = ids[0]; sides = CFG.laborDie; leadVal = 0; // 杂务：人力凑出的粗糙执行力，固定d6
    } else {
      leader = heroIds[0];
      heroIds.forEach(id => { if (g.heroes[id].attrs[key] > g.heroes[leader].attrs[key]) leader = id; });
      sides = g.heroes[leader].attrs[key]; leadVal = sides;
    }
    const helpers = heroIds.filter(id => id !== leader);
    const assist = Math.min(helpers.length, 2) > 0
      ? helpers.slice(0, 2).reduce((s, id) => s + Math.floor(g.heroes[id].attrs[key] / CFG.assistDiv), 0) : 0;
    const laborAssist = Math.min(laborN, CFG.laborAssistMax) * CFG.laborAssist;
    const covered = [...new Set(heroIds.map(id => g.heroes[id].tag).filter(t => ev.tags.includes(t)))];
    const dcCut = covered.length * CFG.dcTagCut;
    const dc = Math.max(2, ev.dc - dcCut);
    const bonus = assist + laborAssist;
    let yunHero = null; // 福佑只看好汉（人力运1不触发）
    heroIds.forEach(id => { if (g.heroes[id].attrs.yun >= CFG.rerollYun && (!yunHero || g.heroes[id].attrs.yun > g.heroes[yunHero].attrs.yun)) yunHero = id; });
    const reroll = !!yunHero;
    const need = dc - bonus;
    // P(成)=P(d≥need)，1必败/满值必成已含；期望=sides均值+bonus
    let p1 = (sides - Math.max(2, need) + 1) / sides;
    p1 = Math.max(1 / sides, Math.min((sides - 1) / sides, p1));
    const p = reroll ? 1 - (1 - p1) * (1 - p1) : p1;
    const pc = Math.max(CFG.pClamp[0], Math.min(CFG.pClamp[1], p));
    return { key, leader, leadVal, sides, assist, laborAssist, dc, dcCut, bonus, reroll, yunHero, covered,
      total: Math.round(pc * 100),
      parts: { dc0: ev.dc, dcCut, leadVal, assist, laborAssist, need, p1: Math.round(p1 * 100),
        mean: (sides + 1) / 2 + bonus, lo: 1 + bonus, hi: sides + bonus } };
  }
  function successCalc(g, ev, ids) {
    const prof = diceProfile(g, ev, ids);
    return { total: prof.total, parts: prof.parts };
  }
  function rollDice(g, ev, ids) {
    const prof = diceProfile(g, ev, ids);
    const d1 = 1 + Math.floor(g._rng() * prof.sides);
    const t1 = d1 + prof.bonus;
    let win = d1 === prof.sides ? true : d1 === 1 ? false : t1 >= prof.dc;
    let d2 = null, t2 = null, rerolled = false;
    if (!win && prof.reroll) {
      rerolled = true;
      d2 = 1 + Math.floor(g._rng() * prof.sides);
      t2 = d2 + prof.bonus;
      win = d2 === prof.sides ? true : d2 === 1 ? false : t2 >= prof.dc;
    }
    return { win, prof, d1, t1, d2, t2, rerolled };
  }

  /* —— 好感 —— */
  function favorAccount(g, ev, ids) {
    const acc = [];
    ids.forEach(id => {
      if (isLabor(id)) return; // 人力无喜恶
      const h = g.heroes[id];
      const kind = ev.favorKind || (ev.key === 'yong' ? 'fight' : ev.key === 'zhi' ? 'scheme' : 'spy');
      let d = 3;
      if (h.likes.includes(kind)) d = 6;
      else if (h.hates.includes(kind)) d = -6;
      acc.push({ id, name: h.name, delta: d * CFG.dispatchFavorMult });
    });
    return acc;
  }
  function applyFavor(g, acc) {
    acc.forEach(a => { const h = g.heroes[a.id]; h.favor = Math.max(0, Math.min(100, h.favor + a.delta)); });
  }
  function drift(g) {
    const changes = [];
    g.roster.forEach(id => {
      const h = g.heroes[id];
      const dist = Math.abs(g.axis - h.anchor);
      const delta = Math.round((50 - dist * CFG.favorDriftK) * 2 - 1);
      const before = h.favor;
      h.favor = Math.max(0, Math.min(100, h.favor + delta));
      if (h.favor !== before) changes.push({ id, name: h.name, delta: h.favor - before });
    });
    return changes;
  }
  function pushLog(g, text) { g.log.push({ xun: g.xun, text }); }
  function clampAxis(v) { return Math.max(-100, Math.min(100, v)); }

  /* —— 开旬：挂点位 —— */
  function startXun(g) {
    g.prestigeUsed = 0;
    g.prestige = Math.max(CFG.prestigeFloor, g.prestige + (g.xun > 1 ? CFG.prestigeRecover : 0));
    g.roster.forEach(id => { const h = g.heroes[id]; h.stamina = Math.min(h.maxStamina, h.stamina + 1); });
    g.windows.forEach(w => {
      if (w.state === 'open') { w.state = 'left'; w.cooldownUntil = g.xun + CFG.windowCooldown;
        pushLog(g, '【聚义】那位来人等了一旬，不见回音，拂袖走了。日后再有消息。'); }
    });
    const next = g.windows.slice().sort((a, b) => a.order - b.order)
      .find(w => w.state === 'pending' || (w.state === 'left' && g.xun >= w.cooldownUntil));
    if (next) next.state = 'open';

    g.spots = []; g.mainChoice = null; let uid = 0;
    const main = MAINLINE.find(m => m.xun === g.xun && !g.flags['main_' + m.xun]);
    if (main) g.spots.push({ uid: uid++, kind: 'main', data: main, assigned: [], resolved: false });
    STATIONS.forEach(s => g.spots.push({ uid: uid++, kind: 'station', data: s, assigned: [], resolved: false }));
    const pool = EVENTS.slice();
    for (let i = 0; i < CFG.eventsPerXun && pool.length; i++) {
      const idx = Math.floor(g._rng() * pool.length);
      g.spots.push({ uid: uid++, kind: 'event', data: pool.splice(idx, 1)[0], assigned: [], resolved: false });
    }
    g.phase = 'plan';
    return g.spots;
  }

  function spotById(g, uid) { return g.spots.find(s => s.uid === uid) || null; }
  function climaxPlan(g, main) {
    const key = g.flags.plan_force ? 'force' : 'scheme';
    return main.plans ? main.plans[key] : main;
  }
  function spotEv(g, sp) { return sp.kind === 'main' ? climaxPlan(g, sp.data) : sp.data; }

  /* —— 章回抉择（不占派遣） —— */
  function resolveMain(g, uid, optIdx) {
    const sp = spotById(g, uid);
    if (!sp || sp.kind !== 'main' || sp.data.kind === 'climax') return { error: '此点位非抉择' };
    if (g.mainChoice) return { error: '本旬章回已决' };
    const opt = sp.data.choice[optIdx];
    g.axis = clampAxis(g.axis + (opt.axis || 0));
    g.prestige = Math.max(CFG.prestigeFloor, g.prestige + (opt.prestige || 0));
    g.grain += opt.grain || 0;
    if (opt.flag) g.flags[opt.flag] = true;
    g.flags['main_' + sp.data.xun] = true;
    g.mainChoice = { title: sp.data.title, label: opt.label };
    sp.resolved = true;
    pushLog(g, '【主线】' + sp.data.title + '：' + opt.label);
    return { ok: true, opt };
  }

  /* —— 布防：派人/撤人（v0.7：好汉派人免扣银；点位cost一次性开销；人力不占威望） —— */
  function validateAssign(g, sp, ids) {
    if (!ids.length || ids.length > (sp.data.max || 3)) return '派驻1-' + (sp.data.max || 3) + '人';
    const busy = busyHeroes(g);
    const heroIds = ids.filter(id => !isLabor(id));
    const laborN = ids.length - heroIds.length;
    if (sp.data.manpowerOnly && heroIds.length) return '杂务只收庄客，好汉不屑干这个';
    if (sp.kind === 'main' && sp.data.kind === 'climax' && laborN) return '举事只收好汉，庄客顶不上';
    if (laborN > (sp.data.labor || 0)) return '此点位用不上这许多庄客';
    if (laborN > laborPool(g)) return '庄客不足';
    let cost = 0;
    for (const id of heroIds) {
      if (!g.roster.includes(id)) return '此人尚未入伙';
      if (busy.has(id) && !sp.assigned.includes(id)) return g.heroes[id].name + '已派驻他处（一旬不可兼差）';
      cost += effectiveCost(g, id);
    }
    const otherUsed = g.prestigeUsed - sp.assigned.filter(id => !isLabor(id)).reduce((s, id) => s + effectiveCost(g, id), 0);
    if (otherUsed + cost > g.prestige) return '威望不足（在外共需' + (otherUsed + cost) + '，上限' + g.prestige + '）';
    const otherCost = sp.assigned.length ? (sp.data.cost || 0) : 0; // 改派时旧开销已扣
    if (g.grain + otherCost < (sp.data.cost || 0)) return '银两不足（此点位开销需' + (sp.data.cost || 0) + '）';
    return null;
  }

  /* 派人：点位开销即扣（好汉本身免扣）；威望占用登记；一旬内可撤回 */
  function assign(g, uid, ids) {
    const sp = spotById(g, uid);
    if (!sp || sp.resolved) return { error: '点位不可派' };
    if (sp.kind === 'main' && sp.data.kind !== 'climax') return { error: '此点位为抉择' };
    const err = validateAssign(g, sp, ids);
    if (err) return { error: err };
    unassign(g, uid);
    const cost = sp.data.cost || 0;
    ids.forEach(id => { if (!isLabor(id)) g.prestigeUsed += effectiveCost(g, id); });
    g.grain -= cost;
    sp.assigned = ids.slice();
    pushLog(g, '【布防】' + sp.data.title + '：' + ids.map(i => unitName(g, i)).join('、') + (cost ? '（银−' + cost + '）' : ''));
    return { ok: true, grain: cost };
  }
  function unassign(g, uid) {
    const sp = spotById(g, uid);
    if (!sp || !sp.assigned.length) return { ok: true, refund: 0 };
    const refund = sp.data.cost || 0;
    sp.assigned.forEach(id => { if (!isLabor(id)) g.prestigeUsed -= effectiveCost(g, id); });
    g.grain += refund;
    sp.assigned = [];
    return { ok: true, refund };
  }

  /* —— 旬末统一结算：所有点位一起掷骰 —— */
  function settleXun(g) {
    if (g.mainChoice === null) {
      const mainSpot = g.spots.find(s => s.kind === 'main' && s.data.kind !== 'climax' && !s.resolved);
      if (mainSpot) return { error: '章回未决：' + mainSpot.data.title };
    }
    const results = [];
    for (const sp of g.spots) {
      if (sp.resolved) continue; // 章回抉择已结
      const ev = spotEv(g, sp);
      if (!sp.assigned.length) {
        // 无人处理
        if (sp.kind === 'event') {
          const ig = sp.data.ignore || {};
          g.grain += ig.grain || 0; g.axis = clampAxis(g.axis + (ig.axis || 0));
          results.push({ spot: sp, type: 'ignore', text: sp.data.ignoreText, delta: ig });
          pushLog(g, '【' + sp.data.title + '】' + sp.data.ignoreText);
        } else if (sp.kind === 'main') {
          // 黄泥冈没派人：错过举事
          g.axis = clampAxis(g.axis + CFG.climaxMissAxis);
          g.flags['main_' + sp.data.xun] = true;
          results.push({ spot: sp, type: 'miss', text: '黄泥冈无人举事，生辰纲从眼皮底下过去了。江湖上传为笑谈。' });
          pushLog(g, '【黄泥冈】无人举事，错过生辰纲。');
        }
        // 常驻无人：无产出无惩罚
        continue;
      }
      const ids = sp.assigned;
      const roll = rollDice(g, ev, ids);
      const win = roll.win;
      const acc = favorAccount(g, ev, ids);
      applyFavor(g, acc);
      ids.forEach(id => { if (!isLabor(id)) g.heroes[id].stamina = Math.max(0, g.heroes[id].stamina - 1); });
      const before = { grain: g.grain, prestige: g.prestige, axis: g.axis };
      let text, chain = null;
      if (sp.kind === 'station') {
        const out = win ? sp.data.win : sp.data.lose;
        let grainOut = out.grain || 0;
        if (sp.data.id === 'farm' && ids.includes('wuyong') && grainOut > 0) grainOut = Math.round(grainOut * (1 + CFG.wuyongFarmBonus)); // 吴用精打细算
        g.grain += grainOut; g.axis = clampAxis(g.axis + (out.axis || 0)); g.prestige += out.prestige || 0;
        if (win && out.soldiers) addLabor(g, 0, out.soldiers); // 操练成兵
        text = win ? sp.data.winText : sp.data.loseText;
      } else if (sp.kind === 'event') {
        g.grain += win ? (sp.data.grainWin || 0) : (sp.data.grainLose || 0);
        g.axis = clampAxis(g.axis + (win ? sp.data.axisOnWin : sp.data.axisOnLose));
        if (win) g.prestige += sp.data.prestigeWin || 0;
        if (win && sp.data.manpowerWin) addLabor(g, sp.data.manpowerWin, 0); // 流民收编
        if (!win && sp.data.manpowerLose) g.labor.men = Math.max(0, g.labor.men - sp.data.manpowerLose);
        if (ids.includes('likui') && ['greed', 'duel', 'spy'].includes(sp.data.id)) {
          chain = { text: '李逵下手没轻重，打死了人！官府要来查问。', axis: -8, grain: -30 };
          g.axis = clampAxis(g.axis + chain.axis); g.grain += chain.grain;
          pushLog(g, '【连锁】' + chain.text);
        }
        text = win ? '办成了。' : '办砸了。';
      } else { // climax
        if (win) { g.grain += 300; g.prestige += 8; g.axis = clampAxis(g.axis + (g.flags.plan_force ? -16 : -8)); text = ev.winText; }
        else { g.grain += 60; g.prestige += 2; g.axis = clampAxis(g.axis - 6); text = ev.loseText; }
        g.flags['main_' + sp.data.xun] = true;
      }
      const delta = { grain: g.grain - before.grain, prestige: g.prestige - before.prestige, axis: g.axis - before.axis };
      results.push({ spot: sp, type: 'roll', win, roll, acc, chain, text, delta });
      pushLog(g, '【' + sp.data.title + '】' + ids.map(i => unitName(g, i)).join('、') + '：' + text);
      sp.resolved = true;
    }
    // 月度供养（v0.7：月薪梯队+人力吃饭+好汉银两钩子）与好感漂移
    const favChanges = drift(g);
    const report = { xun: g.xun, favChanges, grain: g.grain, prestige: g.prestige, axis: g.axis };
    if (g.xun % 3 === 0) {
      let upkeep = g.roster.reduce((s, id) => {
        const h = g.heroes[id];
        let u = CFG.upkeepTiers[h.tier] || 12;
        if (id === 'likui') u = Math.round(u * CFG.likuiUpkeepMult); // 李逵费粮
        return s + u;
      }, 0);
      if (g.roster.includes('songjiang')) upkeep = Math.round(upkeep * (1 - CFG.songjiangUpkeepCut)); // 宋江疏财
      upkeep += laborPool(g) * CFG.laborUpkeep;
      if (g.grain < upkeep) {
        const pay = Math.max(0, g.grain); g.grain -= pay;
        const hungry = g.roster.length;
        g.roster.forEach(id => { g.heroes[id].favor = Math.max(0, g.heroes[id].favor - 8); });
        report.upkeep = pay; report.hungry = hungry;
        pushLog(g, '【断粮】供养不继，好汉们饿着肚子，人心浮动。');
      } else { g.grain -= upkeep; report.upkeep = upkeep; }
      report.month = true;
    }
    g.monthReport = report;
    if (g.xun >= 3) {
      g.ending = ENDINGS.find(e => e.cond(g)) || ENDINGS[1];
      g.phase = 'ending';
      return { results, report, ending: g.ending };
    }
    g.xun++; g.phase = 'plan';
    return { results, report, nextXun: g.xun };
  }

  /* —— 聚义 —— */
  function recruit(g, winIdx) {
    const w = g.windows[winIdx];
    if (w.state !== 'open') return { error: '窗口未开' };
    const h = HEROES[w.hero];
    const reasons = [];
    if (g.grain < w.cost) reasons.push('银两不足（需' + w.cost + '）');
    if (Math.abs(g.axis - h.anchor) > 60) reasons.push('话不投机（态度相去太远）');
    if (w.referrer && !g.roster.includes(w.referrer)) reasons.push('无人引荐（需' + HEROES[w.referrer].name + '）');
    if (reasons.length) {
      w.state = 'left'; w.cooldownUntil = g.xun + CFG.windowCooldown;
      pushLog(g, '【聚义】' + h.name + '没留住：' + reasons.join('；') + '。此人走了，日后再有消息。');
      return { ok: false, reasons, name: h.name };
    }
    g.grain -= w.cost;
    g.heroes[w.hero] = JSON.parse(JSON.stringify(h));
    g.roster.push(w.hero);
    w.state = 'joined';
    g.prestige += 2;
    pushLog(g, '【聚义】' + h.name + '入伙！');
    return { ok: true, name: h.name };
  }

  /* 不见来人：UI不再直写状态（评审v3 玩法侧3） */
  function passRecruit(g, winIdx) {
    const w = g.windows[winIdx];
    if (!w || w.state !== 'open') return { error: '窗口未开' };
    w.state = 'left'; w.cooldownUntil = g.xun + CFG.windowCooldown;
    pushLog(g, '【聚义】你不见那位来人，由他去了。日后再有消息。');
    return { ok: true };
  }

  /* 银两招募庄客（v0.7） */
  function recruitLabor(g) {
    if (laborPool(g) >= CFG.laborCap) return { error: '庄上人手已满（' + CFG.laborCap + '）' };
    if (g.grain < CFG.laborRecruitCost) return { error: '银两不足（需' + CFG.laborRecruitCost + '）' };
    g.grain -= CFG.laborRecruitCost;
    addLabor(g, 1, 0);
    pushLog(g, '【人力】花银' + CFG.laborRecruitCost + '招募了一名庄客。');
    return { ok: true };
  }

  const API = { newGame, startXun, spotById, spotEv, climaxPlan, resolveMain, assign, unassign, validateAssign,
    settleXun, recruit, passRecruit, recruitLabor, successCalc, diceProfile, rollDice, effectiveCost, budgetLeft, busyHeroes, freeHeroes,
    favorAccount, makeRng, laborIds, isLabor, laborPool, addLabor, unitName, unitAttr };
  if (typeof module !== 'undefined') module.exports = API;
  root.ENGINE = API;
})(typeof window !== 'undefined' ? window : globalThis);