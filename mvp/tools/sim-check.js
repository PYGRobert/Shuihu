/* v0.7 检定制 Monte Carlo 复跑工具
 * 用法：node tools/sim-check.js [N]
 * 口径：d(领队关键属性)均匀骰；助手+floor(attr/4)≤2人；人力+1/张≤3；
 *       词条−4/路；1必败/满值必成；运≥14失败重骰一次。
 */
'use strict';
const N = +(process.argv[2] || 100000);
function rollDie(a) { return 1 + Math.floor(Math.random() * a); }
function sim(a, helpers, dc, tags, yun, laborN) {
  const b = helpers.reduce((s, h) => s + Math.floor(h / 4), 0) + Math.min(laborN || 0, 3);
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
  ['吴用智18 智取DC13 双词条 单干', 18, [], 13, 2, 10, 0],
  ['吴用智18 智取DC13 双词条 +2助手(14,12)', 18, [14, 12], 13, 2, 10, 0],
  ['吴用智18 智取DC13 无词条', 18, [], 13, 0, 10, 0],
  ['李逵勇20 强取DC10 勇词条 单干', 20, [], 10, 1, 4, 0],
  ['李逵勇20 强取DC10 无词条', 20, [], 10, 0, 4, 0],
  ['晁盖勇14 劫富DC10 勇词条 +1助手(14)', 14, [14], 10, 1, 14, 0],
  ['白胜勇4 错配DC10 无词条', 4, [], 10, 0, 12, 0],
  ['白胜身14 探庄DC9 特词条', 14, [], 9, 1, 12, 0],
  ['宋江运18 福佑 智16打点DC9 智词条', 16, [], 9, 1, 18, 0],
  ['人力×3 杂务DC5 (d6+3)', 6, [], 5, 0, 1, 3],
  ['吴用+3庄客 智取DC13 双词条', 18, [], 13, 2, 10, 3],
];
console.log('N=' + N + ' / 配置');
rows.forEach(([n, a, h, d, t, y, l]) => console.log(n + ': ' + sim(a, h, d, t, y, l)));