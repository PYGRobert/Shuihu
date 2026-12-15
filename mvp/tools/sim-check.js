/* v0.8 检定制 Monte Carlo 复跑工具
 * 用法：node tools/sim-check.js [N]
 * 口径：d(领队关键属性)均匀骰；好汉助手+floor(attr/4)≤2人；
 *       庄客+1/张≤3（非勇武）；乡勇+2/张≤ev.braves（勇武）；
 *       词条−4/路；1必败/满值必成；人脉≥14失败重骰一次（贵人相助）。
 */
'use strict';
const N = +(process.argv[2] || 100000);
function rollDie(a) { return 1 + Math.floor(Math.random() * a); }
/* braveN=乡勇数(勇武+2/张), menN=庄客数(非勇武+1/张) */
function sim(a, helpers, dc, tags, yun, menN, braveN, braveCap) {
  const b = helpers.reduce((s, h) => s + Math.floor(h / 4), 0)
    + Math.min(menN || 0, 3)
    + Math.min(braveN || 0, braveCap || 0) * 2;
  const d = Math.max(2, dc - tags * 4);
  let win = 0;
  for (let i = 0; i < N; i++) {
    let r = rollDie(a), ok = r === a ? true : r === 1 ? false : r + b >= d;
    if (!ok && yun >= 14) { r = rollDie(a); ok = r === a ? true : r === 1 ? false : r + b >= d; }
    if (ok) win++;
  }
  return (win / N * 100).toFixed(1) + '%';
}
const rows = [
  // [名, 领队属性, 助手[], DC, 词条数, 运, 庄客, 乡勇, 乡勇槽]
  ['吴用智18 智取DC13 双词条 单干', 18, [], 13, 2, 10, 0, 0, 0],
  ['吴用智18 智取DC13 双词条 +2助手(14,12)', 18, [14, 12], 13, 2, 10, 0, 0, 0],
  ['李逵勇20 强取DC10 勇词条 单干', 20, [], 10, 1, 4, 0, 0, 3],
  ['李逵勇20 强取DC10 勇词条 +2乡勇', 20, [], 10, 1, 4, 0, 2, 3],
  ['李逵勇20 强取DC10 无词条 +3乡勇', 20, [], 10, 0, 4, 0, 3, 3],
  ['晁盖勇14 劫富DC10 勇词条 +1助手(14)', 14, [14], 10, 1, 14, 0, 0, 2],
  ['晁盖勇14 劫富DC10 勇词条 +2乡勇', 14, [], 10, 1, 14, 0, 2, 2],
  ['刘唐勇14 操练DC8 勇词条 +2乡勇', 14, [], 8, 1, 8, 0, 2, 2],
  ['白胜勇4 错配DC10 无词条', 4, [], 10, 0, 12, 0, 0, 0],
  ['白胜身14 探庄DC9 特词条', 14, [], 9, 1, 12, 0, 0, 0],
  ['宋江人脉18 贵人相助 智16打点DC9 智词条', 16, [], 9, 1, 18, 0, 0, 0],
  ['人力×3 杂务DC5 (d6+3)', 6, [], 5, 0, 1, 3, 0, 0],
  ['吴用+3庄客 智取DC13 双词条', 18, [], 13, 2, 10, 3, 0, 0],
  ['白胜身14 探DC7 特词条（一站式探）', 14, [], 7, 1, 12, 0, 0, 0],
  ['白胜人脉12 请DC7 智词条（一站式请）', 12, [], 7, 1, 12, 0, 0, 0],
  ['晁盖人脉14 请DC7 全词条+贵人相助', 14, [], 7, 1, 14, 0, 0, 0],
  ['李逵人脉4 请DC11 脾气不合+4 无词条', 4, [], 11, 0, 4, 0, 0, 0],
];
console.log('N=' + N + ' / 配置');
rows.forEach(([n, a, h, d, t, y, m, br, bc]) => console.log(n + ': ' + sim(a, h, d, t, y, m, br, bc)));

/* v0.8.2 传闻每人独立判定：每人自掷探骰+请骰，合计 = 1 − ∏(1 − 探×请)
 * 口径直接取自引擎 rumorProfile（避免手算词条与实装不一致） */
console.log('\n—— 传闻每人独立判定（引擎口径 rumorProfile） ——');
const path = require('path');
const D = require(path.join(__dirname, '../js/data.js'));
const E = require(path.join(__dirname, '../js/engine.js'));
const gSim = E.newGame(11);
E.startXun(gSim);
gSim.prestige = 60; // 排除威望预算干扰，只看检定
gSim.heroes.likui = JSON.parse(JSON.stringify(D.HEROES.likui)); gSim.roster.push('likui');
const wSim = gSim.windows[0];
const groups = [
  ['晁盖单干', ['chaogai']],
  ['白胜单干', ['baisheng']],
  ['刘唐单干', ['liutang']],
  ['李逵单干（脾气不合）', ['likui']],
  ['晁盖+白胜 分头去请', ['chaogai', 'baisheng']],
  ['三人分头（晁盖+白胜+刘唐）', ['chaogai', 'baisheng', 'liutang']],
];
groups.forEach(([n, ids]) => {
  const rp = E.rumorProfile(gSim, wSim, ids);
  const parts = rp.perHero.map(h => h.name + ' 探' + h.scoutProf.total + '%×请' + h.inviteProf.total + '%' +
    (h.mismatch ? '(不合+' + D.CFG.inviteMismatchPenalty + ')' : '') + '=' + Math.round(h.pSuccess * 100) + '%');
  console.log(n + '：' + parts.join(' ／ ') + ' → 合计 ' + rp.total + '%');
});
/* 已探明后只请（免探骰） */
{
  const w2 = { ...wSim, state: 'scouted' };
  const a = E.rumorProfile(gSim, wSim, ['baisheng']).perHero[0];
  const b = E.rumorProfile(gSim, w2, ['baisheng']).perHero[0];
  console.log('已探明·白胜只请：' + Math.round(b.pSuccess * 100) + '%（免探骰，比首探提升 ' +
    Math.round((b.pSuccess - a.pSuccess) * 100) + 'pt）');
  const c = E.rumorProfile(gSim, w2, ['chaogai', 'baisheng']);
  console.log('已探明·晁盖+白胜只请：合计 ' + c.total + '%');
}
/* Monte Carlo 交叉校验（用引擎 rollRumor 实掷，验证解析率） */
{
  const ids = ['chaogai', 'baisheng'];
  let win = 0;
  for (let i = 0; i < N; i++) {
    const gg = E.newGame(1000 + i);
    E.startXun(gg); gg.prestige = 60;
    if (E.rollRumor(gg, gg.windows[0], ids).win) win++;
  }
  const analytic = E.rumorProfile(gSim, wSim, ids).total;
  console.log('实掷校验 晁盖+白胜：' + (win / N * 100).toFixed(1) + '%（解析 ' + analytic + '%，N=' + N + '）');
}

/* 人力吞吐量三旬期望（解析估算，非随机）：
 * 慕名而来 prestige≥16 每旬+3；流民来投 出现率2/5×成功率~0.7×6；招募兜底。 */
console.log('\n—— 人力吞吐量（三旬期望） ——');
const famePerXun = 3, fameStartXun = 2; // 开局威望12，章回+4后xun2起≥16
const refugeeAppear = 2 / 5, refugeeWin = 0.7, refugeeMen = 6;
const fameTotal = famePerXun * (3 - fameStartXun + 1);
const refugeeTotal = refugeeAppear * refugeeWin * refugeeMen * 3;
console.log('慕名而来（xun2-3）: +' + fameTotal);
console.log('流民来投期望: +' + refugeeTotal.toFixed(1));
console.log('合计期望庄客: ' + (fameTotal + refugeeTotal).toFixed(1) + ' → 10:1 可训乡勇 ' + ((fameTotal + refugeeTotal) / 10).toFixed(1) + ' 名（招募可补足）');