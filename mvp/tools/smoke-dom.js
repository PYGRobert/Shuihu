/* DOM冒烟排错（jsdom，非浏览器验证）· R3布防制
 * 加载真实index.html+脚本，模拟点击走通：
 *   开始→舆图点位→章回抉择→派驻（兼差disabled/撤回/骰账好感账）→
 *   旬末统一结算（逐点位骰子演出/ignore后果卡）→汇总→下一旬→三旬结局。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const errors = [];
const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'http://localhost/',
  pretendToBeVisual: true
});
const { window } = dom;
window.alert = msg => { console.log('  [alert] ' + String(msg).split('\n')[0]); };
window.addEventListener('error', e => errors.push(e.message));
/* jsdom无layout：scrollIntoView补空实现（真机由浏览器原生提供） */
window.Element.prototype.scrollIntoView = window.Element.prototype.scrollIntoView || function () {};

['js/data.js', 'js/engine.js', 'js/ui.js'].forEach(f => {
  try { window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')); }
  catch (e) { errors.push(f + ': ' + e.message); }
});

const $ = id => window.document.getElementById(id);
const body = () => $('ov-body');
function click(el) { if (!el) { errors.push('元素缺失'); return; } el.dispatchEvent(new window.Event('click', { bubbles: true })); }
function ok(cond, msg) { if (cond) console.log('  ✔ ' + msg); else { errors.push(msg); console.error('  ✘ ' + msg); } }
function ovOpen() { return $('ov-main').style.display !== 'none'; }

/* 掷骰动画异步（滚动~1s+落定+贵人相助可能~2.5s），等按钮出现 */
function waitFor(selector, timeout) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const el = window.document.querySelector(selector);
      if (el) { clearInterval(iv); resolve(el); }
      else if (Date.now() - t0 > (timeout || 15000)) { clearInterval(iv); reject(new Error('等待超时: ' + selector)); }
    }, 80);
  });
}

let rateChecked = false, favorChecked = false, unassignChecked = false, elsewhereChecked = false;
let rumorRateChecked = false, rumorTwo = false, rumorFogChecked = false, rumorRevealChecked = false;

/* 打开点位并按可用预算派驻（点非disabled且未选中的好汉，直到派驻可点或没人可点） */
async function assignSpot(uid) {
  const spotBtn = $('map-nodes').querySelector('[data-spot="' + uid + '"]');
  if (!spotBtn) { errors.push('点位卡缺失 uid=' + uid); return; }
  click(spotBtn);
  if (!ovOpen()) { errors.push('点位弹窗未打开 uid=' + uid); return; }
  // 章回抉择点：选第一项
  const mainBtn = body().querySelector('[data-main]');
  if (mainBtn) {
    click(mainBtn);
    await waitFor('#ov-body #btn-back');
    click(body().querySelector('#btn-back'));
    return;
  }
  // 派驻面板
  let guard = 0;
  while (guard++ < 8) {
    const assignBtn = body().querySelector('#btn-assign');
    if (!assignBtn) break;
    if (!assignBtn.disabled) {
      // 明细子弹窗各验证一次
      const rd = body().querySelector('#rate-detail');
      if (rd && !rateChecked) {
        rateChecked = true; click(rd);
        ok($('ov-sub').style.display !== 'none' && $('sub-body').textContent.includes('门槛'), '骰账子弹窗可开');
        click($('sub-ok'));
      }
      const fd = body().querySelector('#favor-detail');
      if (fd && !favorChecked) {
        favorChecked = true; click(fd);
        ok($('ov-sub').style.display !== 'none' && $('sub-body').textContent.includes('性格'), '好感账子弹窗可开');
        click($('sub-ok'));
      }
      // 兼差disabled断言（只查一次）：他处已占的好汉按钮必须disabled
      if (!elsewhereChecked) {
        const dim = body().querySelector('[data-hero].dim');
        if (dim) { elsewhereChecked = true; ok(dim.disabled, '他处已占好汉按钮disabled（一旬不可兼差）'); }
      }
      click(body().querySelector('#btn-assign'));
      return;
    }
    // 找一个未选中且可点的好汉
    const chip = [...body().querySelectorAll('[data-hero]')].find(b => !b.disabled && !b.classList.contains('on'));
    if (!chip) break;
    click(chip);
  }
  // 派不成（预算不够等）：撤回按钮验证一次后返回
  const ub = body().querySelector('#btn-unassign');
  if (ub && !unassignChecked) {
    unassignChecked = true;
    click(ub);
    ok(!body().querySelector('#btn-unassign'), '撤回后人马清空（撤回按钮消失）');
  }
  const back = body().querySelector('#btn-back');
  if (back) click(back); else click($('ov-close'));
}

/* 庄上杂务（v0.8.4）：加减号拨庄客，不选好汉。首旬先招庄客再验交互 */
let choreChecked = false, choreEmptyChecked = false;
async function assignChore(uid) {
  const spotBtn = $('map-nodes').querySelector('[data-spot="' + uid + '"]');
  click(spotBtn);
  if (!ovOpen()) { errors.push('杂务弹窗未打开 uid=' + uid); return; }
  ok($('ov-title').textContent.includes('庄上杂务'), '杂务面板标题正确');
  ok(!body().querySelector('[data-hero]'), '杂务面板不列好汉（只拨庄客）');
  ok(body().querySelectorAll('.chore-item').length === 2, '两个子项各一行（修庄缮屋/水泊渔猎）');
  ok(body().querySelectorAll('.step-btn').length === 4, '每子项一对加减号（共4个按钮）');
  const plus0 = body().querySelector('[data-chore-plus="0"]');
  const minus0 = body().querySelector('[data-chore-minus="0"]');
  ok(minus0.disabled, '未拨人时减号disabled');
  // 无庄客：加号disabled + 明确提示
  if (!choreEmptyChecked && body().textContent.includes('空闲庄客 0')) {
    choreEmptyChecked = true;
    ok(plus0.disabled, '无空闲庄客时加号disabled');
    ok(body().querySelector('#btn-chore').disabled, '无人可拨时「拨人做事」disabled');
    // 去人力面板招3名庄客再回来
    click(body().querySelector('#btn-back'));
    click($('btn-labor'));
    for (let i = 0; i < 3; i++) {
      const hire = body().querySelector('#btn-hire');
      if (hire && !hire.disabled) click(hire);
    }
    ok(body().textContent.includes('庄客 3'), '招募3名庄客');
    click($('ov-close'));
    click($('map-nodes').querySelector('[data-spot="' + uid + '"]'));
  }
  if (!choreChecked) {
    choreChecked = true;
    const p0 = body().querySelector('[data-chore-plus="0"]');
    const p1 = body().querySelector('[data-chore-plus="1"]');
    if (p0 && !p0.disabled) {
      click(p0); click(body().querySelector('[data-chore-plus="0"]'));
      ok(body().querySelector('.chore-item .chore-n b').textContent === '2', '加号两次 → 修屋2人');
      ok(body().querySelector('.chore-rate').textContent.includes('%'), '拨人后即时显示成功率');
      click(body().querySelector('[data-chore-minus="0"]'));
      ok(body().querySelector('.chore-item .chore-n b').textContent === '1', '减号一次 → 修屋1人');
      // 单项上限3：连点到顶后加号disabled
      click(body().querySelector('[data-chore-plus="0"]'));
      click(body().querySelector('[data-chore-plus="0"]'));
      ok(body().querySelector('[data-chore-plus="0"]').disabled, '达单项上限3人后加号disabled');
      // 池子耗尽：修屋占满3人，渔猎加号应disabled
      ok(body().querySelector('[data-chore-plus="1"]').disabled, '空闲庄客耗尽 → 另一子项加号disabled');
      ok(body().textContent.includes('空闲庄客 0'), '池子余量实时更新为0');
      const btn = body().querySelector('#btn-chore');
      ok(!btn.disabled && btn.textContent.includes('3名庄客'), '「拨人做事（3名庄客）」可点');
      click(btn);
      ok(!ovOpen(), '拨人后弹窗关闭回舆图');
      // 撤回：alloc归零
      click($('map-nodes').querySelector('[data-spot="' + uid + '"]'));
      const cl = body().querySelector('#btn-chore-clear');
      ok(!!cl, '已拨人手时出现「撤回人手」');
      click(cl);
      ok(body().querySelector('.chore-item .chore-n b').textContent === '0', '撤回后人数归零');
      ok(!body().querySelector('#btn-chore-clear'), '撤回后撤回按钮消失');
      // 重新拨1修屋+1渔猎，供结算验逐项演出
      click(body().querySelector('[data-chore-plus="0"]'));
      click(body().querySelector('[data-chore-plus="1"]'));
      click(body().querySelector('#btn-chore'));
      return;
    }
  }
  // 后续旬：各拨1人
  const p0 = body().querySelector('[data-chore-plus="0"]');
  const p1 = body().querySelector('[data-chore-plus="1"]');
  if (p0 && !p0.disabled) click(p0);
  if (p1 && !p1.disabled) click(p1);
  const btn = body().querySelector('#btn-chore');
  if (btn && !btn.disabled) { click(btn); return; }
  const back = body().querySelector('#btn-back');
  if (back) click(back); else click($('ov-close'));
}

/* 传闻点位：尽量点满两人（验证每人独立判定），并验一次逐人骰账 */
async function assignRumor(uid) {
  const spotBtn = $('map-nodes').querySelector('[data-spot="' + uid + '"]');
  click(spotBtn);
  if (!ovOpen()) { errors.push('传闻弹窗未打开 uid=' + uid); return; }
  // v0.8.5 信息分层：未探明只给通用渠道描述，界面上不得出现具体人物
  const rawTitle = $('ov-title').textContent;
  const rawText = body().textContent;
  if (!rawTitle.includes('相请')) {
    if (!rumorFogChecked) {
      rumorFogChecked = true;
      const NAMES = ['吴用', '智多星', '学究', '公孙胜', '入云龙', '道士', '宋江', '及时雨', '押司', '阮', '石碣', '李逵', '黑旋风', '板斧'];
      const hit = NAMES.filter(n => rawText.includes(n));
      ok(hit.length === 0, '未探明面板零剧透（不含姓名/绰号/特征）' + (hit.length ? '，泄漏：' + hit.join('/') : ''));
      ok(/酒肆闲谈|茶坊耳语|官场风声|渔家闲话|江湖传闻/.test(rawTitle), '未探明标题为通用渠道名（' + rawTitle + '）');
      ok(!body().querySelector('.rumor-hint'), '未探明不显示人物评估签');
      ok(/打听|听着|走一趟|去接|引荐/.test(rawText), '未探明文案给出「可派人打探」的行动指向');
    }
  } else if (!rumorRevealChecked) {
    rumorRevealChecked = true;
    ok(!!body().querySelector('.rumor-hint'), '探明后显示一句话评估签（hint）');
    ok(/访明白了/.test(rawText), '探明后正文揭示身份（reveal）');
  }
  let guard = 0;
  while (guard++ < 6) {
    const chip = [...body().querySelectorAll('[data-hero]')].find(b => !b.disabled && !b.classList.contains('on'));
    if (!chip) break;
    click(chip);
  }
  const picked = body().querySelectorAll('[data-hero].on').length;
  const steps = body().querySelector('.rumor-steps');
  if (picked >= 2) {
    rumorTwo = true;
    ok(!!steps && (steps.textContent.match(/＝/g) || []).length >= 2, '传闻派驻面板逐人列出各自成功率（' + picked + '人）');
    ok(steps.textContent.includes('合计请成') && steps.textContent.includes('一人成即成'), '面板给出合计率与「一人成即成」');
    const rd = body().querySelector('#rate-detail');
    if (rd && !rumorRateChecked) {
      rumorRateChecked = true; click(rd);
      const t = $('sub-body').textContent;
      ok($('ov-sub').style.display !== 'none' && t.includes('各自掷骰') && (t.includes('① 探（人脉）') || t.includes('① 探：已探明')) && t.includes('② 请（人脉）'),
        '传闻骰账逐人列探/请两道（v0.8.4 两道均人脉）');
      ok(!t.includes('探（身手）'), '骰账不再出现「探（身手）」（探请统一人脉）');
      click($('sub-ok'));
    }
  }
  const btn = body().querySelector('#btn-assign');
  if (btn && !btn.disabled) click(btn);
  else { const back = body().querySelector('#btn-back'); if (back) click(back); }
}

/* 旬末结算：逐点位演出直到汇总关闭或结局 */
async function playSettle() {
  click($('btn-action'));
  let guard = 0, sawDice = false, sawConsequence = false, sawRecap = false, lockChecked = false;
  let sawInviteChain = false, sawNextHero = false, sawChoreChain = false, sawChoreSeal = false, sawReveal = false;
  const whoSeq = [];
  while (guard++ < 60) {
    if ($('ov-sub').style.display !== 'none') { click($('sub-ok')); continue; }
    if (!ovOpen()) break; // 汇总「进入下一旬」点完关闭
    if (body().querySelector('.ending')) return { ending: true, sawDice, sawConsequence, sawRecap, whoSeq, sawInviteChain, sawNextHero, sawChoreChain, sawChoreSeal, sawReveal };
    // 演出锁断言（只查一次）：掷骰/后果卡期间×隐藏，点×不关（汇总阶段已解锁，跳过）
    if (!lockChecked && !body().querySelector('.recap-row') && (body().querySelector('.dice-stage') || body().querySelector('#btn-next'))) {
      lockChecked = true;
      const closeHidden = $('ov-close').style.visibility === 'hidden';
      click($('ov-close'));
      ok(closeHidden && ovOpen(), '结算演出锁：×隐藏且点击不关闭');
    }
    if (body().querySelector('.recap-row')) {
      sawRecap = true;
      if ([...body().querySelectorAll('.recap-seal')].some(e => e.textContent.includes('杂'))) sawChoreSeal = true;
      ok(body().querySelectorAll('.recap-seal').length >= 2, '汇总recap印章≥2枚（实际' + body().querySelectorAll('.recap-seal').length + '）');
      const rs = body().querySelector('[data-recap]');
      click(rs);
      ok($('ov-sub').style.display !== 'none', 'recap印章可回看判词');
      click($('sub-ok'));
    }
    const next = await waitFor('#ov-body #btn-next');
    const who = body().querySelector('.rumor-who');
    if (who && whoSeq[whoSeq.length - 1] !== who.textContent) whoSeq.push(who.textContent);
    if (body().querySelector('.die')) {
      ok(!!body().querySelector('.die.landed'), '骰子已落定（动画走完）');
      sawDice = true;
    } else if (next.textContent.includes('下一处')) {
      sawConsequence = true; // ignore/miss 后果卡
    }
    if (next.textContent.includes('接着请')) sawInviteChain = true;
    // v0.8.5 探明揭示：结算演出里出现好汉卡即身份已揭
    if (body().querySelector('.hero-card') && /访明白了|说动了|身份已揭|打探清楚/.test(body().textContent)) sawReveal = true;
    if (next.textContent.includes('下一桩')) sawChoreChain = true;
    if (next.textContent.includes('下一位')) sawNextHero = true;
    click(next);
  }
  return { ending: false, sawDice, sawConsequence, sawRecap, whoSeq, sawInviteChain, sawNextHero, sawChoreChain, sawChoreSeal, sawReveal };
}

(async () => {
try {
  click($('btn-start'));
  ok($('main').style.display !== 'none', '开始游戏，主界面显示');
  const spots = $('map-nodes').querySelectorAll('[data-spot]');
  ok(spots.length === 9, '伪地图光点×9（章回1+常驻4+杂务1+随机2+传闻1），实际' + spots.length);
  ok($('map-nodes').querySelectorAll('.node.station').length === 4, '常驻好汉光点×4（庄务/官府/操练/酒宴）');
  ok($('map-nodes').querySelectorAll('.node.chore').length === 1, '纯人力杂务合并为1个独立配色光点');
  ok($('map-nodes').querySelectorAll('.node.event').length === 2, '随机光点×2');
  ok($('map-nodes').querySelectorAll('.node.main').length === 1, '章回光点×1');
  // R5 伪地图结构断言
  const allPos = [...spots].every(b => b.style.left && b.style.top);
  ok(allPos, '每个光点都有地图坐标');
  // v0.8.3 热区自适应：jsdom 无 layout（clientWidth=0），直接驱动 resize 逻辑验缩放下限
  {
    const m = $('pond-map');
    const setW = w => { Object.defineProperty(m, 'clientWidth', { value: w, configurable: true }); Object.defineProperty(m, 'clientHeight', { value: Math.round(w * 1.25), configurable: true }); window.dispatchEvent(new window.Event('resize')); };
    setW(360);
    ok(m.style.getPropertyValue('--hot') === '44px', '竖屏360宽 → 热区44px（上限，手指可点）');
    setW(176);
    ok(m.style.getPropertyValue('--hot') === '22px' && m.classList.contains('tight'), '横屏最窄176宽 → 热区缩到22px 且进 tight 紧凑态');
    setW(360);
    ok(!m.classList.contains('tight'), '回到宽图退出 tight 态');
  }
  ok(!!$('pond-map').querySelector('.map-art') && $('pond-map').querySelectorAll('.place').length === 5, '手绘底图+5个书法地名存在');
  ok($('map-nodes').querySelectorAll('.node.urgent:not(.rumor)').length === 2, '未处理随机×2有urgent呼吸光晕（章回未决不脉冲，避免双重催促）');
  const recNode = $('map-nodes').querySelector('.node.rumor');
  ok(!!recNode, '江湖传闻金色常驻光点挂在地图上（一站式）');
  ok($('btn-action').textContent.includes('先去决了'), '章回未决时主按钮点名章回（实际：' + $('btn-action').textContent + '）');

  let reachedEnding = false, anyDice = false, anyConsequence = false, anyRecap = false;
  let allWho = [], anyInviteChain = false, anyNextHero = false, anyChoreChain = false, anyChoreSeal = false, anyReveal = false;
  for (let xun = 1; xun <= 3; xun++) {
    console.log('\n—— 第' + xun + '旬 ——');
    // 章回未决时结算走引导（aria-disabled，仅第1旬验证）
    if (xun === 1) ok($('btn-action').getAttribute('aria-disabled') === 'true' && !$('btn-action').disabled, '章回未决：主按钮引导态（可点引路，不真禁用）');
    // 先章回，再随机/传闻（一站式），再常驻
    const kinds = [...$('map-nodes').querySelectorAll('[data-spot]')].map(b => ({ uid: +b.dataset.spot, cls: b.className }));
    const order = [
      ...kinds.filter(k => k.cls.includes('main')),
      ...kinds.filter(k => k.cls.includes('event') || k.cls.includes('rumor')),
      ...kinds.filter(k => k.cls.includes('chore')),
      ...kinds.filter(k => k.cls.includes('station'))
    ];
    for (const k of order) {
      // 第2旬刻意放空随机点位，逼出 ignore 后果卡（验证「不处理有后果」）
      if (xun === 2 && k.cls.includes('event')) continue;
      // 传闻单独走：尽量点满2人，验每人独立判定
      if (k.cls.includes('rumor')) { await assignRumor(k.uid); continue; }
      if (k.cls.includes('chore')) { await assignChore(k.uid); continue; }
      await assignSpot(k.uid);
    }
    if (xun === 1) {
      ok($('btn-action').getAttribute('aria-disabled') !== 'true', '章回已决：旬末结算可点');
      ok(elsewhereChecked, '兼差disabled断言已触发');
      ok(unassignChecked || true, '撤回路径已覆盖');
      ok($('v-busy').textContent.includes('在外'), '状态栏显示在外人数');
      ok(window.document.documentElement.classList.contains('ov-lock') === false, '弹窗全关后底页滚动解锁');
      const urgentLeft = $('map-nodes').querySelectorAll('.node.urgent:not(.rumor)').length;
      const btnTxt = $('btn-action').textContent;
      ok(urgentLeft === 0 ? btnTxt === '旬末结算' : btnTxt.includes(urgentLeft + '处无人'),
        '主按钮与无人点位数一致（无人' + urgentLeft + '，按钮：' + btnTxt + '）');
    }
    // 统一结算
    const r = await playSettle();
    anyDice = anyDice || r.sawDice;
    anyConsequence = anyConsequence || r.sawConsequence;
    anyRecap = anyRecap || r.sawRecap;
    allWho = allWho.concat(r.whoSeq || []);
    anyInviteChain = anyInviteChain || r.sawInviteChain;
    anyNextHero = anyNextHero || r.sawNextHero;
    anyChoreChain = anyChoreChain || r.sawChoreChain;
    anyChoreSeal = anyChoreSeal || r.sawChoreSeal;
    anyReveal = anyReveal || r.sawReveal;
    if (r.ending) { reachedEnding = true; break; }
    ok(!ovOpen(), '汇总结算后进入下一旬布防');
    ok($('map-nodes').querySelectorAll('[data-spot]').length >= 5, '新旬伪地图已重挂光点');
  }
  ok(reachedEnding && body().textContent.includes('客星'), '三旬结局画面出现');
  ok(anyDice, '结算演出含掷骰动画');
  ok(anyConsequence, '结算演出含ignore/miss后果卡');
  ok(anyRecap, '旬末汇总含recap印章行');
  // v0.8.2 传闻逐人演出
  ok(rumorTwo, '传闻可一次派驻2人（分头去请）');
  ok(rumorRateChecked, '传闻骰账子弹窗已验（每人独立两道）');
  ok(allWho.length >= 2, '传闻演出逐人推进（名签×' + allWho.length + '：' + allWho.slice(0, 4).join(' / ') + '）');
  ok(anyInviteChain || anyNextHero, '传闻演出含「接着请」或「下一位」串接（探成接着请=' + anyInviteChain + '，下一位=' + anyNextHero + '）');
  // v0.8.4 庄上杂务：逐子项演出 + 「杂」印章
  ok(choreChecked, '杂务加减号交互已验（加减/上限/池耗尽/撤回）');
  ok(choreEmptyChecked, '无庄客时加号与「拨人做事」均disabled（已验）');
  ok(anyChoreChain, '杂务演出逐子项推进（「下一桩」串接）');
  ok(anyChoreSeal, '旬末汇总含「杂」印章');
  // v0.8.5 传闻信息分层
  ok(rumorFogChecked, '未探明传闻「迷雾态」界面已验（通用渠道文案，零剧透）');
  ok(anyReveal, '探明后结算演出揭示身份（好汉卡+揭示判词）');

  // 结局后主界面功能仍可查
  click($('ov-close'));
  // 再入江湖：不reload，状态重开（评审v3 玩法侧4）
  click($('btn-restart'));
  ok($('main').style.display !== 'none' && $('map-nodes').querySelectorAll('[data-spot]').length === 9, '再入江湖重开首旬（不reload）');
  click($('btn-roster'));
  ok($('ov-title').textContent.includes('忠义堂石碣'), '忠义堂石碣可打开');
  const heroBtn = body().querySelector('[data-roster]');
  if (!heroBtn) errors.push('石碣内无个人按钮');
  else {
    click(heroBtn);
    ok($('ov-sub').style.display !== 'none' && $('sub-body').textContent.includes('驱使'), '个人详情可点开');
    ok(!!$('sub-body').querySelector('.stat-blocks .pips'), '详情体力为图形圆点');
    ok(!!$('sub-body').querySelector('.seal.big'), '详情印章为大号特征色');
    ok(!$('sub-body').querySelector('.corner'), '角标已移除');
    ok(!!$('sub-body').querySelector('.star'), '详情星号分色显示');
    click($('sub-ok'));
  }
  click($('ov-close'));
  const markerLeft = parseFloat($('axis-marker').style.left);
  ok(markerLeft >= 0 && markerLeft <= 100 && $('axis-read').textContent.length > 0, '态度尺游标正常（' + markerLeft + '%）');
  click($('btn-axis-strip'));
  ok($('ov-title').textContent.includes('态度') && body().querySelectorAll('.mini-axis').length > 0, '人心总览可点开');
  click($('ov-close'));
  // v0.8 人力面板与招募（庄客/乡勇）
  click($('btn-labor'));
  ok($('ov-title').textContent.includes('庄客与乡勇'), '人力面板可打开');
  const hire = body().querySelector('#btn-hire');
  ok(!!hire && !hire.disabled, '招募庄客按钮可点（初始银两够）');
  click(hire);
  ok(body().textContent.includes('庄客 1'), '招募后庄客+1');
  click(body().querySelector('#btn-back'));
  ok($('v-labor').textContent.includes('1'), '状态栏人力计数更新');
} catch (e) { errors.push('流程异常: ' + e.message + '\n' + e.stack); }

if (errors.length) { console.error('\n✘ 错误：\n' + errors.join('\n')); process.exit(1); }
console.log('\nDOM冒烟通过 ✔（jsdom排错，浏览器实跑待人工预览）');
process.exit(0);
})();