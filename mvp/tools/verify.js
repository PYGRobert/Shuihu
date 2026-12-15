/* MVP 引擎级验证（R3布防制）：开始→章回抉择→多点位派驻→旬末统一结算→结局
 * 核心断言：一旬不可兼差 / 威望=同时在外容量 / 随机点位不处理有后果 / 常驻稳定产出
 */
'use strict';
const E = require('../js/engine.js');
const D = require('../js/data.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('  ✘ ' + msg); } else console.log('  ✔ ' + msg);
}

console.log('—— 布防边界用例 ——');
{
  const g = E.newGame(1);
  E.startXun(g);
  const farm = g.spots.find(s => s.data.id === 'farm');
  const drill = g.spots.find(s => s.data.id === 'drill');
  const ev = g.spots.find(s => s.kind === 'event');
  assert(g.spots.filter(s => s.kind === 'station').length === 5, '常驻点位×5每旬都在（含杂务×2）');
  assert(g.spots.filter(s => s.data.manpowerOnly).length === 2, '杂务点位×2（人力吞吐刹车）');
  assert(g.spots.filter(s => s.kind === 'event').length === 2, '随机点位×2');
  assert(g.spots.some(s => s.kind === 'main'), '章回点位在图上');
  assert(E.assign(g, farm.uid, []).error, '空派拒绝');
  assert(E.assign(g, farm.uid, ['wuyong']).error, '未入伙者不可派');
  const r1 = E.assign(g, farm.uid, ['liutang']);
  assert(r1.ok, '刘唐派驻庄务（v0.7派人免扣银）');
  assert(r1.grain === 0, '好汉派驻不扣银（farm开销0）');
  const dup = E.assign(g, drill.uid, ['liutang']);
  assert(dup.error && dup.error.includes('兼差'), '一旬不可兼差：刘唐已被占用');
  const r2 = E.assign(g, drill.uid, ['baisheng']);
  assert(r2.ok, '白胜派驻操练（并行第二点位）');
  // 威望容量：刘唐farm3+白胜drill4=7，晁盖折后9再派需16>12应超
  const over = E.assign(g, ev.uid, ['chaogai']);
  assert(over.error && over.error.includes('威望'), '威望=同时在外容量：第三人超限拒派（' + over.error + '）');
  const un = E.unassign(g, farm.uid);
  assert(un.ok && un.refund === 0, '撤回无开销可退（farm免银）');
  // 打点官府有25银开销：扣与退
  const gf = g.spots.find(s => s.data.id === 'guanfu');
  const gBefore = g.grain;
  const rg = E.assign(g, gf.uid, ['chaogai']);
  assert(rg.ok && g.grain === gBefore - 25, '点位开销即扣（打点官府−25）');
  const ung = E.unassign(g, gf.uid);
  assert(ung.ok && ung.refund === 25 && g.grain === gBefore, '撤回退点位开销（+25）');
  E.unassign(g, drill.uid); // 晁盖也撤回，腾出容量
  const r3 = E.assign(g, ev.uid, ['liutang', 'baisheng']);
  assert(r3.ok, '撤回后刘唐可改派他处');
}

console.log('\n—— 统一结算用例 ——');
{
  const g = E.newGame(7);
  E.startXun(g);
  const mainSpot = g.spots.find(s => s.kind === 'main');
  assert(E.settleXun(g).error, '章回未决不能结算');
  E.resolveMain(g, mainSpot.uid, 0);
  const farm = g.spots.find(s => s.data.id === 'farm');
  E.assign(g, farm.uid, ['baisheng']);
  const evSpots = g.spots.filter(s => s.kind === 'event');
  const r = E.settleXun(g);
  assert(!r.error && Array.isArray(r.results), '统一结算产出结果队列（' + r.results.length + '条）');
  assert(r.results.some(x => x.type === 'roll' && x.spot.kind === 'station'), '常驻点位有掷骰结果');
  assert(r.results.filter(x => x.type === 'ignore').length === 2, '两个随机点位无人处理→ignore后果');
  E.startXun(g); // UI「进入下一旬」时重建点位
  assert(g.phase === 'plan' && E.busyHeroes(g).size === 0, '结算后进入下一旬布防');
  assert(g.spots.every(s => !s.resolved), '新旬点位已重置');
}

console.log('\n—— 黄泥冈必须派人 ——');
{
  const g = E.newGame(9);
  for (let x = 1; x <= 3; x++) {
    E.startXun(g);
    const ms = g.spots.find(s => s.kind === 'main');
    if (ms && ms.data.kind !== 'climax') E.resolveMain(g, ms.uid, 0);
    if (ms && ms.data.kind === 'climax') {
      const plan = E.climaxPlan(g, ms.data);
      assert(plan.tags.join('+') === '智+特', '智取plan路由');
      const ids = ['liutang', 'baisheng'];
      const prof = E.diceProfile(g, plan, ids);
      assert(prof.total < 75, '无吴用通用解成功率打折（' + prof.total + '%）');
      E.assign(g, ms.uid, ids);
    }
    const r = E.settleXun(g);
    assert(!r.error, '第' + x + '旬结算走通');
    if (r.ending) break;
  }
  assert(g.ending, '三旬结局产出');
  // 不派人错过举事
  const g2 = E.newGame(9);
  for (let x = 1; x <= 3; x++) {
    E.startXun(g2);
    const ms = g2.spots.find(s => s.kind === 'main');
    if (ms && ms.data.kind !== 'climax') E.resolveMain(g2, ms.uid, 0);
    const r = E.settleXun(g2);
    if (r.ending) { assert(r.results.some(y => y.type === 'miss'), '黄泥冈无人→miss错过举事'); break; }
  }
}

function playSeed(seed, strategy) {
  console.log('\n=== 种子 ' + seed + ' · 策略 ' + strategy + ' ===');
  const g = E.newGame(seed);
  assert(g.roster.length === 3 && g.roster.includes('chaogai'), '开局：晁盖+刘唐+白胜');
  for (let x = 1; x <= 3; x++) {
    E.startXun(g);
    const ms = g.spots.find(s => s.kind === 'main');
    if (ms && ms.data.kind !== 'climax') {
      E.resolveMain(g, ms.uid, strategy === 'green' ? 0 : ms.data.choice.length - 1);
    }
    // 策略布防：green=优先随机+章回（绿林收益），safe=优先常驻打点+耕作（稳态）
    const order = strategy === 'green'
      ? g.spots.filter(s => !s.resolved && (s.kind === 'main' || s.kind === 'event' || s.data.id === 'drill'))
      : g.spots.filter(s => !s.resolved && (s.data.id === 'guanfu' || s.data.id === 'farm' || s.kind === 'main'));
    for (const sp of order) {
      const ev = E.spotEv(g, sp);
      const free = E.freeHeroes(g);
      const match = free.filter(id => ev.tags.includes(g.heroes[id].tag));
      const pick = (strategy === 'green' ? (match.length ? match : free) : free).slice(0, sp.data.max || 2);
      if (!pick.length) continue;
      // 逐个尝试凑满预算
      let ids = [];
      for (const id of pick) {
        if (!E.validateAssign(g, sp, [...ids, id])) ids.push(id);
      }
      if (ids.length) E.assign(g, sp.uid, ids);
    }
    const r = E.settleXun(g);
    assert(!r.error, '第' + x + '旬统一结算（' + (r.results ? r.results.length : 0) + '条结果）');
    // 聚义
    g.windows.forEach((w, i) => {
      if (w.state === 'open') {
        const rr = E.recruit(g, i);
        console.log('    聚义[' + D.HEROES[w.hero].name + ']：' + (rr.ok ? '入伙' : '没留住'));
      }
    });
    assert(Number.isFinite(g.grain), '钱粮未NaN：' + g.grain);
    if (r.ending) {
      console.log('  ★ 结局：' + r.ending.name + '（轴' + g.axis + '）');
      assert(g.phase === 'ending', '进入结局');
      break;
    }
  }
  assert(g.ending !== null, '结局已产出');
  assert(g.log.length >= 6, '日志完整（' + g.log.length + '条）');
  return g;
}

const g1 = playSeed(20261215, 'green');
const g2 = playSeed(777, 'green');
const g3 = playSeed(42, 'safe');

console.log('\n—— 汇总 ——');
console.log('种子20261215：' + g1.ending.name + ' · 在寨' + g1.roster.length + '人');
console.log('种子777：' + g2.ending.name + ' · 在寨' + g2.roster.length + '人');
console.log('种子42：' + g3.ending.name + ' · 在寨' + g3.roster.length + '人');
console.log(failures === 0 ? '\n全部通过 ✔' : '\n失败 ' + failures + ' 项 ✘');
process.exit(failures === 0 ? 0 : 1);