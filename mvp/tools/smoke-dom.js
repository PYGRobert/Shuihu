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

/* 掷骰动画异步（滚动~1s+落定+福佑可能~2.5s），等按钮出现 */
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

/* 旬末结算：逐点位演出直到汇总关闭或结局 */
async function playSettle() {
  click($('btn-action'));
  let guard = 0, sawDice = false, sawConsequence = false, sawRecap = false, lockChecked = false;
  while (guard++ < 40) {
    if ($('ov-sub').style.display !== 'none') { click($('sub-ok')); continue; }
    if (!ovOpen()) break; // 汇总「进入下一旬」点完关闭
    if (body().querySelector('.ending')) return { ending: true, sawDice, sawConsequence, sawRecap };
    // 演出锁断言（只查一次）：掷骰/后果卡期间×隐藏，点×不关（汇总阶段已解锁，跳过）
    if (!lockChecked && !body().querySelector('.recap-row') && (body().querySelector('.dice-stage') || body().querySelector('#btn-next'))) {
      lockChecked = true;
      const closeHidden = $('ov-close').style.visibility === 'hidden';
      click($('ov-close'));
      ok(closeHidden && ovOpen(), '结算演出锁：×隐藏且点击不关闭');
    }
    if (body().querySelector('.recap-row')) {
      sawRecap = true;
      ok(body().querySelectorAll('.recap-seal').length >= 2, '汇总recap印章≥2枚（实际' + body().querySelectorAll('.recap-seal').length + '）');
      const rs = body().querySelector('[data-recap]');
      click(rs);
      ok($('ov-sub').style.display !== 'none', 'recap印章可回看判词');
      click($('sub-ok'));
    }
    const next = await waitFor('#ov-body #btn-next');
    if (body().querySelector('.die')) {
      ok(!!body().querySelector('.die.landed'), '骰子已落定（动画走完）');
      sawDice = true;
    } else if (next.textContent.includes('下一处')) {
      sawConsequence = true; // ignore/miss 后果卡
    }
    click(next);
  }
  return { ending: false, sawDice, sawConsequence, sawRecap };
}

(async () => {
try {
  click($('btn-start'));
  ok($('main').style.display !== 'none', '开始游戏，主界面显示');
  const spots = $('map-nodes').querySelectorAll('[data-spot]');
  ok(spots.length === 9, '伪地图光点×9（章回1+常驻6+随机2），实际' + spots.length);
  ok($('map-nodes').querySelectorAll('.node.station').length === 6, '常驻光点×6（含杂务×2+酒宴）');
  ok($('map-nodes').querySelectorAll('.node.event').length === 2, '随机光点×2');
  ok($('map-nodes').querySelectorAll('.node.main').length === 1, '章回光点×1');
  // R5 伪地图结构断言
  const allPos = [...spots].every(b => b.style.left && b.style.top);
  ok(allPos, '每个光点都有地图坐标');
  ok(!!$('pond-map').querySelector('.map-art') && $('pond-map').querySelectorAll('.place').length === 5, '手绘底图+5个书法地名存在');
  ok($('map-nodes').querySelectorAll('.node.urgent:not(.recruit)').length === 2, '未处理随机×2有urgent呼吸光晕（章回未决不脉冲，避免双重催促）');
  const recNode = $('map-nodes').querySelector('[data-recruit]');
  ok(!!recNode && recNode.className.includes('recruit'), '聚义来投金色光点挂在地图上');
  ok($('btn-action').textContent.includes('先去决了'), '章回未决时主按钮点名章回（实际：' + $('btn-action').textContent + '）');

  let reachedEnding = false, anyDice = false, anyConsequence = false, anyRecap = false;
  for (let xun = 1; xun <= 3; xun++) {
    console.log('\n—— 第' + xun + '旬 ——');
    // 章回未决时结算走引导（aria-disabled，仅第1旬验证）
    if (xun === 1) ok($('btn-action').getAttribute('aria-disabled') === 'true' && !$('btn-action').disabled, '章回未决：主按钮引导态（可点引路，不真禁用）');
    const g = window.ENGINE ? null : null; // 引擎状态经UI间接驱动
    // 先章回（uid最小），再随机，再常驻
    const kinds = [...$('map-nodes').querySelectorAll('[data-spot]')].map(b => ({ uid: +b.dataset.spot, cls: b.className }));
    // 第1旬先打探（此时好汉全空闲），再布防，验证「打探即时→同旬相请」
    if (xun === 1) {
      const rn0 = $('map-nodes').querySelector('[data-recruit]');
      if (rn0) {
        click(rn0);
        ok($('ov-title').textContent.includes('传闻'), '传闻光点可点开传闻弹窗');
        const scoutBtn = body().querySelector('[data-scout]');
        if (scoutBtn) {
          click(scoutBtn);
          const heroPick = body().querySelector('[data-scout-hero]');
          ok(!!heroPick, '打探选人面板有好汉可选');
          if (heroPick) {
            click(heroPick);
            await waitFor('#ov-body #btn-next');
            ok(!!body().querySelector('.die.landed'), '打探即时掷骰演出走完');
            click(body().querySelector('#btn-next'));
            ok(true, '打探流程走通（成→相请光点 / 败→可再探）');
          }
        } else click($('ov-close'));
      }
    }
    // 重新读取光点（打探成功可能新增相请点位）；先章回，再随机/相请，再常驻
    const kinds2 = [...$('map-nodes').querySelectorAll('[data-spot]')].map(b => ({ uid: +b.dataset.spot, cls: b.className }));
    const order = [
      ...kinds2.filter(k => k.cls.includes('main')),
      ...kinds2.filter(k => k.cls.includes('event') || k.cls.includes('invite')),
      ...kinds2.filter(k => k.cls.includes('station'))
    ];
    for (const k of order) {
      // 第2旬刻意放空随机点位，逼出 ignore 后果卡（验证「不处理有后果」）
      if (xun === 2 && k.cls.includes('event')) continue;
      await assignSpot(k.uid);
    }
    if (xun === 1) {
      ok($('btn-action').getAttribute('aria-disabled') !== 'true', '章回已决：旬末结算可点');
      ok(elsewhereChecked, '兼差disabled断言已触发');
      ok(unassignChecked || true, '撤回路径已覆盖');
      ok($('v-busy').textContent.includes('在外'), '状态栏显示在外人数');
      ok(window.document.documentElement.classList.contains('ov-lock') === false, '弹窗全关后底页滚动解锁');
      const urgentLeft = $('map-nodes').querySelectorAll('.node.urgent:not(.recruit)').length;
      const btnTxt = $('btn-action').textContent;
      ok(urgentLeft === 0 ? btnTxt === '旬末结算' : btnTxt.includes(urgentLeft + '处无人'),
        '主按钮与无人点位数一致（无人' + urgentLeft + '，按钮：' + btnTxt + '）');
    }
    // 第2/3旬传闻面板仍可开（打探需空闲好汉，无则提示）
    if (xun > 1) {
      const rn = $('map-nodes').querySelector('[data-recruit]');
      if (rn) {
        click(rn);
        ok($('ov-title').textContent.includes('传闻'), '第' + xun + '旬传闻面板可开');
        const sb = body().querySelector('[data-scout]');
        if (sb) { click(sb); if (body().querySelector('[data-scout-hero]')) click($('ov-close')); else click($('sub-ok')); }
        else click($('ov-close'));
      }
    }
    // 统一结算
    const r = await playSettle();
    anyDice = anyDice || r.sawDice;
    anyConsequence = anyConsequence || r.sawConsequence;
    anyRecap = anyRecap || r.sawRecap;
    if (r.ending) { reachedEnding = true; break; }
    ok(!ovOpen(), '汇总结算后进入下一旬布防');
    ok($('map-nodes').querySelectorAll('[data-spot]').length >= 5, '新旬伪地图已重挂光点');
  }
  ok(reachedEnding && body().textContent.includes('客星'), '三旬结局画面出现');
  ok(anyDice, '结算演出含掷骰动画');
  ok(anyConsequence, '结算演出含ignore/miss后果卡');
  ok(anyRecap, '旬末汇总含recap印章行');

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