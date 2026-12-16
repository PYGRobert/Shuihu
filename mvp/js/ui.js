/* 梁山客星 MVP · UI层 v3（布防制）
 * v0.8：人力/乡勇分离；传闻两段式（打探即时演出/相请旬末）；月度人心+离心+出走；
 * 共赏酒宴免掷卡；日常用度改名。横板舆图多点位，旬末统一结算逐点位掷骰演出。
 */
'use strict';
(function () {
  const E = window.ENGINE, D = window.DATA;
  let g = null, sel = [], curSpot = null;
  const $ = id => document.getElementById(id);
  const XUN = ['上旬', '中旬', '下旬'];
  const ATTR = () => D.ATTR_CN;
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  function axisLabel(v) {
    if (v <= -60) return '匪盗'; if (v <= -20) return '豪侠';
    if (v < 20) return '寻常'; if (v < 60) return '官家'; return '鹰犬';
  }
  function axisRead(v) {
    if (v < 0) return '偏绿林 <b class="red">' + (-v) + '</b>';
    if (v > 0) return '偏官府 <b class="green">' + v + '</b>';
    return '居中 <b>0</b>';
  }
  function axisPos(v) { return (Math.max(-100, Math.min(100, v)) + 100) / 2; }
  function miniAxis(heroAnchor, myAxis) {
    return '<div class="mini-axis"><div class="axis-half red"></div><div class="axis-half green"></div>' +
      '<span class="axis-mid"></span>' +
      '<span class="mini-mark" style="left:' + axisPos(heroAnchor) + '%"></span>' +
      '<span class="mini-mark me" style="left:' + axisPos(myAxis) + '%"></span></div>' +
      '<div class="mini-legend"><span>绿林（红）</span><span>○好汉 ●你</span><span>官府（绿）</span></div>';
  }
  function fxChips(fx) {
    const c = [];
    if (fx.grain) c.push('<span class="chip gold">银' + (fx.grain > 0 ? '+' : '−') + Math.abs(fx.grain) + '</span>');
    if (fx.prestige) c.push('<span class="chip ink">望' + (fx.prestige > 0 ? '+' : '−') + Math.abs(fx.prestige) + '</span>');
    if (fx.axis) c.push(fx.axis < 0
      ? '<span class="chip red">绿林+' + (-fx.axis) + '</span>'
      : '<span class="chip green">官府+' + fx.axis + '</span>');
    return c.length ? '<span class="chips">' + c.join('') + '</span>' : '';
  }
  function snap() { return { grain: g.grain, prestige: g.prestige, axis: g.axis }; }
  function deltaChips(before) {
    return fxChips({ grain: g.grain - before.grain, prestige: g.prestige - before.prestige, axis: g.axis - before.axis }) || '<span class="muted">无事发生</span>';
  }

  function start() {
    g = E.newGame(20261215);
    $('cover').style.display = 'none';
    $('main').style.display = 'block';
    E.startXun(g);
    render();
  }

  /* —— 主界面渲染 —— */
  function render() {
    $('v-xun').textContent = '六月' + XUN[g.xun - 1];
    $('axis-marker').style.left = axisPos(g.axis) + '%';
    $('axis-read').innerHTML = axisLabel(g.axis) + ' · ' + axisRead(g.axis);
    $('v-prestige').innerHTML = E.budgetLeft(g) + '<small>/' + g.prestige + '</small>';
    $('v-grain').textContent = g.grain;
    $('v-roster').textContent = g.roster.length;
    const lp = E.laborPool(g);
    $('v-labor').innerHTML = lp ? '<b>' + lp + '</b>' + (g.labor.braves ? '<small>含勇' + g.labor.braves + '</small>' : '') : '<b>0</b>';
    const busyN = E.busyHeroes(g).size;
    $('v-busy').innerHTML = busyN ? '<span class="chip ink">在外' + busyN + '</span>' : '';
    renderMap();
    const mainUndecided = g.spots.find(s => s.kind === 'main' && s.data.kind !== 'climax' && !s.resolved);
    const undecided = !!mainUndecided;
    const unattended = g.spots.filter(s => !s.resolved && !s.assigned.length &&
      (s.kind === 'event' || (s.kind === 'main' && s.data.kind === 'climax'))).length;
    $('btn-action').textContent = g.phase === 'ending' ? '看结局'
      : undecided ? '先去决了〈' + mainUndecided.data.title + '〉›'
      : unattended ? '旬末结算 · ' + unattended + '处无人' : '旬末结算';
    $('btn-action').classList.toggle('guide', undecided);
    $('btn-action').setAttribute('aria-disabled', undecided ? 'true' : 'false');
    $('btn-action').title = undecided ? '章回未决' : '';
    wireMap();
  }

  const KIND_LABEL = { station: '常驻', event: '随机', main: '章回', rumor: '传闻', chore: '杂务' };
  function renderMap() {
    $('map-nodes').innerHTML = g.spots.map(sp => {
      const isChoice = sp.kind === 'main' && sp.data.kind !== 'climax';
      const urgent = !sp.resolved && !sp.assigned.length &&
        (sp.kind === 'event' || sp.kind === 'rumor' || (sp.kind === 'main' && !isChoice));
      const pos = sp.data.pos || { x: 50, y: 50 };
      const cls = sp.kind === 'rumor' ? 'rumor' : sp.kind === 'chore' ? 'chore' : sp.kind;
      return '<button class="node ' + cls + (sp.resolved ? ' done' : '') + (urgent ? ' urgent' : '') +
        '" data-spot="' + sp.uid + '" style="left:' + pos.x + '%;top:' + pos.y + '%" aria-label="' + sp.data.title + '">' +
        '<span class="node-core"></span>' +
        (sp.assigned.length ? '<span class="node-badge">' + sp.assigned.length + '</span>' : '') +
        '<span class="node-name">' + sp.data.title + '</span>' +
        '</button>';
    }).join('');
    $('map-nodes').querySelectorAll('[data-spot]').forEach(b => b.onclick = () => openSpot(+b.dataset.spot));
    updateMapMode();
  }

  function updateMapMode() {
    const m = $('pond-map');
    m.classList.toggle('wide', m.clientWidth > m.clientHeight * 1.25);
    // v0.8.3：热区随图宽缩放，窄图（横屏最窄176px）也不会互叠误触
    // 上限44（手指最小可点），下限22（仍大于视觉核心18px）
    const hot = Math.max(22, Math.min(44, Math.round(m.clientWidth * 0.125)));
    m.style.setProperty('--hot', hot + 'px');
    m.classList.toggle('tight', hot < 36);
  }
  let mapWired = false;
  function wireMap() {
    if (mapWired) return; mapWired = true;
    window.addEventListener('resize', updateMapMode, { passive: true });
    $('btn-rotate').onclick = async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('portrait').catch(() => {});
        } else {
          if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
          await document.exitFullscreen();
        }
      } catch (e) {}
    };
  }
  /* —— 弹窗基础 —— */
  let ovLocked = false, summaryOpen = false;
  function lockPage() { document.documentElement.classList.add('ov-lock'); }
  function unlockPage() {
    if ($('ov-main').style.display === 'none' && $('ov-sub').style.display === 'none')
      document.documentElement.classList.remove('ov-lock');
  }
  function setOvLock(on) {
    ovLocked = on;
    $('ov-close').style.visibility = on ? 'hidden' : '';
  }
  function openOv(title, html) {
    $('ov-title').textContent = title;
    $('ov-body').innerHTML = html;
    $('ov-main').style.display = 'flex';
    lockPage();
  }
  function closeOv() {
    if (ovLocked) return;
    $('ov-main').style.display = 'none'; unlockPage();
    if (summaryOpen) { summaryOpen = false; render(); }
  }
  function openSub(title, html) {
    $('sub-title').textContent = title;
    $('sub-body').innerHTML = html + '<button class="opt primary" id="sub-ok">知道了</button>';
    $('ov-sub').style.display = 'flex';
    lockPage();
    $('sub-ok').onclick = closeSub;
  }
  function closeSub() { $('ov-sub').style.display = 'none'; unlockPage(); }

  /* —— 点位弹窗 —— */
  function openSpot(uid) {
    const sp = E.spotById(g, uid);
    if (!sp) return;
    curSpot = sp;
    if (sp.kind === 'main' && sp.data.kind !== 'climax') {
      if (sp.resolved) {
        openOv('章回 · ' + sp.data.title, '<p class="story">已决：「' + g.mainChoice.label + '」</p>' +
          '<button class="opt primary" id="btn-back">返回庄上</button>');
        $('btn-back').onclick = () => { closeOv(); render(); };
      } else showMainChoice(sp);
    } else if (sp.kind === 'chore') {
      choreAlloc = (sp.alloc || sp.data.sub.map(() => 0)).slice();
      renderChore();
      $('ov-main').style.display = 'flex';
    } else {
      sel = sp.assigned.slice();
      renderAssign();
      $('ov-main').style.display = 'flex';
    }
  }

  /* —— 庄上杂务面板（v0.8.4）：加减号拨庄客，不选好汉 —— */
  let choreAlloc = [];
  function renderChore() {
    const sp = curSpot;
    const busy = E.busyHeroes(g);
    const freeMen = E.laborIds(g).filter(id => !E.isBrave(g, id) && (!busy.has(id) || sp.assigned.includes(id))).length;
    const used = choreAlloc.reduce((s, n) => s + n, 0);
    const left = freeMen - used;
    const prof = E.choreProfile(g, sp, choreAlloc);
    const err = used ? E.validateChore(g, sp, choreAlloc) : null;
    $('ov-title').textContent = '常驻 · ' + sp.data.title;
    const rows = sp.data.sub.map((sub, i) => {
      const n = choreAlloc[i] || 0, p = prof[i];
      const canAdd = n < (sub.labor || 0) && left > 0;
      return '<div class="chore-item">' +
        '<div class="chore-head"><b>' + sub.title + '</b>' +
        '<span class="chore-rate">' + (n ? '成 <b>' + p.total + '%</b>' : '<span class="muted">未拨人</span>') + '</span></div>' +
        '<small class="chore-desc">' + sub.text + '</small>' +
        '<div class="chore-ctrl">' +
        '<button class="step-btn" data-chore-minus="' + i + '"' + (n <= 0 ? ' disabled' : '') + ' aria-label="减少' + sub.title + '人手">−</button>' +
        '<span class="chore-n"><b>' + n + '</b><small>/' + (sub.labor || 0) + '人</small></span>' +
        '<button class="step-btn" data-chore-plus="' + i + '"' + (canAdd ? '' : ' disabled') + ' aria-label="增加' + sub.title + '人手">＋</button>' +
        '<span class="chore-out">' + (n ? '成 银+' + sub.win.grain + ' · 败 银+' + sub.lose.grain : '掷 d6+' + n + ' ≥ ' + sub.dc) + '</span>' +
        '</div></div>';
    }).join('');
    $('ov-body').innerHTML =
      '<p class="story">' + sp.data.text + '<br><small>' + sp.data.note + '</small></p>' +
      '<div class="chore-pool">空闲庄客 <b>' + left + '</b> / ' + freeMen + ' 名' +
      (used ? '　已拨 ' + used + ' 名' : '') + '</div>' +
      rows +
      (err ? '<div class="err">' + err + '</div>' : '') +
      '<button class="opt primary" id="btn-chore"' + (!used || err ? ' disabled' : '') + '>拨人做事' + (used ? '（' + used + '名庄客）' : '') + '</button>' +
      (sp.assigned.length ? '<button class="opt ghost" id="btn-chore-clear">撤回人手</button>' : '') +
      '<button class="opt ghost" id="btn-back">返回舆图</button>';
    $('ov-body').querySelectorAll('[data-chore-plus]').forEach(b => b.onclick = () => {
      const i = +b.dataset.chorePlus; choreAlloc[i] = (choreAlloc[i] || 0) + 1; buzz(8); renderChore();
    });
    $('ov-body').querySelectorAll('[data-chore-minus]').forEach(b => b.onclick = () => {
      const i = +b.dataset.choreMinus; choreAlloc[i] = Math.max(0, (choreAlloc[i] || 0) - 1); buzz(8); renderChore();
    });
    $('btn-chore').onclick = () => {
      const r = E.assignChore(g, sp.uid, choreAlloc);
      if (r.error) { renderChore(); return; }
      buzz(15); closeOv(); render();
    };
    const cl = $('btn-chore-clear');
    if (cl) cl.onclick = () => { E.unassign(g, sp.uid); sp.alloc = sp.data.sub.map(() => 0); choreAlloc = sp.alloc.slice(); renderChore(); };
    $('btn-back').onclick = () => { closeOv(); render(); };
  }

  function showMainChoice(sp) {
    const m = sp.data;
    openOv('章回 · ' + m.title,
      '<p class="story">' + m.text + '</p>' +
      m.choice.map((c, i) =>
        '<button class="opt" data-main="' + i + '"><b>' + c.label + '</b>' + fxChips(c) + '</button>'
      ).join(''));
    $('ov-body').querySelectorAll('[data-main]').forEach(b => b.onclick = () => {
      const before = snap();
      const r = E.resolveMain(g, sp.uid, +b.dataset.main);
      if (r.error) return;
      openOv('章回 · ' + m.title, '<p class="story">「' + r.opt.label + '」</p>' + deltaChips(before) +
        '<button class="opt primary" id="btn-back">返回庄上</button>');
      $('btn-back').onclick = () => { closeOv(); render(); };
    });
  }

  /* —— 派驻面板（v0.8.1：好汉免扣银+庄客/乡勇行+骰账；传闻一站式探→请） —— */
  function renderAssign() {
    const sp = curSpot, ev = E.spotEv(g, sp);
    const busy = E.busyHeroes(g);
    const isRumor = sp.kind === 'rumor';
    const w = isRumor ? g.windows[sp.winIdx] : null;
    const rp = isRumor && sel.length ? E.rumorProfile(g, w, sel) : null;
    const prof = sel.length ? E.diceProfile(g, ev, sel) : null;
    const err = sel.length ? E.validateAssign(g, sp, sel) : null;
    const covered = new Set(sel.filter(id => !E.isLabor(id)).map(id => g.heroes[id].tag).filter(t => ev.tags.includes(t)));
    const needRow = (!isRumor && ev.tags.length) ? '<div class="need-row">' + ev.tags.map(t =>
      '<span class="need-tag ' + (TAG_CLS[t] || 'red') + (covered.has(t) ? ' ok' : '') + '">' + t + (covered.has(t) ? ' ✓' : ' ✗') + '</span>'
    ).join('') + '<small>' + (covered.size === ev.tags.length ? '门槛尽减' : '每路−4') + '</small></div>' : '';
    // 传闻一站式（v0.8.2）：每人独立探→请，列出各自成功率
    let rumorRow = '';
    if (isRumor && rp) {
      const lines = rp.perHero.map(h => {
        const s = h.scoutProf, iv = h.inviteProf;
        const scoutPart = rp.needScout ? '探d' + s.sides + '→' + s.total + '%' : '探·已明';
        const invitePart = '请d' + iv.sides + '→' + iv.total + '%' + (h.mismatch ? '<span class="chip red">不合+' + D.CFG.inviteMismatchPenalty + '</span>' : '');
        return '<b>' + h.name + '</b> ' + scoutPart + ' · ' + invitePart + ' ＝ <b>' + Math.round(h.pSuccess * 100) + '%</b>';
      });
      rumorRow = '<div class="rumor-steps">' + lines.join('<br>') +
        '<br>合计请成 <b>' + rp.total + '%</b>（一人成即成）' +
        '<br><small>每人独立判定；探成才请，探成请败身份已揭下旬可再派。过月才散。</small></div>';
    }
    $('ov-title').textContent = KIND_LABEL[sp.kind] + ' · ' + sp.data.title;
    const panel = $('ov-main').querySelector('.panel');
    const keepScroll = panel.scrollTop;
    const heroRow = sp.data.manpowerOnly ? '' : '<div class="hero-row">' + g.roster.map(id => {
      const h = g.heroes[id];
      const on = sel.includes(id);
      const elsewhere = busy.has(id) && !sp.assigned.includes(id);
      const isLead = prof && prof.leader === id;
      const attrKey = isRumor ? 'yun' : (ev.key || 'yong');
      return '<button class="hero-chip' + (on ? ' on' : '') + (elsewhere ? ' dim' : '') + '" data-hero="' + id + '"' + (elsewhere ? ' disabled' : '') + '>' +
        (elsewhere ? '<span class="out-badge">在外</span>' : '') +
        (h.attrs.yun >= D.CFG.rerollYun ? '<span class="fu-badge" title="贵人相助">贵</span>' : '') +
        seal(h) + '<b>' + h.name + (on ? ' ✓' : '') + '</b>' +
        '<span class="chip-row"><span class="chip ink">' + ATTR()[attrKey] + h.attrs[attrKey] + '</span>' +
        (isLead && !isRumor ? '<span class="chip gold">领队</span>' : '') + '</span>' +
        '</button>';
    }).join('') + '</div>';
    // 庄客行（非勇武点位）
    const menIds = E.laborIds(g).filter(id => !E.isBrave(g, id));
    const braveIds = E.laborIds(g).filter(id => E.isBrave(g, id));
    const menRow = (sp.data.labor || 0) > 0 && menIds.length ?
      '<div class="labor-row"><span class="labor-label">庄客</span>' + menIds.map(id => {
        const on = sel.includes(id);
        const elsewhere = busy.has(id) && !sp.assigned.includes(id);
        return '<button class="labor-chip' + (on ? ' on' : '') + (elsewhere ? ' dim' : '') + '" data-hero="' + id + '"' + (elsewhere ? ' disabled' : '') + '>客</button>';
      }).join('') + '<small>不占威望 · 助手+1/张</small></div>' : '';
    // 乡勇行（勇武点位）
    const braveRow = (sp.data.braves || 0) > 0 && braveIds.length ?
      '<div class="labor-row"><span class="labor-label">乡勇</span>' + braveIds.map(id => {
        const on = sel.includes(id);
        const elsewhere = busy.has(id) && !sp.assigned.includes(id);
        return '<button class="labor-chip soldier' + (on ? ' on' : '') + (elsewhere ? ' dim' : '') + '" data-hero="' + id + '"' + (elsewhere ? ' disabled' : '') + '>勇</button>';
      }).join('') + '<small>不占威望 · 打斗助手+2/张</small></div>' : '';
    const cost = E.spotCost(g, sp);
    $('ov-body').innerHTML =
      '<p class="story">' + (sp.data.text || '') + (ev.note ? '<br><small>' + ev.note + '</small>' : '') + '</p>' +
      (isRumor && sp.data.hint ? '<div class="rumor-hint">' + sp.data.hint + '</div>' : '') +
      needRow + rumorRow +
      '<div class="rate">' + (isRumor
        ? (sel.length ? '<span class="muted">一次派驻，探请两道骰（见上）</span> <span class="link" id="rate-detail">骰账 ›</span>'
          : '<span class="muted">点选好汉（最多' + (sp.data.max || 3) + '人）· 打探与相请都看人脉</span>')
        : prof
        ? (sp.data.noRoll ? '花银即成 <b>全员好感+' + D.CFG.feastFavor + '</b>'
          : '成功率 <b>' + prof.total + '%</b> <small>d' + prof.sides + '+' + prof.bonus + ' ≥ ' + prof.dc + (prof.reroll ? ' · 贵人相助' : '') + '</small> <span class="link" id="rate-detail">骰账 ›</span>')
        : '<span class="muted">点选好汉（最多' + (sp.data.max || 3) + '人）· 关键：' + ATTR()[ev.key || 'yong'] + '</span>') + '</div>' +
      heroRow + menRow + braveRow +
      (sel.length ? '<div class="sum">本单：威望占用 ' + sel.filter(id => !E.isLabor(id)).reduce((s, id) => s + E.effectiveCost(g, id), 0) +
        (cost ? ' · 点位开销银' + cost : ' · 免银') +
        ' · <span class="link" id="favor-detail">好感账 ›</span></div>' : '') +
      (err ? '<div class="err">' + err + '</div>' : '') +
      '<div class="err" id="pick-full" style="display:none">此点位最多' + (sp.data.max || 3) + '人，先撤一位再换</div>' +
      '<button class="opt primary" id="btn-assign"' + (!sel.length || err ? ' disabled' : '') + '>' + (sp.data.noRoll ? '开席' : isRumor ? (rp && rp.needScout ? '探请' : '相请') : '派驻') + (sel.length ? '（' + sel.length + '人）' : '') + '</button>' +
      (sp.assigned.length ? '<button class="opt ghost" id="btn-unassign">撤回人马（退开销）</button>' : '') +
      (isRumor ? '<div class="pass-row"><span class="link pass-link" id="rumor-pass">不理会这桩传闻 ›</span></div>' : '') +
      '<button class="opt ghost" id="btn-back">返回舆图</button>';
    panel.scrollTop = keepScroll;
    $('ov-body').querySelectorAll('[data-hero]').forEach(b => b.onclick = () => {
      if (b.disabled) return;
      const id = b.dataset.hero;
      const max = sp.data.max || 3;
      if (sel.includes(id)) sel = sel.filter(x => x !== id);
      else if (sel.length < max) sel = [...sel, id];
      else {
        b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge');
        buzz(10);
        $('pick-full').style.display = 'block';
        return;
      }
      renderAssign();
    });
    const rd = $('rate-detail'); if (rd) rd.onclick = () => {
      if (isRumor) {
        const rp2 = E.rumorProfile(g, w, sel);
        const one = (label, pr) => {
          const p = pr.parts;
          return label + '：' + E.unitName(g, pr.leader) + ' d' + pr.sides + '+' + pr.bonus + ' ≥ ' + pr.dc +
            '（词条−' + p.dcCut + '，单次' + p.p1 + '%' + (pr.reroll ? '，贵人相助→' + pr.total + '%' : '') + '）';
        };
        const blocks = rp2.perHero.map(h =>
          '<div class="rumor-steps"><b>' + h.name + '</b>　单人请成 <b>' + Math.round(h.pSuccess * 100) + '%</b>' +
          '<br>' + (rp2.needScout ? one('① 探（人脉）', h.scoutProf) : '① 探：已探明，免骰') +
          '<br>' + one('② 请（人脉）', h.inviteProf) +
          (h.mismatch ? '<br><span class="chain">脾气不合：请DC+' + D.CFG.inviteMismatchPenalty + '</span>' : '') +
          '</div>').join('');
        openSub('骰账 · 每人独立两道骰',
          blocks +
          '<div class="sum">合计请成 <b>' + rp2.total + '%</b>　<small>＝ 1 − ∏(1 − 各人探成×请成)，一人成即成</small>' +
          '<br><small>各自掷骰、互不加成；探成才请，探成请败身份已揭，下旬只请。天骰1必败、满值必成。</small></div>');
        return;
      }
      const prof2 = E.diceProfile(g, ev, sel), p = prof2.parts;
      const leadName = E.unitName(g, prof2.leader);
      openSub('骰账 · 成功率构成',
        '<div class="sum">门槛 DC ' + p.dc0 + (p.dcCut ? ' − 词条减免 ' + p.dcCut + ' = <b>' + prof2.dc + '</b>' : '') +
        '<br>领队：' + leadName + ' · 骰面 d' + prof2.sides + '（1~' + prof2.sides + '，均值' + ((prof2.sides + 1) / 2).toFixed(1) + '）' +
        (p.assist ? '<br>好汉助手 +' + p.assist : '') +
        (p.menAssist ? '<br>庄客 +' + p.menAssist : '') +
        (p.braveAssist ? '<br>乡勇 +' + p.braveAssist : '') +
        '<br>掷出区间 ' + p.lo + '~' + p.hi + '，≥' + prof2.dc + ' 即成（掷出' + Math.max(2, p.need) + '以上）' +
        '<br>单次 ' + p.p1 + '%' + (prof2.reroll ? '<br>贵人相助：' + g.heroes[prof2.yunHero].name + ' 人脉' + g.heroes[prof2.yunHero].attrs.yun + '，失败重骰 → <b>' + prof2.total + '%</b>' : '') +
        '<br><small>天骰：1必败，满值必成。</small></div>');
    };
    const fd = $('favor-detail'); if (fd) fd.onclick = () => {
      if (sp.data.noRoll) { openSub('好感账 · 酒宴', '<div class="sum">全员好感 +' + D.CFG.feastFavor + '（在寨' + g.roster.length + '人）</div>'); return; }
      const acc = E.favorAccount(g, isRumor ? { key: 'yun', favorKind: 'spy' } : ev, sel);
      openSub('好感账（派出×2）',
        '<div class="sum">' + (acc.length ? acc.map(a => a.name + ' ' + (a.delta >= 0 ? '+' : '') + a.delta).join('<br>') : '庄客乡勇无喜恶，不计好感') + '</div>' +
        '<p class="story"><small>' + (isRumor ? '打探与相请都按打探消息计喜恶。' : '') + '顺其性格加倍开心，逆其性格加倍恼火。</small></p>');
    };
    const rpPass = $('rumor-pass'); if (rpPass) rpPass.onclick = () => {
      E.passRecruit(g, sp.winIdx);
      closeOv(); render();
    };
    $('btn-assign').onclick = () => {
      const r = E.assign(g, sp.uid, sel);
      if (r.error) { renderAssign(); return; }
      buzz(15);
      closeOv(); render();
    };
    const ub = $('btn-unassign'); if (ub) ub.onclick = () => { E.unassign(g, sp.uid); sel = []; renderAssign(); };
    $('btn-back').onclick = () => { closeOv(); render(); };
  }

  /* —— 旬末统一结算：逐点位骰子演出 —— */
  function doSettle() {
    const r = E.settleXun(g);
    if (r.error) { openSub('还不能结算', '<p class="story">' + r.error + '</p>'); return; }
    setOvLock(true);
    playResults(r.results, 0, r);
  }

  function playResults(results, i, settleR) {
    if (i >= results.length) { showSettleSummary(settleR); return; }
    const res = results[i];
    const next = () => playResults(results, i + 1, settleR);
    if (res.type === 'roll') {
      openOv(KIND_LABEL[res.spot.kind] + ' · ' + res.spot.data.title, '');
      let after = '<div class="verdict ' + (res.win ? 'win' : 'lose') + '">' + (res.win ? '办成了' : '办砸了') + '</div>' +
        fxChips(res.delta) +
        (res.acc.length ? '<div class="sum">' + res.acc.map(a => a.name + ' 好感' + (a.delta >= 0 ? '+' : '') + a.delta).join(' · ') + '</div>' : '') +
        '<p class="story">' + res.text + '</p>';
      if (res.chain) after += '<p class="story chain">⚡ ' + res.chain.text + '</p>';
      diceSequence(res.roll, after, next, '下一处 ›');
    } else if (res.type === 'rumor') {
      openOv('传闻 · ' + res.spot.data.title, '');
      playRumor(res, next);
    } else if (res.type === 'chore') {
      openOv('杂务 · ' + res.spot.data.title, '');
      playChore(res, next);
    } else if (res.type === 'feast') {
      openOv('常驻 · ' + res.spot.data.title,
        '<div class="verdict win">开席</div>' +
        '<div class="sum">' + res.acc.map(a => a.name + ' 好感+' + a.delta).join(' · ') + '</div>' +
        '<p class="story">' + res.text + '</p>' +
        '<button class="opt primary" id="btn-next">下一处 ›</button>');
      $('btn-next').onclick = next;
    } else {
      openOv(KIND_LABEL[res.spot.kind] + ' · ' + res.spot.data.title,
        '<p class="story">' + res.text + '</p>' + (res.delta ? fxChips(res.delta) : '') +
        '<button class="opt primary" id="btn-next">下一处 ›</button>');
      $('btn-next').onclick = next;
    }
  }

  /* 杂务演出（v0.8.4）：逐子项掷骰，末位汇总进项 */
  function playChore(res, next) {
    const done = (res.subs || []).filter(s => !s.skipped);
    const summary = '<div class="verdict ' + (res.win ? 'win' : 'lose') + '">' + (res.win ? '有进项' : '收成薄') + '</div>' +
      fxChips(res.delta) +
      (done.length ? '<div class="sum">' + done.map(s => s.title + '（' + s.n + '人）' + (s.win ? '成' : '败') + ' 银+' + s.grain).join('<br>') + '</div>' : '') +
      '<p class="story">' + res.text + '</p>';
    if (!done.length) {
      $('ov-body').innerHTML = summary + '<button class="opt primary" id="btn-next">下一处 ›</button>';
      $('btn-next').onclick = next;
      return;
    }
    const playStep = (i) => {
      if (i >= done.length) {
        $('ov-title').textContent = '杂务 · ' + res.spot.data.title;
        $('ov-body').innerHTML = summary + '<button class="opt primary" id="btn-next">下一处 ›</button>';
        $('btn-next').onclick = next;
        return;
      }
      const s = done[i], last = i === done.length - 1;
      $('ov-title').textContent = '杂务 · ' + s.title + '（' + (i + 1) + '/' + done.length + '）';
      const mini = '<div class="rumor-who">' + s.title + ' · ' + s.n + '名庄客</div>' +
        '<div class="verdict ' + (s.win ? 'win' : 'lose') + '">' + (s.win ? '办妥了' : '将就着') + '</div>' +
        '<p class="story">' + s.text + '</p>';
      diceSequence(s.roll, mini + (last ? summary : ''), () => playStep(i + 1), last ? '下一处 ›' : '下一桩 ›');
    };
    playStep(0);
  }

  /* 传闻演出（v0.8.2 三国志式）：逐人独立掷探骰→（探成）请骰，末位给总判词 */
  function playRumor(res, next) {
    const rr = res.rumor;
    const accSum = res.acc.length ? '<div class="sum">' + res.acc.map(a => a.name + ' 好感' + (a.delta >= 0 ? '+' : '') + a.delta).join(' · ') + '</div>' : '';
    const verdict = '<div class="verdict ' + (res.win ? 'win' : 'lose') + '">' + (res.win ? '请到了' : '未成') + '</div>';
    const reveal = (res.scoutedNow || rr.needScout === false) && res.hero ? heroCard(res.hero, { bio: true }) : '';
    const after = verdict + accSum + '<p class="story">' + res.text + '</p>' + ((res.win || res.scoutedNow) ? reveal : '');
    // 逐人骰列：每人先探（未探明时），探成才有请
    const queue = [];
    rr.perHero.forEach(h => {
      if (h.scout) queue.push({ who: h.name, roll: h.scout, step: '探', ok: '探明了', no: '没探出', inviteNext: !!h.invite });
      if (h.invite) queue.push({ who: h.name, roll: h.invite, step: '请', ok: '说动了', no: '话不投机', inviteNext: false });
    });
    const playStep = (i) => {
      if (i >= queue.length) {
        $('ov-title').textContent = '传闻 · ' + res.spot.data.title;
        $('ov-body').innerHTML = after + '<button class="opt primary" id="btn-next">下一处 ›</button>';
        $('btn-next').onclick = next;
        return;
      }
      const st = queue[i], last = i === queue.length - 1;
      $('ov-title').textContent = '传闻 · ' + st.who + '（' + (i + 1) + '/' + queue.length + '）';
      const mini = '<div class="rumor-who">' + st.who + ' · ' + st.step + '</div>' +
        '<div class="verdict ' + (st.roll.win ? 'win' : 'lose') + '">' + (st.roll.win ? st.ok : st.no) + '</div>' +
        (st.step === '探' && !st.roll.win ? '<p class="story"><small>没探出虚实，这一趟请不动人。</small></p>' : '');
      const label = last ? '下一处 ›' : (st.inviteNext ? '接着请 ›' : '下一位 ›');
      diceSequence(st.roll, mini + (last ? after : ''), () => playStep(i + 1), label);
    };
    playStep(0);
  }

  function diceSequence(roll, afterHtml, onDone, nextLabel) {
    const p = roll.prof;
    const body = $('ov-body');
    body.innerHTML =
      '<div class="dice-stage">' +
      '<div class="dice-row"><span class="die rolling" id="die1">?</span>' +
      '<span class="dice-plus" id="dice-eq1">掷骰中……</span></div>' +
      '<div id="dice-extra"></div></div>' +
      '<div id="dice-after"></div>';
    const spin = (el, final, sides, cls, cb) => {
      let n = 0;
      const iv = setInterval(() => {
        el.textContent = 1 + Math.floor(Math.random() * sides);
        if (++n >= 10) {
          clearInterval(iv);
          el.textContent = final;
          el.classList.remove('rolling'); el.classList.add('landed');
          if (cls) el.classList.add(cls);
          setTimeout(cb, 350);
        }
      }, 60);
    };
    const finish = () => {
      let note = '';
      if (roll.d1 === p.sides || roll.d2 === p.sides) note = '<div class="dice-reroll">天骰满值，必成！</div>';
      else if ((roll.d1 === 1 && !roll.rerolled) || (roll.rerolled && roll.d2 === 1)) note = '<div class="dice-reroll">天骰一点，天不遂人愿。</div>';
      buzz(roll.win ? 20 : [40, 60, 40]);
      $('dice-after').innerHTML = note + afterHtml + '<button class="opt primary" id="btn-next">' + (nextLabel || '返回庄上') + '</button>';
      $('btn-next').onclick = onDone;
    };
    spin($('die1'), roll.d1, p.sides, roll.d1 === p.sides ? 'hit' : '', () => {
      $('dice-eq1').textContent = 'd' + p.sides + ' + ' + p.bonus + ' = ' + roll.t1 + ' vs 门槛 ' + p.dc;
      if (!roll.rerolled) { finish(); return; }
      $('dice-extra').innerHTML =
        '<div class="dice-reroll">首骰不成 · ' + g.heroes[p.yunHero].name + '贵人相助（人脉' + g.heroes[p.yunHero].attrs.yun + '），重骰！</div>' +
        '<div class="dice-row"><span class="die rolling" id="die2">?</span>' +
        '<span class="dice-plus" id="dice-eq2">掷骰中……</span></div>';
      setTimeout(() => {
        spin($('die2'), roll.d2, p.sides, roll.win ? 'hit' : '', () => {
          $('dice-eq2').textContent = 'd' + p.sides + ' + ' + p.bonus + ' = ' + roll.t2 + ' vs 门槛 ' + p.dc;
          finish();
        });
      }, 400);
    });
  }

  let lastResults = [];
  function recapRow(results) {
    return '<div class="recap-row">' + results.map((r, i) => {
      const decided = r.type === 'roll' || r.type === 'feast' || r.type === 'rumor' || r.type === 'chore';
      const cls = decided ? (r.win ? 'win' : 'lose') : 'empty';
      const ch = r.type === 'feast' ? '宴' : r.type === 'chore' ? '杂' : r.type === 'rumor' ? (r.win ? '请' : '探') : (r.type === 'roll' ? (r.win ? '成' : '败') : '空');
      return '<button class="recap-seal ' + cls + '" data-recap="' + i + '" aria-label="' + r.spot.data.title + '">' + ch + '</button>';
    }).join('') + '</div>';
  }
  function showRecapDetail(i) {
    const r = lastResults[i];
    if (!r) return;
    openSub(r.spot.data.title,
      '<p class="story">' + r.text + '</p>' + (r.delta ? fxChips(r.delta) : '') +
      (r.acc && r.acc.length ? '<div class="sum">' + r.acc.map(a => a.name + ' 好感' + (a.delta >= 0 ? '+' : '') + a.delta).join(' · ') + '</div>' : ''));
  }
  function showSettleSummary(r) {
    lastResults = r.results;
    let html = recapRow(r.results) +
      '<div class="sum">银两 ' + g.grain + ' · 威望 ' + g.prestige + ' · 态度 ' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) +
      (r.report.upkeep ? '<br>月度供养 −' + r.report.upkeep + '（日常用度+庄客吃饭）' : '') + '</div>';
    if (r.report.hungry) html += '<p class="story chain">⚠ 断粮！好汉们饿着肚子，全员好感−8。</p>';
    const fc = (r.report.favChanges || []).filter(c => c.delta !== 0);
    if (fc.length) html += '<div class="sum">月末人心变动：<br>' + fc.map(c => c.name + (c.delta > 0 ? ' +' : ' ') + c.delta).join('<br>') + '</div>';
    if (r.report.left && r.report.left.length) html += '<p class="story chain">⚠ ' + r.report.left.map(l => l.name).join('、') + ' 心灰意冷，拂袖下山去了。</p>';
    if (r.ending) { setOvLock(false); showEnding(r.ending); return; }
    html += '<p class="story"><small>好汉们回庄了。进入' + XUN[r.nextXun - 1] + '，重新布防。</small></p>';
    openOv('六月' + XUN[r.report.xun - 1] + ' · 统一结算', html + '<button class="opt primary" id="btn-next">进入下一旬 ›</button>');
    setOvLock(false); summaryOpen = true;
    E.startXun(g);
    $('btn-next').onclick = () => { summaryOpen = false; closeOv(); render(); };
    $('ov-body').querySelectorAll('[data-recap]').forEach(b => b.onclick = () => showRecapDetail(+b.dataset.recap));
  }

  /* —— 好汉录/好汉卡 —— */
  const TAGS_CN = { fight:'好勇斗狠', raid:'打家劫舍', bribe:'打点官府', spy:'打探消息', scheme:'设局用计' };
  const TAG_CLS = { '全':'gold', '勇':'red', '智':'blue', '特':'green' };
  function seal(h, big) {
    return '<span class="seal ' + (TAG_CLS[h.tag] || 'red') + (big ? ' big' : '') + '">' + h.name[0] + '</span>';
  }
  function seatNo(h) { return h.seat ? '<span class="seat-no">' + h.seat + '</span>' : ''; }
  function starLabel(h) {
    if (!h.seat) return '<small class="hc-sub star zhu">寨主</small>';
    return '<small class="hc-sub star ' + (h.star[0] === '天' ? 'tian' : 'di') + '">' + h.star + '</small>';
  }
  function statBlocks(h) {
    const c = E.effectiveCost(g, h.id);
    let upkeep = D.CFG.upkeepTiers[h.tier] || 12;
    if (h.id === 'likui') upkeep = Math.round(upkeep * D.CFG.likuiUpkeepMult);
    const pips = Array.from({length: h.maxStamina}, (_, i) =>
      '<i class="pip' + (i < h.stamina ? ' on' : '') + '"></i>').join('');
    return '<div class="stat-blocks">' +
      '<div class="sb"><small>体力</small><span class="pips">' + pips + '</span></div>' +
      '<div class="sb"><small>驱使</small><b>' + c + '</b>' + (c < h.cost ? '<s>' + h.cost + '</s>' : '') + '</div>' +
      '<div class="sb"><small>日常用度</small><b>' + upkeep + '</b></div>' +
      '</div>';
  }
  function moodOf(h) {
    const d = Math.abs(g.axis - h.anchor);
    return d <= 20 ? '归心' : d <= 50 ? '观望' : '离心';
  }
  function attrGrid(h) {
    return '<div class="attr-grid">' + ['yong','zhi','yun','shen'].map(k =>
      '<div class="attr-cell"><small>' + ATTR()[k] + '</small><b>' + h.attrs[k] + '</b></div>').join('') + '</div>';
  }
  function heroCard(id, opts) {
    const h = g.heroes[id] || D.HEROES[id];
    const c = g.heroes[id] ? E.effectiveCost(g, id) : h.cost;
    const o = opts || {};
    return '<div class="hero-card">' + seatNo(h) +
      '<div class="hc-head">' + seal(h, true) +
      '<div><b class="hc-name">' + h.name + '</b><small class="hc-nick">' + h.nickname + '</small>' +
      starLabel(h) + '</div></div>' +
      (o.bio ? '<p class="story">' + h.bio + '</p>' : '') +
      attrGrid(h) +
      (g.heroes[id] ? statBlocks(h) : '') +
      '<div class="chips">' +
      '<span class="chip ' + (h.anchor < 0 ? 'red' : h.anchor > 0 ? 'green' : 'tag') + '">' + axisLabel(h.anchor) + ' ' + Math.abs(h.anchor) + '</span>' +
      (h.attrs.yun >= D.CFG.rerollYun ? '<span class="chip green">贵人相助·重骰</span>' : '') +
      (h.flaw ? '<span class="chip red">缺陷·' + h.flaw + '</span>' : '') +
      (o.reveal ? '<span class="chip ink">望+2</span>' : '') +
      '</div>' +
      miniAxis(h.anchor, g.axis) +
      '</div>';
  }
  function showRoster() {
    const busy = E.busyHeroes(g);
    openOv('忠义堂石碣 · ' + g.roster.length + '位',
      '<div class="sum">你的位置：' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + ' · 在外' + busy.size + '人（一旬不可兼差）</div>' +
      '<div class="hero-row">' + g.roster.map(id => {
        const h = g.heroes[id];
        return '<button class="hero-chip" data-roster="' + id + '">' +
          seatNo(h) + seal(h) + '<b>' + h.name + '</b>' +
          '<small class="hc-sub">' + h.nickname + (busy.has(id) ? ' · 在外' : '') + '</small>' +
          starLabel(h) + '</button>';
      }).join('') + '</div>');
    $('ov-body').querySelectorAll('[data-roster]').forEach(b => b.onclick = () => {
      const id = b.dataset.roster, h = g.heroes[id];
      openSub(h.name + ' · ' + h.nickname,
        heroCard(id, { bio: true }) +
        '<div class="chips like-row">' +
        h.likes.map(t => '<span class="chip green">喜·' + (TAGS_CN[t] || t) + '</span>').join('') +
        h.hates.map(t => '<span class="chip red">恶·' + (TAGS_CN[t] || t) + '</span>').join('') +
        '</div>');
    });
  }

  /* —— 人力面板（v0.8：庄客/乡勇） —— */
  function showLabor() {
    const pool = E.laborPool(g);
    const busy = E.busyHeroes(g);
    const outN = E.laborIds(g).filter(id => busy.has(id)).length;
    openOv('庄客与乡勇 · ' + pool + '人',
      '<p class="story">庄客是全维度1的帮手：不占威望，派去任务助手+1/张（至多3张），也可独自打理杂务（掷d6）。攒够' + D.CFG.trainMen + '名庄客，操练有成便练出乡勇（全维度3），乡勇可跟随打斗，助手+2/张。</p>' +
      '<div class="sum">庄客 ' + g.labor.men + ' · 乡勇 ' + g.labor.braves + ' · 在外 ' + outN + ' · 月供每人银' + D.CFG.laborUpkeep + '</div>' +
      (pool ? '<div class="labor-row">' + E.laborIds(g).map(id =>
        '<span class="labor-chip static' + (E.isBrave(g, id) ? ' soldier' : '') + (busy.has(id) ? ' dim' : '') + '">' +
        (E.isBrave(g, id) ? '勇' : '客') + '</span>').join('') + '</div>' : '<p class="story muted">庄上还没有庄客。流民来投、慕名而来可收编，或花银招募。</p>') +
      '<button class="opt primary" id="btn-hire"' + (pool >= D.CFG.laborCap || g.grain < D.CFG.laborRecruitCost ? ' disabled' : '') + '>招募庄客（银−' + D.CFG.laborRecruitCost + '）</button>' +
      '<button class="opt ghost" id="btn-back">返回舆图</button>');
    $('btn-hire').onclick = () => {
      const r = E.recruitLabor(g);
      if (r.error) { openSub('招募不成', '<p class="story">' + r.error + '</p>'); return; }
      buzz(15); showLabor(); render();
    };
    $('btn-back').onclick = () => { closeOv(); render(); };
  }

  function showEnding(e) {
    openOv('石碣背面 · 第109位',
      '<div class="ending"><div class="star-name">' + e.name + '</div>' +
      '<p class="story">' + e.text + '</p>' +
      '<div class="sum">终局态度 ' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + ' · 在寨' + g.roster.length + '人 · 银两' + g.grain + '</div>' +
      '<button class="opt primary" id="btn-restart">再入江湖</button></div>');
    g.phase = 'ending'; render();
    $('btn-restart').onclick = () => { closeOv(); sel = []; curSpot = null; lastResults = []; start(); };
  }

  /* —— 接线 —— */
  $('btn-start').onclick = start;
  $('btn-action').onclick = () => {
    if (g.phase === 'ending') { showEnding(g.ending); return; }
    const mainUndecided = g.spots.find(s => s.kind === 'main' && s.data.kind !== 'climax' && !s.resolved);
    if (mainUndecided) {
      const node = $('map-nodes').querySelector('[data-spot="' + mainUndecided.uid + '"]');
      if (node) {
        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        node.classList.remove('guide-pulse'); void node.offsetWidth; node.classList.add('guide-pulse');
        setTimeout(() => node.classList.remove('guide-pulse'), 1600);
      }
      buzz(10);
      return;
    }
    doSettle();
  };
  $('btn-roster').onclick = () => showRoster();
  $('btn-labor').onclick = () => showLabor();
  $('btn-axis-strip').onclick = () => {
    openOv('态度 · 绿林与官府',
      '<div class="sum">你的位置：' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + '<br>红侧绿林，绿侧官府，中点为界。好汉各有定见（○），你（●）靠近谁，谁便归心。月末按态度距离更新好感，离心者会出走。</div>' +
      g.roster.map(id => {
        const h = g.heroes[id];
        return '<div class="sum"><b>' + h.name + '</b> · ' + axisLabel(h.anchor) + ' · ' + moodOf(h) + ' · 好感' + h.favor +
          miniAxis(h.anchor, g.axis) + '</div>';
      }).join(''));
  };
  $('ov-close').onclick = closeOv;
  $('sub-close').onclick = closeSub;
})();