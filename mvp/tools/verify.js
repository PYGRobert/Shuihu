/* MVP 引擎级验证（R3布防制 · v0.8）：开始→章回抉择→多点位派驻→旬末统一结算→结局
 * 核心断言：一旬不可兼差 / 威望=同时在外容量 / 随机点位不处理有后果 / 常驻稳定产出
 * v0.8新增：乡勇训练10:1 / 传闻打探即时·相请旬末·同脾气 / 酒宴免掷全员+6 / 月度漂移 / 出走 / 离心事件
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
  const feast = g.spots.find(s => s.data.id === 'feast');
  const ev = g.spots.find(s => s.kind === 'event');
  assert(g.spots.filter(s => s.kind === 'station').length === 4, '常驻好汉点位×4每旬都在（庄务/官府/操练/酒宴）');
  const choreSp = g.spots.find(s => s.kind === 'chore');
  assert(!!choreSp && choreSp.data.sub.length === 2, '纯人力杂务合并为1个复合点（含修屋/渔猎2子项）');
  assert(choreSp.data.sub.every(s => s.manpowerOnly), '杂务子项均为纯人力（不选好汉）');
  assert(!g.spots.some(s => s.kind === 'station' && s.data.manpowerOnly), '纯人力项不再各占一个常驻点');
  assert(g.spots.filter(s => s.kind === 'event' && !s.alien).length === 2, '随机点位×2');
  assert(!!feast && feast.data.noRoll, '共赏酒宴常驻（noRoll）');
  assert(g.spots.some(s => s.kind === 'main'), '章回点位在图上');
  assert(E.assign(g, farm.uid, []).error, '空派拒绝');
  assert(E.assign(g, farm.uid, ['wuyong']).error, '未入伙者不可派');
  const r1 = E.assign(g, farm.uid, ['liutang']);
  assert(r1.ok && r1.grain === 0, '刘唐派驻庄务（派人免扣银）');
  const dup = E.assign(g, drill.uid, ['liutang']);
  assert(dup.error && dup.error.includes('兼差'), '一旬不可兼差：刘唐已被占用');
  const r2 = E.assign(g, drill.uid, ['baisheng']);
  assert(r2.ok, '白胜派驻操练（并行第二点位）');
  const over = E.assign(g, ev.uid, ['chaogai']);
  assert(over.error && over.error.includes('威望'), '威望=同时在外容量：第三人超限拒派（' + over.error + '）');
  const un = E.unassign(g, farm.uid);
  assert(un.ok && un.refund === 0, '撤回无开销可退（farm免银）');
  const gf = g.spots.find(s => s.data.id === 'guanfu');
  const gBefore = g.grain;
  const rg = E.assign(g, gf.uid, ['chaogai']);
  assert(rg.ok && g.grain === gBefore - 25, '点位开销即扣（打点官府−25）');
  const ung = E.unassign(g, gf.uid);
  assert(ung.ok && ung.refund === 25 && g.grain === gBefore, '撤回退点位开销（+25）');
  // 酒宴动态开销=8×在寨人数，扣与退
  const fBefore = g.grain;
  const rf = E.assign(g, feast.uid, ['chaogai']);
  assert(rf.ok && g.grain === fBefore - 8 * g.roster.length, '酒宴动态开销即扣（8×人数=' + (8 * g.roster.length) + '）');
  const unf = E.unassign(g, feast.uid);
  assert(unf.ok && unf.refund === 8 * g.roster.length && g.grain === fBefore, '酒宴撤回退开销');
  E.unassign(g, drill.uid);
  const r3 = E.assign(g, ev.uid, ['liutang', 'baisheng']);
  assert(r3.ok, '撤回后刘唐可改派他处');
}

console.log('\n—— 人力/乡勇用例（v0.8） ——');
{
  const g = E.newGame(3);
  E.startXun(g);
  E.addLabor(g, 10, 0);
  assert(g.labor.men === 10 && g.labor.braves === 0, '收编10庄客');
  const drill = g.spots.find(s => s.data.id === 'drill');
  // 强制操练成功：派晁盖+刘唐（勇14领队d14+助手3，dc8−4=4，高成功率）；用种子多试
  let trained = false;
  for (let seed = 1; seed < 40 && !trained; seed++) {
    const gg = E.newGame(seed);
    E.startXun(gg);
    E.addLabor(gg, 10, 0);
    const dr = gg.spots.find(s => s.data.id === 'drill');
    E.resolveMain(gg, gg.spots.find(s => s.kind === 'main').uid, 0);
    E.assign(gg, dr.uid, ['chaogai', 'liutang']);
    const r = E.settleXun(gg);
    const drRes = r.results.find(x => x.spot.data.id === 'drill');
    if (drRes && drRes.win && gg.labor.braves === 1 && gg.labor.men === 0) trained = true;
  }
  assert(trained, '操练成功且庄客≥10 → 10庄客训成1乡勇');
  // 乡勇助手+2（勇武），庄客不可进勇武点位
  const g2 = E.newGame(5);
  E.startXun(g2);
  E.addLabor(g2, 0, 2);
  const robLike = g2.spots.find(s => s.kind === 'event' && s.data.key === 'yong') || { data: { key: 'yong', dc: 10, tags: ['勇'], braves: 2 } };
  const prof = E.diceProfile(g2, { key: 'yong', dc: 10, tags: ['勇'], braves: 2 }, ['liutang', 'L0', 'L1']);
  assert(prof.braveAssist === 4, '乡勇×2助手+4（+2/张）');
  const menProf = E.diceProfile(g2, { key: 'zhi', dc: 8, tags: [], labor: 3 }, ['baisheng', 'L0']);
  assert(menProf.braveAssist === 0, '乡勇不进非勇武点位（braveAssist=0）');
  // 慕名而来：威望≥16每旬+3庄客
  const g3 = E.newGame(8);
  g3.prestige = 16;
  E.startXun(g3);
  assert(g3.labor.men >= 3, '慕名而来：威望≥16开旬+3庄客（实际' + g3.labor.men + '）');
}

console.log('\n—— 传闻一站式·每人独立判定用例（v0.8.2） ——');
{
  const g = E.newGame(11);
  E.startXun(g);
  const rumor = g.spots.find(s => s.kind === 'rumor');
  assert(!!rumor && rumor.data.hero === 'wuyong' && g.windows[0].state === 'open', '传闻作常驻点位挂图（吴用，open）');
  assert(g.spots.filter(s => s.kind === 'rumor').length === 1, '每旬一个传闻常驻点位');
  // 一站式：派晁盖+白胜，各掷各的探/请；找任一人双成的种子
  let joined = false, joinSeed = 0;
  for (let seed = 1; seed < 120 && !joined; seed++) {
    const gg = E.newGame(seed);
    E.startXun(gg);
    const ru = gg.spots.find(s => s.kind === 'rumor');
    if (E.assign(gg, ru.uid, ['chaogai', 'baisheng']).error) continue;
    E.resolveMain(gg, gg.spots.find(s => s.kind === 'main').uid, 0);
    const r = E.settleXun(gg);
    const rr = r.results.find(x => x.type === 'rumor');
    if (rr && rr.win && gg.roster.includes('wuyong') && gg.windows[0].state === 'joined') { joined = true; joinSeed = seed; }
  }
  assert(joined, '一人探请双成→入伙不扣银（种子' + joinSeed + '）');
  // 每人独立：两人都掷了自己的探骰，互不加成；一人成即成
  {
    const gg = E.newGame(joinSeed);
    E.startXun(gg);
    const ru = gg.spots.find(s => s.kind === 'rumor');
    E.assign(gg, ru.uid, ['chaogai', 'baisheng']);
    E.resolveMain(gg, gg.spots.find(s => s.kind === 'main').uid, 0);
    const rr = E.settleXun(gg).results.find(x => x.type === 'rumor');
    const ph = rr.rumor.perHero;
    assert(ph.length === 2 && ph.every(x => x.scout && x.scout.prof.sides > 0), '两人各掷独立探骰（perHero=2）');
    assert(ph.every(x => x.scout.prof.dc === D.CFG.scoutDc - D.CFG.dcTagCut * (x.scout.prof.parts.dcCut / D.CFG.dcTagCut)), '各人探DC按各自词条独立减免');
    assert(rr.win === ph.some(x => x.success), '一人请成即成（win=some(success)）');
    const winner = ph.find(x => x.success);
    assert(!!winner && rr.text.includes(winner.name), '判词点名请成者（' + (winner && winner.name) + '）');
    // 合计率 = 1 − ∏(1−p)
    const rp = E.rumorProfile(gg, gg.windows[0], ['chaogai', 'baisheng']);
    const pNone = rp.perHero.reduce((s, x) => s * (1 - x.pSuccess), 1);
    assert(rp.total === Math.round((1 - pNone) * 100), '合计率=1−∏(1−各人探×请)（' + rp.total + '%）');
    assert(rp.total > Math.max(...rp.perHero.map(x => Math.round(x.pSuccess * 100))), '多人合计高于任一单人（分头去请的收益）');
  }
  // 探成请败：身份揭出scouted持久，下旬只请；找种子
  let scoutedFail = false, sfSeed = 0;
  for (let seed = 1; seed < 200 && !scoutedFail; seed++) {
    const gg = E.newGame(seed);
    E.startXun(gg);
    const ru = gg.spots.find(s => s.kind === 'rumor');
    if (E.assign(gg, ru.uid, ['baisheng']).error) continue; // 白胜探身14高成，人脉12请易败
    E.resolveMain(gg, gg.spots.find(s => s.kind === 'main').uid, 0);
    const r = E.settleXun(gg);
    const rr = r.results.find(x => x.type === 'rumor');
    if (rr && !rr.win && rr.rumor.anyScout && gg.windows[0].state === 'scouted') { scoutedFail = true; sfSeed = seed; }
  }
  assert(scoutedFail, '探成请败→scouted持久（种子' + sfSeed + '）');
  if (scoutedFail) {
    const gg = E.newGame(sfSeed);
    E.startXun(gg);
    const ru = gg.spots.find(s => s.kind === 'rumor');
    E.assign(gg, ru.uid, ['baisheng']);
    E.resolveMain(gg, gg.spots.find(s => s.kind === 'main').uid, 0);
    E.settleXun(gg); // 探成请败
    E.startXun(gg); // 下旬
    const ru2 = gg.spots.find(s => s.kind === 'rumor');
    assert(!!ru2 && ru2.data.scouted && gg.windows[0].state === 'scouted', '过旬不散：下旬传闻仍在且已探明');
    const rp = E.rumorProfile(gg, gg.windows[0], ['chaogai']);
    assert(rp.needScout === false, '已探明下旬只请（needScout=false）');
    assert(rp.perHero[0].pSuccess === rp.perHero[0].inviteProf.total / 100, '已探明后单人率=请率（免探骰）');
  }
  // 同脾气软门槛：李逵（anchor−80）请吴用（0）→请DC+4，不拒派
  const g2 = E.newGame(11);
  E.startXun(g2);
  g2.prestige = 40; // 抬高威望，排除预算干扰，单测软门槛
  g2.heroes.likui = JSON.parse(JSON.stringify(D.HEROES.likui)); g2.roster.push('likui');
  const ru2 = g2.spots.find(s => s.kind === 'rumor');
  const okAssign = E.assign(g2, ru2.uid, ['likui']);
  assert(okAssign.ok, '脾气不合仍可派（软门槛不拒派）');
  const rp2 = E.rumorProfile(g2, g2.windows[0], ['likui']).perHero[0];
  assert(rp2.mismatch && rp2.inviteDc === D.CFG.inviteDc + D.CFG.inviteMismatchPenalty, '脾气不合请DC+4（' + rp2.inviteDc + '）');
  // 人脉维度（v0.8.4）：探与请两道都用人脉骰面；贵人相助门槛沿用
  assert(D.ATTR_CN.yun === '人脉', '第四维改名：运势→人脉');
  const rp3 = E.rumorProfile(g2, g2.windows[0], ['chaogai']).perHero[0];
  assert(rp3.inviteProf.sides === g2.heroes.chaogai.attrs.yun, '请骰面=请者人脉值（d' + rp3.inviteProf.sides + '）');
  assert(rp3.scoutProf.sides === g2.heroes.chaogai.attrs.yun, '探骰面=探者人脉值（d' + rp3.scoutProf.sides + '，v0.8.4 由身手改人脉）');
  assert(rp3.scoutProf.key === 'yun' && rp3.inviteProf.key === 'yun', '探请两道 key 均为 yun');
  assert(g2.spots.find(s => s.kind === 'rumor').data.key === 'yun', '传闻点位 key=yun（UI属性签据此显示人脉）');
  // 白胜身手14但人脉12：改人脉后探骰必须是d12而非d14
  {
    const rpB = E.rumorProfile(g2, g2.windows[0], ['baisheng']).perHero[0];
    assert(rpB.scoutProf.sides === 12 && g2.heroes.baisheng.attrs.shen === 14,
      '白胜探骰d12（人脉）而非d14（身手），口径已统一');
  }
  assert(rp3.inviteProf.reroll === (g2.heroes.chaogai.attrs.yun >= D.CFG.rerollYun), '贵人相助：人脉≥' + D.CFG.rerollYun + '触发重骰');
  // 过月才散：月末未成传闻过期
  const g3 = E.newGame(31);
  g3.xun = 3;
  E.startXun(g3);
  const ms3 = g3.spots.find(s => s.kind === 'main');
  if (ms3 && ms3.data.kind === 'climax') E.assign(g3, ms3.uid, ['chaogai', 'liutang', 'baisheng']);
  E.settleXun(g3); // 月末，传闻无人处理
  assert(g3.windows[0].state === 'left', '过月才散：月末未成传闻过期（left）');
  // 光点错位（修「探出来没请到人会消失」）：多传闻同存时坐标互不覆盖，已探明者优先占首槽
  {
    const g4 = E.newGame(5);
    let allUnique = true, scoutedFirst = true;
    for (let x = 1; x <= 8; x++) {
      g4.xun = x; E.startXun(g4);
      const ru = g4.spots.filter(s => s.kind === 'rumor');
      const keys = ru.map(r => r.data.pos.x + ',' + r.data.pos.y);
      if (new Set(keys).size !== keys.length) allUnique = false;
      const si = ru.findIndex(r => r.data.scouted);
      if (si > 0) scoutedFirst = false;
      if (ru[0]) { const w = g4.windows[ru[0].winIdx]; if (w.state === 'open') w.state = 'scouted'; }
    }
    assert(allUnique, '多传闻光点错位：连续8旬坐标互不覆盖（修「探明后消失」）');
    assert(scoutedFirst, '已探明的「相请」优先占首槽，不被新传闻盖住');
  }
}

console.log('\n—— 传闻信息分层用例（v0.8.5：未探明只给通用渠道，不剧透是谁） ——');
{
  // 每条传闻的身份特征词：未探明阶段一律不得出现在 标题/正文/说明/评估 中
  const LEAK = {
    wuyong: ['吴用', '学究', '加亮', '智多星', '诸葛'],
    gongsun: ['公孙', '道士', '入云龙', '松文', '剑'],
    songjiang: ['宋江', '押司', '及时雨', '呼保义'],
    ruans: ['阮', '石碣', '三条汉子', '小二', '小五', '小七'],
    likui: ['李逵', '黑旋风', '板斧', '黑凛凛', '沂州'],
  };
  const allNames = Object.values(D.HEROES).map(h => h.name);
  let leaked = 0, titled = 0, revealed = 0, hintOk = 0;
  D.WINDOWS.forEach((w, i) => {
    const g = E.newGame(7);
    g.xun = 9;
    g.windows.forEach((x, j) => { x.state = j === i ? 'open' : 'left'; x.cooldownUntil = 0; });
    E.startXun(g);
    const sp = g.spots.find(s => s.kind === 'rumor' && s.winIdx === i);
    if (!sp) { leaked++; console.error('  ✘ ' + w.hero + ' 未挂图'); return; }
    const blob = sp.data.title + sp.data.text + sp.data.note + (sp.data.hint || '');
    const hit = LEAK[w.hero].filter(n => blob.includes(n)).concat(allNames.filter(n => blob.includes(n)));
    if (hit.length) { leaked++; console.error('  ✘ ' + w.hero + ' 未探明剧透：' + hit.join('/')); }
    if (sp.data.title === w.source) titled++;
    if (sp.data.hint === null || sp.data.hint === undefined) hintOk++;
    // 探明后必须揭身份 + 给评估
    g.windows[i].state = 'scouted'; E.startXun(g);
    const sp2 = g.spots.find(s => s.kind === 'rumor' && s.winIdx === i);
    // 三阮为组合单位（name='三阮'，揭示写'阮氏三雄'），故按绰号判定揭示
    if (sp2 && sp2.data.text.includes(D.HEROES[w.hero].nickname) && sp2.data.hint === w.hint) revealed++;
  });
  assert(leaked === 0, '5条传闻未探明文案零剧透（不含姓名/绰号/特征/引荐人）');
  assert(titled === D.WINDOWS.length, '未探明标题＝通用渠道名（酒肆闲谈/茶坊耳语/官场风声/渔家闲话/江湖传闻）');
  assert(hintOk === D.WINDOWS.length, '未探明不给人物评估（hint=null）');
  assert(revealed === D.WINDOWS.length, '探明后揭示真实姓名+一句话评估（hint）');
  assert(D.WINDOWS.every(w => w.reveal && w.reveal.includes(D.HEROES[w.hero].nickname)), '每条均配 reveal 揭示文案（含绰号）');
  // 通用渠道描述必须表达「可派人打探联系」的意图
  assert(D.WINDOWS.every(w => /打听|听着|去走一趟|去接|引荐/.test(w.text)), '未探明文案含「可派人打探」的行动指向');
  // 门槛不得在未探明阶段拦截（否则报错文案提前剧透访的是谁）
  {
    const g = E.newGame(7);
    g.xun = 9;
    const ri = D.WINDOWS.findIndex(w => w.hero === 'ruans'); // 需吴用引荐 + 好感≥50
    g.windows.forEach((x, j) => { x.state = j === ri ? 'open' : 'left'; x.cooldownUntil = 0; });
    E.startXun(g);
    const sp = g.spots.find(s => s.kind === 'rumor' && s.winIdx === ri);
    const errOpen = E.validateAssign(g, sp, ['chaogai']);
    assert(!errOpen, '未探明：引荐/好感门槛不拦截打探（避免报错剧透）');
    g.windows[ri].state = 'scouted'; E.startXun(g);
    const sp2 = g.spots.find(s => s.kind === 'rumor' && s.winIdx === ri);
    const errScouted = E.validateAssign(g, sp2, ['chaogai']);
    assert(!!errScouted && errScouted.includes('引荐'), '探明后：引荐硬门槛生效（' + errScouted + '）');
    assert(sp2.data.note.includes('吴用'), '探明后说明里才出现引荐人');
    assert(!sp.data.note.includes('吴用'), '未探明说明里不出现引荐人');
  }
}

console.log('\n—— 点位可点性用例（v0.8.4 语义落位 + 真实签盒） ——');
{
  // 地名签占位：按 style.css .place 真实盒模型推算（原手估偏小会漏判压签）
  // vertical-rl: 宽=字号+左右padding2×2+border2；高=字数×(字号+字距3)+上下padding5×2+border2
  const LABELS = [
    { n: '郓城县', left: 87, top: 13, chars: 3, fs: 12, vert: true },
    { n: '东溪村', left: 88, top: 40, chars: 3, fs: 12, vert: true },
    { n: '黄泥冈', left: 6, top: 27, chars: 3, fs: 12, vert: true },
    { n: '八百里水泊', left: 30, top: 72, chars: 5, fs: 13, vert: true },
    { n: '黄河北岸', left: 24, top: 2, chars: 4, fs: 11, vert: false },
  ];
  function labelBox(l, W, H) {
    const ls = l.vert ? 3 : 2, pv = l.vert ? 5 : 2, ph = l.vert ? 2 : 6;
    const w = l.vert ? l.fs + ph * 2 + 2 : l.chars * (l.fs + ls) + ph * 2 + 2;
    const h = l.vert ? l.chars * (l.fs + ls) + pv * 2 + 2 : l.fs + pv * 2 + 2;
    return { n: l.n, x0: l.left / 100 * W, y0: l.top / 100 * H,
      x1: l.left / 100 * W + w + 2, y1: l.top / 100 * H + h + 2 };
  }
  // 与 ui.updateMapMode 同式：hot = clamp(22, 图宽×0.125, 44)
  const hotOf = w => Math.max(22, Math.min(44, Math.round(w * 0.125)));
  function scan(spots, W, H) {
    const hot = hotOf(W), bad = [], pressed = [];
    const boxes = LABELS.map(l => labelBox(l, W, H));
    let minD = Infinity;
    spots.forEach((s, i) => {
      const a = s.data.pos;
      const X = a.x / 100 * W, Y = a.y / 100 * H;
      boxes.forEach(b => {
        if (X + hot / 2 > b.x0 && X - hot / 2 < b.x1 && Y + hot / 2 > b.y0 && Y - hot / 2 < b.y1) pressed.push(s.data.title + '压' + b.n);
      });
      for (let j = i + 1; j < spots.length; j++) {
        const b = spots[j].data.pos;
        const dx = Math.abs(X - b.x / 100 * W), dy = Math.abs(Y - b.y / 100 * H);
        minD = Math.min(minD, Math.hypot(dx, dy));
        if (dx < hot && dy < hot) bad.push(s.data.title + '×' + spots[j].data.title);
      }
    });
    return { bad, pressed, minD };
  }
  // 45 组（5种子×9旬）最坏同屏：传闻全探明保留 + 全员低好感触发离心
  let overlap = 0, press = 0, worstMin = Infinity, maxSpots = 0;
  [11, 5, 31, 42, 777].forEach(seed => {
    const g = E.newGame(seed);
    for (let x = 1; x <= 9; x++) {
      g.xun = x; E.startXun(g);
      g.roster.forEach(id => g.heroes[id].favor = 5);
      g.windows.forEach(w => { if (w.state === 'open') w.state = 'scouted'; });
      g.xun = x; E.startXun(g);
      const r = scan(g.spots, 360, 450);
      overlap += r.bad.length; press += r.pressed.length;
      worstMin = Math.min(worstMin, r.minD); maxSpots = Math.max(maxSpots, g.spots.length);
    }
  });
  assert(overlap === 0, '竖屏360×450：45组最坏同屏（最多' + maxSpots + '点）热区零重叠');
  assert(press === 0, '所有点位不压图书法地名签');
  assert(worstMin >= 48, '最小中心距 ' + worstMin.toFixed(0) + 'px ≥ 48（热区44+余量）');
  // 窄图自适应：横屏最窄176宽时热区缩到22px，仍不互叠
  {
    const g = E.newGame(5); g.xun = 4; E.startXun(g);
    g.windows.forEach(w => { if (w.state === 'open') w.state = 'scouted'; });
    g.roster.forEach(id => g.heroes[id].favor = 5);
    E.startXun(g);
    [[320, 400, '小屏320'], [256, 320, '横屏中256'], [176, 220, '横屏最窄176']].forEach(([w, h, lab]) => {
      const r = scan(g.spots, w, h);
      assert(r.bad.length === 0 && r.pressed.length === 0, lab + '：热区' + hotOf(w) + 'px 自适应后零重叠零压签');
    });
  }
  // 传闻同屏上限=槽位数，不产生"排队但看不见"的暗状态
  {
    const g = E.newGame(7);
    let ok = true;
    for (let x = 1; x <= 9; x++) {
      g.xun = x; E.startXun(g);
      const live = g.windows.filter(w => w.state === 'open' || w.state === 'scouted').length;
      const ru = g.spots.filter(s => s.kind === 'rumor').length;
      if (live > D.CFG.rumorSlots || ru !== live) ok = false;
    }
    assert(ok, '传闻同存≤' + D.CFG.rumorSlots + '且全部挂图（无隐形排队）');
  }
}

console.log('\n—— 庄上杂务用例（v0.8.4 复合点加减号派人） ——');
{
  const g = E.newGame(31);
  E.startXun(g);
  const cs = g.spots.find(s => s.kind === 'chore');
  assert(!!cs && cs.alloc.length === 2 && E.choreTotal(cs) === 0, '杂务点初始未拨人（alloc全0）');
  assert(!!E.assignChore(g, cs.uid, [0, 0]).error, '零人拒派');
  assert(!!E.assignChore(g, cs.uid, [4, 0]).error, '超单项上限拒派（修屋最多3人）');
  assert(!!E.assignChore(g, cs.uid, [-1, 1]).error, '负数拒派');
  // 庄客不足：初始 men=0
  assert(E.laborIds(g).length === 0, '开局无庄客');
  assert(!!E.assignChore(g, cs.uid, [1, 0]).error, '空闲庄客不足拒派');
  g.labor.men = 5;
  const r = E.assignChore(g, cs.uid, [3, 2]);
  assert(r.ok && cs.assigned.length === 5 && E.choreTotal(cs) === 5, '拨3修屋+2渔猎=5名庄客');
  assert(new Set(cs.assigned).size === 5, '同一庄客不兼两子项（id不重复）');
  const subs = E.choreSubIds(g, cs);
  assert(subs[0].length === 3 && subs[1].length === 2, '子项切片人数与alloc一致');
  assert(subs[0].every(id => !subs[1].includes(id)), '两子项人手互不重叠');
  // 好汉不占：杂务不消耗威望，也不收好汉
  assert(g.prestigeUsed === 0, '杂务不占威望');
  const farm = g.spots.find(s => s.data.id === 'farm');
  E.assign(g, farm.uid, ['liutang']);
  assert(E.choreTotal(cs) === 5 && cs.assigned.length === 5, '好汉派往别处不影响杂务人手');
  // 逐项独立成功率：d6+庄客助手，修屋dc5→3人=需2→83%，渔猎dc6→2人=需4→50%
  const prof = E.choreProfile(g, cs);
  assert(prof[0].prof.sides === D.CFG.laborDie && prof[0].prof.dc === 5, '修屋掷d6、门槛5');
  assert(prof[0].total === 83 && prof[1].total === 50, '3人修屋83% / 2人渔猎50%（各掷各的）');
  assert(prof[0].prof.bonus === 3 && prof[1].prof.bonus === 2, '庄客助手+1/人（无好汉领队）');
  // 撤回：alloc 归零、人手释放
  const un = E.unassign(g, cs.uid);
  assert(un.ok && E.choreTotal(cs) === 0 && cs.assigned.length === 0, '撤回后alloc与assigned均归零');
  // 改派：换分配不重复占人
  E.assignChore(g, cs.uid, [1, 1]);
  assert(cs.assigned.length === 2 && E.choreTotal(cs) === 2, '改派2人（1+1）不累积占用');
  // 结算：逐子项独立掷骰，汇总一条 chore 结果
  const ms = g.spots.find(s => s.kind === 'main');
  if (ms && ms.data.kind !== 'climax') E.resolveMain(g, ms.uid, 0);
  const before = g.grain;
  const res = E.settleXun(g);
  const cr = res.results.find(x => x.type === 'chore');
  assert(!!cr && cr.subs.length === 2, '结算产出1条杂务结果含2子项');
  assert(cr.subs.every(s => s.roll && s.n === 1), '两子项各自掷骰（各1人）');
  assert(cr.subs.every(s => s.roll.d1 >= 1 && s.roll.d1 <= D.CFG.laborDie), '子项骰账保留原始点数d1');
  assert(cr.delta.grain === cr.subs.reduce((s, x) => s + (x.grain || 0), 0), '杂务汇总进项=逐项之和（+' + cr.delta.grain + '）');
  assert(cr.subs.every(s => s.text), '每子项各有判词');
  // 无人：明确提示而非静默
  const g2 = E.newGame(31);
  E.startXun(g2);
  const ms2 = g2.spots.find(s => s.kind === 'main');
  if (ms2 && ms2.data.kind !== 'climax') E.resolveMain(g2, ms2.uid, 0);
  const res2 = E.settleXun(g2);
  const cr2 = res2.results.find(x => x.type === 'chore');
  assert(!!cr2 && !cr2.win && cr2.text.includes('没拨人手'), '未拨人手有明确提示');
  // 只拨一项：另一项 skipped，不掷骰
  const g3 = E.newGame(31);
  E.startXun(g3);
  g3.labor.men = 2;
  E.assignChore(g3, g3.spots.find(s => s.kind === 'chore').uid, [2, 0]);
  const ms3 = g3.spots.find(s => s.kind === 'main');
  if (ms3 && ms3.data.kind !== 'climax') E.resolveMain(g3, ms3.uid, 0);
  const cr3 = E.settleXun(g3).results.find(x => x.type === 'chore');
  assert(cr3.subs[0].n === 2 && cr3.subs[1].skipped, '未拨人的子项跳过不掷骰');
}

console.log('\n—— 酒宴/人心/出走用例（v0.8） ——');
{
  const g = E.newGame(13);
  E.startXun(g);
  E.resolveMain(g, g.spots.find(s => s.kind === 'main').uid, 0);
  const feast = g.spots.find(s => s.data.id === 'feast');
  const favBefore = g.roster.map(id => g.heroes[id].favor);
  E.assign(g, feast.uid, ['chaogai']);
  const r = E.settleXun(g);
  const fr = r.results.find(x => x.type === 'feast');
  assert(!!fr && !fr.roll, '酒宴免掷骰（type=feast）');
  assert(g.roster.every((id, i) => g.heroes[id].favor >= favBefore[i] + 6 - 1), '酒宴全员好感+6（含派遣修正）');
  // 月度漂移：构造极端态度差，验证负漂移（李逵需先入伙）
  const g2 = E.newGame(17);
  g2.xun = 3; g2.axis = 100; // 极偏官府
  g2.heroes.likui = JSON.parse(JSON.stringify(D.HEROES.likui)); g2.roster.push('likui');
  g2.roster.forEach(id => { g2.heroes[id].favor = 50; });
  E.startXun(g2);
  const ms2 = g2.spots.find(s => s.kind === 'main');
  if (ms2 && ms2.data.kind === 'climax') E.assign(g2, ms2.uid, ['chaogai', 'liutang', 'baisheng']);
  const r2 = E.settleXun(g2);
  assert(r2.report.month, '第3旬为月末');
  const likuiChange = r2.report.favChanges.find(c => c.id === 'likui');
  assert(likuiChange && likuiChange.delta < 0, '李逵（anchor−80）极偏官府时月度负漂移（' + (likuiChange ? likuiChange.delta : 'NA') + '）');
  // 出走：月末favor≤0移出roster（用刘唐anchor−80，favor=1，axis100→漂移−12→0）
  const g3 = E.newGame(19);
  g3.xun = 3; g3.axis = 100;
  g3.heroes.liutang.favor = 1;
  E.startXun(g3);
  const ms3 = g3.spots.find(s => s.kind === 'main');
  if (ms3 && ms3.data.kind === 'climax') E.assign(g3, ms3.uid, ['chaogai', 'baisheng']);
  const r3 = E.settleXun(g3);
  assert(!g3.roster.includes('liutang') && r3.report.left.some(l => l.id === 'liutang'), '月末favor≤0刘唐出走');
  // 离心事件：有好感<20挂alien点位
  const g4 = E.newGame(23);
  g4.heroes.baisheng.favor = 10;
  E.startXun(g4);
  const alien = g4.spots.find(s => s.alien);
  assert(!!alien && g4.alienTarget === 'baisheng', '好感<20挂离心事件（点名最低者白胜）');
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
  const r = E.settleXun(g);
  assert(!r.error && Array.isArray(r.results), '统一结算产出结果队列（' + r.results.length + '条）');
  assert(r.results.some(x => x.type === 'roll' && x.spot.kind === 'station'), '常驻点位有掷骰结果');
  assert(r.results.filter(x => x.type === 'ignore' && !x.alien).length === 2, '两个随机点位无人处理→ignore后果');
  E.startXun(g);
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
    const order = strategy === 'green'
      ? g.spots.filter(s => !s.resolved && (s.kind === 'main' || s.kind === 'event' || s.kind === 'rumor' || s.data.id === 'drill'))
      : g.spots.filter(s => !s.resolved && (s.data.id === 'guanfu' || s.data.id === 'farm' || s.kind === 'main'));
    for (const sp of order) {
      const ev = E.spotEv(g, sp);
      const free = E.freeHeroes(g);
      const match = free.filter(id => ev.tags.includes(g.heroes[id].tag));
      const pick = (strategy === 'green' ? (match.length ? match : free) : free).slice(0, sp.data.max || 2);
      if (!pick.length) continue;
      let ids = [];
      for (const id of pick) {
        if (!E.validateAssign(g, sp, [...ids, id])) ids.push(id);
      }
      if (ids.length) E.assign(g, sp.uid, ids);
    }
    const r = E.settleXun(g);
    assert(!r.error, '第' + x + '旬统一结算（' + (r.results ? r.results.length : 0) + '条结果）');
    // 传闻一站式入伙（settleXun已处理rumor）
    g.windows.forEach(w => { if (w.state === 'joined') console.log('    聚义[' + D.HEROES[w.hero].name + ']：入伙'); });
    assert(Number.isFinite(g.grain), '银两未NaN：' + g.grain);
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
console.log('种子20261215：' + g1.ending.name + ' · 在寨' + g1.roster.length + '人 · 乡勇' + g1.labor.braves);
console.log('种子777：' + g2.ending.name + ' · 在寨' + g2.roster.length + '人 · 乡勇' + g2.labor.braves);
console.log('种子42：' + g3.ending.name + ' · 在寨' + g3.roster.length + '人 · 乡勇' + g3.labor.braves);
console.log(failures === 0 ? '\n全部通过 ✔' : '\n失败 ' + failures + ' 项 ✘');
process.exit(failures === 0 ? 0 : 1);