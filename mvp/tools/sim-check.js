/* v0.8 检定制 Monte Carlo 复跑工具
 * 用法：node tools/sim-check.js [N]
 * 口径：d(领队关键属性)均匀骰；好汉助手+floor(attr/4)≤2人；
 *       庄客+1/张≤3（非勇武）；乡勇+2/张≤ev.braves（勇武）；
 *       词条−4/路；1必败/满值必成；运≥14失败重骰一次。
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
  ['宋江运18 福佑 智16打点DC9 智词条', 16, [], 9, 1, 18, 0, 0, 0],
  ['人力×3 杂务DC5 (d6+3)', 6, [], 5, 0, 1, 3, 0, 0],
  ['吴用+3庄客 智取DC13 双词条', 18, [], 13, 2, 10, 3, 0, 0],
  ['白胜身14 探DC7 特词条（一站式探）', 14, [], 7, 1, 12, 0, 0, 0],
  ['白胜运12 请DC7 智词条（一站式请）', 12, [], 7, 1, 12, 0, 0, 0],
  ['晁盖运14 请DC7 全词条+福佑', 14, [], 7, 1, 14, 0, 0, 0],
  ['李逵运4 请DC11 脾气不合+4 无词条', 4, [], 11, 0, 4, 0, 0, 0],
];
console.log('N=' + N + ' / 配置');
rows.forEach(([n, a, h, d, t, y, m, br, bc]) => console.log(n + ': ' + sim(a, h, d, t, y, m, br, bc)));

/* 一站式联合成功率（探成×请成，独立骰） */
console.log('\n—— 传闻一站式联合成功率（探×请） ——');
function pWin(a, dc, tags, yun) {
  const b = 0, d = Math.max(2, dc - tags * 4);
  let win = 0;
  for (let i = 0; i < N; i++) {
    let r = rollDie(a), ok = r === a ? true : r === 1 ? false : r + b >= d;
    if (!ok && yun >= 14) { r = rollDie(a); ok = r === a ? true : r === 1 ? false : r + b >= d; }
    if (ok) win++;
  }
  return win / N;
}
const combos = [
  ['晁盖+白胜 探(身14特)×请(运14全福佑)', [14, 7, 1, 12], [14, 7, 1, 14]],
  ['白胜单干 探(身14特)×请(运12智)', [14, 7, 1, 12], [12, 7, 1, 12]],
  ['晁盖单干 探(身12特)×请(运14全福佑)', [12, 7, 1, 12], [14, 7, 1, 14]],
];
combos.forEach(([n, s, iv]) => {
  const ps = pWin(...s), pi = pWin(...iv);
  console.log(n + ': 探' + (ps * 100).toFixed(1) + '% × 请' + (pi * 100).toFixed(1) + '% = ' + (ps * pi * 100).toFixed(1) + '%');
});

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