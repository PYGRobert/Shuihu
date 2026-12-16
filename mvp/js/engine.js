/* 梁山客星 MVP · 引擎层（纯逻辑，无DOM依赖，node可加载）
 * R3：布防制——一旬=一个并行布防阶段。
 * v0.8.4：传闻探请统一人脉；纯人力杂务合并为 chore 复合点（alloc 按子项分庄客，逐项掷骰）。
 * v0.8.2：传闻每人独立判定（三国志式，各掷各的探/请骰，一人请成即成）；运势→人脉（贵人相助重骰）；
 *   多传闻光点错位（修同坐标覆盖）。v0.8.1：传闻一站式常驻（探+请一次执行，过月才散），同脾气软门槛（请DC+4）。
 *   人力/乡勇分离（庄客干杂务+1，乡勇跟打斗+2，10庄客训1乡勇）；
 *   好感月度漂移（按态度距离）+离心提示事件+月末≤0出走；共赏酒宴noRoll全员+6。
 *   威望=同时在外容量；银两用于点位开销·日常用度·酒宴（好汉派人免扣）。
 */
'use strict';
(function (root) {
  const D = (typeof require !== 'undefined') ? require('./data.js') : root.DATA;
  const { HEROES, WINDOWS, EVENTS, STATIONS, CHORES, MAINLINE, ENDINGS, CFG, ALIEN_EVENT } = D;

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
      xun: 1, phase: 'plan',
      prestige: CFG.startPrestige, prestigeUsed: 0,
      grain: CFG.startGrain, axis: CFG.startAxis,
      heroes, roster: ['chaogai', 'liutang', 'baisheng'],
      labor: { men: 0, braves: 0 }, // v0.8人力池：庄客/乡勇，不占威望
      alienTarget: null,
      windows: WINDOWS.map(w => ({ ...w, state: 'pending', cooldownUntil: 0 })),
      spots: [],
      mainChoice: null,
      flags: {}, log: [], monthReport: null, ending: null,
      _rng: rng
    };
  }

  /* —— 人力卡（v0.8）：虚拟id L0..L19，乡勇在前段（attr3），庄客在后（attr1） —— */
  function laborIds(g) {
    const n = g.labor.men + g.labor.braves, out = [];
    for (let i = 0; i < Math.min(n, CFG.laborCap); i++) out.push('L' + i);
    return out;
  }
  function isLabor(id) { return typeof id === 'string' && id[0] === 'L'; }
  function isBrave(g, id) { return isLabor(id) && +id.slice(1) < g.labor.braves; }
  function laborAttr(g, id) { return isBrave(g, id) ? 3 : 1; }
  function unitAttr(g, id, key) { return isLabor(id) ? laborAttr(g, id) : g.heroes[id].attrs[key]; }
  function unitName(g, id) { return isLabor(id) ? (isBrave(g, id) ? '乡勇' : '庄客') : g.heroes[id].name; }
  function laborPool(g) { return g.labor.men + g.labor.braves; }
  function addLabor(g, men, braves) {
    g.labor.men += men || 0; g.labor.braves += braves || 0;
    const over = laborPool(g) - CFG.laborCap;
    if (over > 0) { g.labor.men = Math.max(0, g.labor.men - over); } // 超上限先减庄客
  }
  /* 训练：10庄客→1乡勇（操练巡庄成且庄客够时） */
  function trainBrave(g) {
    if (g.labor.men < CFG.trainMen) return false;
    g.labor.men -= CFG.trainMen; g.labor.braves += 1;
    pushLog(g, '【操练】十名庄客操练有成，练出一名乡勇，可跟随打斗。');
    return true;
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
  /* 点位动态开销（酒宴=8×在寨人数） */
  function spotCost(g, sp) {
    if (sp.data.dynamicCost) return CFG.feastCostPer * g.roster.length;
    return sp.data.cost || 0;
  }

  /* —— 骰子判定 v0.8：骰面=领队关键属性；好汉助手+floor(attr/4)≤2；
   *    庄客+1/张≤3（非勇武）；乡勇+2/张（勇武，≤ev.braves） —— */
  function diceProfile(g, ev, ids) {
    const key = ev.key || 'yong';
    const heroIds = ids.filter(id => !isLabor(id));
    const laborIdsArr = ids.filter(id => isLabor(id));
    const braveN = laborIdsArr.filter(id => isBrave(g, id)).length;
    const menN = laborIdsArr.length - braveN;
    let leader, sides, leadVal;
    if (ev.manpowerOnly || !heroIds.length) {
      leader = ids[0]; sides = CFG.laborDie; leadVal = 0;
    } else {
      leader = heroIds[0];
      heroIds.forEach(id => { if (g.heroes[id].attrs[key] > g.heroes[leader].attrs[key]) leader = id; });
      sides = g.heroes[leader].attrs[key]; leadVal = sides;
    }
    const helpers = heroIds.filter(id => id !== leader);
    const assist = helpers.slice(0, 2).reduce((s, id) => s + Math.floor(g.heroes[id].attrs[key] / CFG.assistDiv), 0);
    const menAssist = key === 'yong' ? 0 : Math.min(menN, CFG.laborAssistMax) * CFG.laborAssist;
    const braveAssist = key === 'yong' ? Math.min(braveN, ev.braves || 0) * CFG.braveAssist : 0;
    const laborAssist = menAssist + braveAssist;
    const covered = [...new Set(heroIds.map(id => g.heroes[id].tag).filter(t => ev.tags.includes(t)))];
    const dcCut = covered.length * CFG.dcTagCut;
    const dc = Math.max(2, ev.dc - dcCut);
    const bonus = assist + laborAssist;
    let yunHero = null;
    heroIds.forEach(id => { if (g.heroes[id].attrs.yun >= CFG.rerollYun && (!yunHero || g.heroes[id].attrs.yun > g.heroes[yunHero].attrs.yun)) yunHero = id; });
    const reroll = !!yunHero;
    const need = dc - bonus;
    let p1 = (sides - Math.max(2, need) + 1) / sides;
    p1 = Math.max(1 / sides, Math.min((sides - 1) / sides, p1));
    const p = reroll ? 1 - (1 - p1) * (1 - p1) : p1;
    const pc = Math.max(CFG.pClamp[0], Math.min(CFG.pClamp[1], p));
    return { key, leader, leadVal, sides, assist, menAssist, braveAssist, laborAssist, dc, dcCut, bonus, reroll, yunHero, covered,
      total: Math.round(pc * 100),
      parts: { dc0: ev.dc, dcCut, leadVal, assist, menAssist, braveAssist, laborAssist, need, p1: Math.round(p1 * 100),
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

  /* —— 传闻检定（v0.8.4）：每人独立掷探骰+请骰，两道均看人脉，一人请成即成 —— */
  function rumorProfile(g, w, ids) {
    const h = HEROES[w.hero];
    const needScout = w.state !== 'scouted';
    const perHero = ids.filter(id => !isLabor(id)).map(id => {
      const hero = g.heroes[id];
      const mismatch = Math.abs(hero.anchor - h.anchor) > CFG.inviteAxisDist;
      const scoutProf = diceProfile(g, { key: 'yun', dc: CFG.scoutDc, tags: CFG.scoutTags }, [id]);
      const inviteDc = CFG.inviteDc + (mismatch ? CFG.inviteMismatchPenalty : 0);
      const inviteProf = diceProfile(g, { key: 'yun', dc: inviteDc, tags: [h.tag] }, [id]);
      const pScout = needScout ? scoutProf.total / 100 : 1;
      const pInvite = inviteProf.total / 100;
      return { id, name: hero.name, mismatch, scoutProf, inviteProf, inviteDc, pSuccess: pScout * pInvite };
    });
    const pNone = perHero.reduce((s, x) => s * (1 - x.pSuccess), 1);
    return { perHero, needScout, hero: w.hero, total: Math.round((1 - pNone) * 100) };
  }
  function rollRumor(g, w, ids) {
    const needScout = w.state !== 'scouted';
    const h = HEROES[w.hero];
    const perHero = ids.filter(id => !isLabor(id)).map(id => {
      const hero = g.heroes[id];
      const mismatch = Math.abs(hero.anchor - h.anchor) > CFG.inviteAxisDist;
      const inviteDc = CFG.inviteDc + (mismatch ? CFG.inviteMismatchPenalty : 0);
      const scout = needScout ? rollDice(g, { key: 'yun', dc: CFG.scoutDc, tags: CFG.scoutTags }, [id]) : null;
      const canInvite = !needScout || scout.win;
      const invite = canInvite ? rollDice(g, { key: 'yun', dc: inviteDc, tags: [h.tag] }, [id]) : null;
      const success = canInvite && invite.win;
      return { id, name: hero.name, mismatch, scout, invite, canInvite, success };
    });
    const anyScout = !needScout || perHero.some(x => x.scout && x.scout.win);
    const win = perHero.some(x => x.success);
    return { win, needScout, anyScout, perHero, hero: w.hero };
  }

  /* —— 好感 —— */
  function favorAccount(g, ev, ids) {
    const acc = [];
    ids.forEach(id => {
      if (isLabor(id)) return;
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
    acc.forEach(a => { const h = g.heroes[a.id]; if (h) h.favor = Math.max(0, Math.min(100, h.favor + a.delta)); });
  }
  function bumpFavor(g, id, delta) {
    const h = g.heroes[id]; if (!h) return;
    h.favor = Math.max(0, Math.min(100, h.favor + delta));
  }
  /* 月度漂移（v0.8：仅月末，按态度距离，可正可负） */
  function drift(g) {
    const changes = [];
    g.roster.forEach(id => {
      const h = g.heroes[id];
      const dist = Math.abs(g.axis - h.anchor);
      let delta = Math.round((CFG.favorDriftBase - dist) * CFG.favorDriftK);
      delta = Math.max(-CFG.favorDriftClamp, Math.min(CFG.favorDriftClamp, delta));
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
    // 慕名而来（v0.8人力来源加大）：威望≥门槛，每旬自动来投庄客
    if (g.prestige >= CFG.famePrestige) {
      addLabor(g, CFG.fameMen, 0);
      pushLog(g, '【慕名】庄上威名远播，' + CFG.fameMen + '名好汉慕名来投，做了庄客。');
    }
    // 传闻过旬不散（v0.8.1）：open/scouted 持久保留，仅月末过期（见 settleXun）；每旬至多新开一个
    // v0.8.3：同存上限4（=地图槽位数），满了就不再新开，避免"排队但看不见"的暗状态
    const rumorLive = g.windows.filter(w => w.state === 'open' || w.state === 'scouted').length;
    const next = rumorLive >= CFG.rumorSlots ? null : g.windows.slice().sort((a, b) => a.order - b.order)
      .find(w => w.state === 'pending' || (w.state === 'left' && g.xun >= w.cooldownUntil));
    if (next) next.state = 'open';

    g.spots = []; g.mainChoice = null; g.alienTarget = null; let uid = 0;
    const main = MAINLINE.find(m => m.xun === g.xun && !g.flags['main_' + m.xun]);
    if (main) g.spots.push({ uid: uid++, kind: 'main', data: main, assigned: [], resolved: false });
    STATIONS.forEach(s => g.spots.push({ uid: uid++, kind: 'station', data: s, assigned: [], resolved: false, costPaid: 0 }));
    // 庄上杂务（v0.8.4）：纯人力活计合并一个复合点，子项各自分人各自结算
    g.spots.push({ uid: uid++, kind: 'chore', data: CHORES, assigned: [], resolved: false, costPaid: 0, alloc: CHORES.sub.map(() => 0) });
    const pool = EVENTS.slice();
    for (let i = 0; i < CFG.eventsPerXun && pool.length; i++) {
      const idx = Math.floor(g._rng() * pool.length);
      g.spots.push({ uid: uid++, kind: 'event', data: pool.splice(idx, 1)[0], assigned: [], resolved: false, costPaid: 0 });
    }
    // 离心提示事件：有好汉好感<阈值，点名最低者
    const low = g.roster.filter(id => g.heroes[id].favor < CFG.favorWarn)
      .sort((a, b) => g.heroes[a].favor - g.heroes[b].favor)[0];
    if (low) {
      g.alienTarget = low;
      const data = { ...ALIEN_EVENT, text: g.heroes[low].name + '近来闷闷不乐，席间也不言语，怕是与你生了嫌隙。去人说和说和，莫冷了人心。' };
      g.spots.push({ uid: uid++, kind: 'event', data, assigned: [], resolved: false, alien: true, costPaid: 0 });
    }
    // 传闻常驻点位（v0.8.1一站式）：open未探明 / scouted已探明只请，金色光点挂庄门
    // v0.8.4：4槽按底图语义落位（官道路亭／南路茶坊／水泊渔家／水泊西岸），与全部点位统一求解，最小中心距50px>44热区
    const rumorPos = [
      { x: 57, y: 72 }, { x: 72, y: 72 }, { x: 46, y: 84 }, { x: 14, y: 69 },
    ];
    const rumorWins = g.windows.map((w, wi) => ({ w, wi }))
      .filter(x => x.w.state === 'open' || x.w.state === 'scouted')
      .sort((a, b) => (a.w.state === 'scouted' ? 0 : 1) - (b.w.state === 'scouted' ? 0 : 1) || a.wi - b.wi);
    rumorWins.slice(0, CFG.rumorSlots).forEach((x, i) => {
      const data = { ...rumorSpotData(x.w), pos: rumorPos[i] };
      g.spots.push({ uid: uid++, kind: 'rumor', winIdx: x.wi, assigned: [], resolved: false, costPaid: 0, data });
    });
    g.rumorQueued = Math.max(0, rumorWins.length - CFG.rumorSlots);
    g.phase = 'plan';
    return g.spots;
  }

  function spotById(g, uid) { return g.spots.find(s => s.uid === uid) || null; }
  function climaxPlan(g, main) {
    const key = g.flags.plan_force ? 'force' : 'scheme';
    return main.plans ? main.plans[key] : main;
  }
  function spotEv(g, sp) { return sp.kind === 'main' ? climaxPlan(g, sp.data) : sp.data; }

  /* 传闻点位数据（v0.8.5 信息分层）：
   * 未探明＝通用渠道描述（不透露是谁、什么特征、需谁引荐）；探明后＝reveal 揭身份 + hint 评估 + 门槛。
   * 探请两道均看人脉。 */
  function rumorSpotData(w) {
    const h = HEROES[w.hero];
    const scouted = w.state === 'scouted';
    const gate = (w.referrer ? '需' + HEROES[w.referrer].name + '引荐。' : '') +
      (w.needFavor ? '需其在庄好感≥' + w.needFavor + '。' : '');
    return { id: 'rumor_' + w.hero, title: scouted ? '相请·' + h.nickname : (w.source || '江湖传闻'), kind: '传闻',
      pos: { x: 66, y: 49 }, key: 'yun', dc: CFG.scoutDc, tags: CFG.scoutTags, max: 2, labor: 0, braves: 0, cost: 0,
      hero: w.hero, anchor: h.anchor, referrer: w.referrer, rumor: true, scouted,
      hint: scouted ? w.hint : null,
      text: scouted
        ? (w.reveal || '打探清楚了：' + h.name + '（' + h.nickname + '）。') + '人还在外头，再派个好汉去相请，话投机才肯上山。'
        : w.text,
      note: scouted
        ? '只请一道骰（人脉DC' + CFG.inviteDc + '）。每人独立判定。' + gate
        : '派人打探联系：每人独立先探后请，两道都看人脉。探明了才知道访的是谁；一人请成即成。探明后若请不成，下旬可再派。过月才散。' };
  }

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

  /* —— 庄上杂务（v0.8.4）：按子项分配庄客数，加减号操作 —— */
  function choreTotal(sp) { return (sp.alloc || []).reduce((s, n) => s + n, 0); }
  /* 把 alloc 展开成具体庄客 id：优先用空闲庄客，保证一旬不兼差 */
  function choreIds(g, sp, alloc) {
    const busy = busyHeroes(g);
    const free = laborIds(g).filter(id => !isBrave(g, id) && (!busy.has(id) || sp.assigned.includes(id)));
    const need = (alloc || sp.alloc).reduce((s, n) => s + n, 0);
    return free.slice(0, need);
  }
  function choreSubIds(g, sp) {
    const ids = choreIds(g, sp);
    const out = []; let k = 0;
    (sp.alloc || []).forEach(n => { out.push(ids.slice(k, k + n)); k += n; });
    return out;
  }
  function validateChore(g, sp, alloc) {
    const total = alloc.reduce((s, n) => s + n, 0);
    if (!total) return '至少拨一名庄客';
    for (let i = 0; i < alloc.length; i++) {
      if (alloc[i] < 0) return '人数不能为负';
      if (alloc[i] > (sp.data.sub[i].labor || 0)) return sp.data.sub[i].title + '最多' + sp.data.sub[i].labor + '名庄客';
    }
    const busy = busyHeroes(g);
    const freeMen = laborIds(g).filter(id => !isBrave(g, id) && (!busy.has(id) || sp.assigned.includes(id))).length;
    if (total > freeMen) return '空闲庄客不足（可用' + freeMen + '名）';
    return null;
  }
  /* 各子项成功率预览（独立 d6 + 庄客助手） */
  function choreProfile(g, sp, alloc) {
    const a = alloc || sp.alloc || [];
    const ids = choreIds(g, sp, a);
    let k = 0;
    return sp.data.sub.map((sub, i) => {
      const n = a[i] || 0;
      const subIds = ids.slice(k, k + n); k += n;
      const prof = n ? diceProfile(g, sub, subIds) : null;
      return { id: sub.id, title: sub.title, n, prof, total: prof ? prof.total : 0,
        win: sub.win, lose: sub.lose };
    });
  }
  function assignChore(g, uid, alloc) {
    const sp = spotById(g, uid);
    if (!sp || sp.kind !== 'chore' || sp.resolved) return { error: '点位不可派' };
    const err = validateChore(g, sp, alloc);
    if (err) return { error: err };
    unassign(g, uid);
    const ids = choreIds(g, sp, alloc);
    sp.alloc = alloc.slice();
    sp.assigned = ids;
    pushLog(g, '【布防】' + sp.data.title + '：' + sp.data.sub.map((s, i) => s.title + (alloc[i] || 0) + '人').join('、'));
    return { ok: true };
  }

  /* —— 布防：派人/撤人 —— */
  function validateAssign(g, sp, ids) {
    if (!ids.length || ids.length > (sp.data.max || 3)) return '派驻1-' + (sp.data.max || 3) + '人';
    const busy = busyHeroes(g);
    const heroIds = ids.filter(id => !isLabor(id));
    const laborArr = ids.filter(id => isLabor(id));
    const braveN = laborArr.filter(id => isBrave(g, id)).length;
    const menN = laborArr.length - braveN;
    if (sp.data.manpowerOnly && heroIds.length) return '杂务只收庄客，好汉不屑干这个';
    if (sp.data.manpowerOnly && braveN) return '乡勇是打斗的好手，不干粗活';
    if (sp.kind === 'main' && sp.data.kind === 'climax' && laborArr.length) return '举事只收好汉，庄客乡勇顶不上';
    if (menN > (sp.data.labor || 0)) return '此点位用不上这许多庄客';
    if (braveN > (sp.data.braves || 0)) return '此点位用不上这许多乡勇';
    if (menN + braveN > laborPool(g)) return '人手不足';
    // 传闻一站式（v0.8.5）：引荐/好感门槛只在「探明后相请」阶段生效。
    // 未探明时人人可去打探——否则报错文案会提前剧透访的是谁（信息分层）。
    if (sp.kind === 'rumor') {
      if (laborArr.length) return '传闻探请只收好汉，庄客乡勇顶不上';
      const w = g.windows[sp.winIdx];
      if (w && w.state === 'scouted') {
        if (sp.data.referrer && !g.roster.includes(sp.data.referrer)) return '无人引荐（需' + HEROES[sp.data.referrer].name + '）';
        if (w.needFavor && g.heroes[w.hero] && g.heroes[w.hero].favor < w.needFavor) return '交情还不够（需好感≥' + w.needFavor + '）';
      }
    }
    let cost = 0;
    for (const id of heroIds) {
      if (!g.roster.includes(id)) return '此人尚未入伙';
      if (busy.has(id) && !sp.assigned.includes(id)) return g.heroes[id].name + '已派驻他处（一旬不可兼差）';
      cost += effectiveCost(g, id);
    }
    const otherUsed = g.prestigeUsed - sp.assigned.filter(id => !isLabor(id)).reduce((s, id) => s + effectiveCost(g, id), 0);
    if (otherUsed + cost > g.prestige) return '威望不足（在外共需' + (otherUsed + cost) + '，上限' + g.prestige + '）';
    const need = spotCost(g, sp);
    const otherCost = sp.assigned.length ? (sp.costPaid || 0) : 0;
    if (g.grain + otherCost < need) return '银两不足（此点位开销需' + need + '）';
    return null;
  }

  function assign(g, uid, ids) {
    const sp = spotById(g, uid);
    if (!sp || sp.resolved) return { error: '点位不可派' };
    if (sp.kind === 'main' && sp.data.kind !== 'climax') return { error: '此点位为抉择' };
    const err = validateAssign(g, sp, ids);
    if (err) return { error: err };
    unassign(g, uid);
    const cost = spotCost(g, sp);
    ids.forEach(id => { if (!isLabor(id)) g.prestigeUsed += effectiveCost(g, id); });
    g.grain -= cost; sp.costPaid = cost;
    sp.assigned = ids.slice();
    pushLog(g, '【布防】' + sp.data.title + '：' + ids.map(i => unitName(g, i)).join('、') + (cost ? '（银−' + cost + '）' : ''));
    return { ok: true, grain: cost };
  }
  function unassign(g, uid) {
    const sp = spotById(g, uid);
    if (!sp || !sp.assigned.length) return { ok: true, refund: 0 };
    const refund = sp.costPaid || 0;
    sp.assigned.forEach(id => { if (!isLabor(id)) g.prestigeUsed -= effectiveCost(g, id); });
    g.grain += refund; sp.costPaid = 0;
    sp.assigned = [];
    if (sp.alloc) sp.alloc = sp.alloc.map(() => 0); /* v0.8.4 杂务：撤回即人数归零 */
    return { ok: true, refund };
  }

  /* 不见来人：open/scouted 均可放弃 */
  function passRecruit(g, winIdx) {
    const w = g.windows[winIdx];
    if (!w || (w.state !== 'open' && w.state !== 'scouted')) return { error: '窗口未开' };
    w.state = 'left'; w.cooldownUntil = g.xun + CFG.windowCooldown;
    pushLog(g, '【传闻】你不去相请，由他去了。日后再有消息。');
    return { ok: true };
  }

  /* 银两招募庄客 */
  function recruitLabor(g) {
    if (laborPool(g) >= CFG.laborCap) return { error: '庄上人手已满（' + CFG.laborCap + '）' };
    if (g.grain < CFG.laborRecruitCost) return { error: '银两不足（需' + CFG.laborRecruitCost + '）' };
    g.grain -= CFG.laborRecruitCost;
    addLabor(g, 1, 0);
    pushLog(g, '【人力】花银' + CFG.laborRecruitCost + '招募了一名庄客。');
    return { ok: true };
  }

  /* 入伙（相请成功调用，不扣银） */
  function joinHero(g, heroId) {
    const h = HEROES[heroId];
    g.heroes[heroId] = JSON.parse(JSON.stringify(h));
    g.roster.push(heroId);
    g.prestige += 2;
    pushLog(g, '【聚义】' + h.name + '入伙！');
  }

  /* —— 旬末统一结算 —— */
  function settleXun(g) {
    if (g.mainChoice === null) {
      const mainSpot = g.spots.find(s => s.kind === 'main' && s.data.kind !== 'climax' && !s.resolved);
      if (mainSpot) return { error: '章回未决：' + mainSpot.data.title };
    }
    const results = [];
    for (const sp of g.spots) {
      if (sp.resolved) continue;
      const ev = spotEv(g, sp);
      if (!sp.assigned.length) {
        if (sp.kind === 'event') {
          if (sp.alien) {
            bumpFavor(g, g.alienTarget, CFG.alienIgnoreFavor);
            results.push({ spot: sp, type: 'ignore', text: sp.data.ignoreText, delta: {}, alien: g.alienTarget });
            pushLog(g, '【离心】' + sp.data.ignoreText);
          } else {
            const ig = sp.data.ignore || {};
            g.grain += ig.grain || 0; g.axis = clampAxis(g.axis + (ig.axis || 0));
            results.push({ spot: sp, type: 'ignore', text: sp.data.ignoreText, delta: ig });
            pushLog(g, '【' + sp.data.title + '】' + sp.data.ignoreText);
          }
        } else if (sp.kind === 'main') {
          g.axis = clampAxis(g.axis + CFG.climaxMissAxis);
          g.flags['main_' + sp.data.xun] = true;
          results.push({ spot: sp, type: 'miss', text: '黄泥冈无人举事，生辰纲从眼皮底下过去了。江湖上传为笑谈。' });
          pushLog(g, '【黄泥冈】无人举事，错过生辰纲。');
        }
        if (sp.kind === 'chore') {
          results.push({ spot: sp, type: 'chore', win: false, subs: [], text: '没拨人手，庄墙没修，鱼也没打。', delta: {}, acc: [] });
          pushLog(g, '【' + sp.data.title + '】没拨人手，一旬无进项。');
          sp.resolved = true;
        }
        // 常驻/传闻无人：无产出（传闻过旬不散，scouted/open保留至月末）
        continue;
      }
      const ids = sp.assigned;
      // 庄上杂务（v0.8.4）：逐子项独立掷骰结算，汇总一条结果
      if (sp.kind === 'chore') {
        const subIds = choreSubIds(g, sp);
        const before0 = { grain: g.grain, prestige: g.prestige, axis: g.axis };
        const subs = [];
        sp.data.sub.forEach((sub, i) => {
          const list = subIds[i] || [];
          if (!list.length) { subs.push({ id: sub.id, title: sub.title, n: 0, skipped: true }); return; }
          const roll = rollDice(g, sub, list);
          const out = roll.win ? sub.win : sub.lose;
          g.grain += out.grain || 0;
          g.axis = clampAxis(g.axis + (out.axis || 0));
          g.prestige += out.prestige || 0;
          subs.push({ id: sub.id, title: sub.title, n: list.length, roll, win: roll.win,
            text: roll.win ? sub.winText : sub.loseText, grain: out.grain || 0 });
        });
        const done = subs.filter(s => !s.skipped);
        const delta = { grain: g.grain - before0.grain, prestige: g.prestige - before0.prestige, axis: g.axis - before0.axis };
        const text = done.map(s => s.title + '：' + s.text).join(' ') || '庄客们歇了一旬。';
        results.push({ spot: sp, type: 'chore', win: done.some(s => s.win), subs, text, delta, acc: [] });
        pushLog(g, '【' + sp.data.title + '】' + text);
        sp.resolved = true; continue;
      }
      // 传闻一站式（v0.8.2）：每人独立探→请，一人请成即成；探成请败持久可再派
      if (sp.kind === 'rumor') {
        const w = g.windows[sp.winIdx];
        const rr = rollRumor(g, w, ids);
        const h = HEROES[w.hero];
        const acc = favorAccount(g, { key: 'yun', favorKind: 'spy' }, ids);
        applyFavor(g, acc);
        ids.forEach(id => { if (!isLabor(id)) g.heroes[id].stamina = Math.max(0, g.heroes[id].stamina - 1); });
        let text, scoutedNow = false;
        if (rr.needScout && rr.anyScout) { w.state = 'scouted'; scoutedNow = true; }
        if (rr.win) {
          joinHero(g, w.hero); w.state = 'joined';
          const winner = rr.perHero.find(x => x.success);
          text = winner.name + '说动了' + h.name + '，慨然上山，入伙聚义！';
        } else if (rr.needScout && !rr.anyScout) {
          text = '托人打听了一圈，没问出虚实，那传闻仍是个谜。过月才散，下旬可再派人探。';
        } else {
          text = '打探清楚了，去请却话不投机，' + h.name + '婉拒了。身份已揭，下旬可再派同脾气之人去请。';
        }
        results.push({ spot: sp, type: 'rumor', win: rr.win, rumor: rr, acc, text, scoutedNow,
          delta: {}, hero: w.hero });
        pushLog(g, '【传闻】' + ids.map(i => unitName(g, i)).join('、') + '：' + text);
        sp.resolved = true; continue;
      }
      // 酒宴：花银即成，不掷骰，全员好感+6（银在派驻时已扣）
      if (sp.data.noRoll) {
        g.roster.forEach(id => bumpFavor(g, id, CFG.feastFavor));
        const acc = g.roster.map(id => ({ id, name: g.heroes[id].name, delta: CFG.feastFavor }));
        ids.forEach(id => { if (!isLabor(id)) g.heroes[id].stamina = Math.max(0, g.heroes[id].stamina - 1); });
        results.push({ spot: sp, type: 'feast', win: true, acc, text: sp.data.winText, delta: {} });
        pushLog(g, '【酒宴】全员好感+' + CFG.feastFavor + '。');
        sp.resolved = true; continue;
      }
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
        if (sp.data.id === 'farm' && ids.includes('wuyong') && grainOut > 0) grainOut = Math.round(grainOut * (1 + CFG.wuyongFarmBonus));
        g.grain += grainOut; g.axis = clampAxis(g.axis + (out.axis || 0)); g.prestige += out.prestige || 0;
        if (win && sp.data.train && trainBrave(g)) text = sp.data.winText + '十名庄客练成了一名乡勇！';
        else text = win ? sp.data.winText : sp.data.loseText;
      } else if (sp.kind === 'event') {
        if (sp.alien) {
          const d = win ? CFG.alienWinFavor : CFG.alienLoseFavor;
          bumpFavor(g, g.alienTarget, d);
          text = win ? g.heroes[g.alienTarget].name + '被你一番话说开了心结，好感+' + d + '。'
                     : '说和了半天，' + g.heroes[g.alienTarget].name + '面色稍缓，好感+' + d + '。';
        } else {
          g.grain += win ? (sp.data.grainWin || 0) : (sp.data.grainLose || 0);
          g.axis = clampAxis(g.axis + (win ? sp.data.axisOnWin : sp.data.axisOnLose));
          if (win) g.prestige += sp.data.prestigeWin || 0;
          if (win && sp.data.manpowerWin) addLabor(g, sp.data.manpowerWin, 0);
          if (!win && sp.data.manpowerLose) g.labor.men = Math.max(0, g.labor.men - sp.data.manpowerLose);
          if (ids.includes('likui') && ['greed', 'duel', 'spy'].includes(sp.data.id)) {
            chain = { text: '李逵下手没轻重，打死了人！官府要来查问。', axis: -8, grain: -30 };
            g.axis = clampAxis(g.axis + chain.axis); g.grain += chain.grain;
            pushLog(g, '【连锁】' + chain.text);
          }
          text = win ? '办成了。' : '办砸了。';
        }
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
    // 月末：日常用度供养 + 好感月度漂移 + 出走
    const report = { xun: g.xun, grain: g.grain, prestige: g.prestige, axis: g.axis, favChanges: [], left: [] };
    if (g.xun % 3 === 0) {
      let upkeep = g.roster.reduce((s, id) => {
        const h = g.heroes[id];
        let u = CFG.upkeepTiers[h.tier] || 12;
        if (id === 'likui') u = Math.round(u * CFG.likuiUpkeepMult);
        return s + u;
      }, 0);
      if (g.roster.includes('songjiang')) upkeep = Math.round(upkeep * (1 - CFG.songjiangUpkeepCut));
      upkeep += laborPool(g) * CFG.laborUpkeep;
      if (g.grain < upkeep) {
        const pay = Math.max(0, g.grain); g.grain -= pay;
        g.roster.forEach(id => bumpFavor(g, id, -8));
        report.upkeep = pay; report.hungry = g.roster.length;
        pushLog(g, '【断粮】供养不继，好汉们饿着肚子，人心浮动。');
      } else { g.grain -= upkeep; report.upkeep = upkeep; }
      report.favChanges = drift(g);
      // 传闻过月才散（v0.8.1）：月末未成（open/scouted）的传闻过期
      g.windows.forEach(w => {
        if (w.state === 'open' || w.state === 'scouted') {
          w.state = 'left'; w.cooldownUntil = g.xun + CFG.windowCooldown;
          pushLog(g, '【传闻】月余过去，那桩传闻无人促成，渐渐散了。');
        }
      });
      // 出走：月末好感≤0
      const gone = g.roster.filter(id => g.heroes[id].favor <= 0);
      gone.forEach(id => {
        report.left.push({ id, name: g.heroes[id].name });
        pushLog(g, '【离心】' + g.heroes[id].name + '心灰意冷，拂袖而去，下了山。');
        g.roster = g.roster.filter(x => x !== id);
        delete g.heroes[id];
      });
      report.month = true;
    }
    report.grain = g.grain; report.prestige = g.prestige; report.axis = g.axis;
    g.monthReport = report;
    if (g.xun >= 3) {
      g.ending = ENDINGS.find(e => e.cond(g)) || ENDINGS[1];
      g.phase = 'ending';
      return { results, report, ending: g.ending };
    }
    g.xun++; g.phase = 'plan';
    return { results, report, nextXun: g.xun };
  }

  const API = { newGame, startXun, spotById, spotEv, climaxPlan, resolveMain, assign, unassign, validateAssign,
    settleXun, passRecruit, recruitLabor, joinHero, successCalc, diceProfile, rollDice, rumorProfile, rollRumor,
    effectiveCost, budgetLeft, busyHeroes, freeHeroes, favorAccount, makeRng, laborIds, isLabor, isBrave, laborPool,
    addLabor, trainBrave, unitName, unitAttr, spotCost, bumpFavor,
    choreTotal, choreIds, choreSubIds, validateChore, choreProfile, assignChore };
  if (typeof module !== 'undefined') module.exports = API;
  root.ENGINE = API;
})(typeof window !== 'undefined' ? window : globalThis);