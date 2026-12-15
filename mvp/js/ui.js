/* 梁山客星 MVP · UI层 v3（布防制）
 * 横板舆图多点位：常驻/随机/章回。派人外出驻旬（一旬不可兼差），
 * 威望=同时在外容量，旬末统一结算逐点位掷骰演出。
 */
'use strict';
(function () {
  const E = window.ENGINE, D = window.DATA;
  let g = null, sel = [], curSpot = null;
  const $ = id => document.getElementById(id);
  const XUN = ['上旬', '中旬', '下旬'];
  const ATTR = () => D.ATTR_CN;
  /* 轻震动反馈（安卓真机；iOS/不支持则静默跳过） */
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
    if (fx.grain) c.push('<span class="chip gold">粮' + (fx.grain > 0 ? '+' : '−') + Math.abs(fx.grain) + '</span>');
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
    const busyN = E.busyHeroes(g).size;
    $('v-busy').innerHTML = busyN ? '<span class="chip ink">在外' + busyN + '</span>' : '';
    const open = g.windows.filter(w => w.state === 'open').length;
    $('v-recruit').innerHTML = open ? '<span class="red">' + open + '人来投</span>' : '暂无';
    renderMap();
    const undecided = g.spots.some(s => s.kind === 'main' && s.data.kind !== 'climax' && !s.resolved);
    const unattended = g.spots.filter(s => !s.resolved && !s.assigned.length &&
      (s.kind === 'event' || (s.kind === 'main' && s.data.kind === 'climax'))).length;
    $('btn-action').textContent = g.phase === 'ending' ? '看结局'
      : undecided ? '旬末结算（章回未决）'
      : unattended ? '旬末结算 · ' + unattended + '处无人' : '旬末结算';
    $('btn-action').disabled = undecided;
    $('btn-action').title = undecided ? '章回未决' : '';
  }

  const KIND_LABEL = { station: '常驻', event: '随机', main: '章回' };
  function renderMap() {
    $('map-strip').innerHTML = g.spots.map(sp => {
      const isChoice = sp.kind === 'main' && sp.data.kind !== 'climax';
      const names = sp.assigned.map(id => g.heroes[id].name).join('、');
      const urgent = !sp.resolved && !sp.assigned.length &&
        (sp.kind === 'event' || (sp.kind === 'main' && !isChoice));
      let status;
      if (sp.resolved && isChoice) status = '<span class="chip green">已决</span>';
      else if (sp.assigned.length) status = '<span class="chip ink">' + names + '</span>';
      else if (sp.kind === 'station') status = '<span class="chip tag">未派驻</span>';
      else if (sp.kind === 'main') status = '<span class="chip red">待举事</span>';
      else status = '<span class="chip tag">未处理</span>';
      return '<button class="spot ' + sp.kind + (sp.resolved ? ' done' : '') + (urgent ? ' urgent' : '') + '" data-spot="' + sp.uid + '">' +
        '<span class="spot-kind">' + KIND_LABEL[sp.kind] + '</span>' +
        '<b class="spot-title">' + sp.data.title + '</b>' +
        '<span class="spot-status">' + status + '</span>' +
        (isChoice ? '' : '<small class="spot-meta">' + ATTR()[E.spotEv(g, sp).key || 'yong'] + ' · 门槛' + E.spotEv(g, sp).dc + '</small>') +
        '</button>';
    }).join('');
    $('map-strip').querySelectorAll('[data-spot]').forEach(b => b.onclick = () => openSpot(+b.dataset.spot));
    renderDots();
  }

  /* 横滑指示点：当前视野中心对应的点位亮红，点按直达 */
  let dotsWired = false;
  function renderDots() {
    const wrap = $('map-dots');
    wrap.innerHTML = g.spots.map((sp, i) =>
      '<button class="map-dot" data-dot="' + i + '" aria-label="' + sp.data.title + '"></button>').join('');
    wrap.querySelectorAll('[data-dot]').forEach(d => d.onclick = () => scrollToSpot(+d.dataset.dot));
    updateDots();
    if (!dotsWired) {
      dotsWired = true;
      $('map-scroll').addEventListener('scroll', () => {
        updateDots();
        const sc = $('map-scroll');
        sc.classList.toggle('at-end', sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 4);
      }, { passive: true });
    }
  }
  function scrollToSpot(i) {
    const cards = $('map-strip').querySelectorAll('[data-spot]');
    if (!cards[i]) return;
    const sc = $('map-scroll'), left = Math.max(0, cards[i].offsetLeft - 4);
    if (typeof sc.scrollTo === 'function') sc.scrollTo({ left, behavior: 'smooth' });
    else sc.scrollLeft = left; // 旧环境降级：直接跳转
  }
  function updateDots() {
    const sc = $('map-scroll');
    const cards = [...$('map-strip').querySelectorAll('[data-spot]')];
    if (!cards.length) return;
    const center = sc.scrollLeft + sc.clientWidth / 2;
    let best = 0, bestD = Infinity;
    cards.forEach((c, i) => {
      const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - center);
      if (d < bestD) { bestD = d; best = i; }
    });
    $('map-dots').querySelectorAll('[data-dot]').forEach((d, i) => d.classList.toggle('on', i === best));
  }

  /* —— 弹窗基础 —— */
  function lockPage() { document.documentElement.classList.add('ov-lock'); }
  function unlockPage() {
    if ($('ov-main').style.display === 'none' && $('ov-sub').style.display === 'none')
      document.documentElement.classList.remove('ov-lock');
  }
  function openOv(title, html) {
    $('ov-title').textContent = title;
    $('ov-body').innerHTML = html;
    $('ov-main').style.display = 'flex';
    lockPage();
  }
  function closeOv() { $('ov-main').style.display = 'none'; unlockPage(); }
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
    } else {
      sel = sp.assigned.slice();
      renderAssign();
      $('ov-main').style.display = 'flex';
    }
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

  /* —— 派驻面板 —— */
  function renderAssign() {
    const sp = curSpot, ev = E.spotEv(g, sp);
    const busy = E.busyHeroes(g);
    const prof = sel.length ? E.diceProfile(g, ev, sel) : null;
    const err = sel.length ? E.validateAssign(g, sp, sel) : null;
    let grain = sp.assigned.length ? 0 : (sp.data.cost || 0); // 改派时旧粮已扣，差额简化：整单重算
    let cost = 0, newGrain = sp.data.cost || 0;
    sel.forEach(id => { cost += E.effectiveCost(g, id); newGrain += g.heroes[id].grain; });
    const covered = new Set(sel.map(id => g.heroes[id].tag).filter(t => ev.tags.includes(t)));
    const needRow = '<div class="need-row">' + ev.tags.map(t =>
      '<span class="need-tag' + (covered.has(t) ? ' ok' : '') + '">' + t + (covered.has(t) ? ' ✓' : ' ✗') + '</span>'
    ).join('') + '<small>' + (covered.size === ev.tags.length ? '门槛尽减' : '每路−4') + '</small></div>';
    $('ov-title').textContent = KIND_LABEL[sp.kind] + ' · ' + sp.data.title;
    $('ov-body').innerHTML =
      '<p class="story">' + (sp.data.text || '') + (ev.note ? '<br><small>' + ev.note + '</small>' : '') + '</p>' +
      needRow +
      '<div class="rate">' + (prof
        ? '成功率 <b>' + prof.total + '%</b> <small>d20+' + prof.bonus + ' ≥ ' + prof.dc + (prof.reroll ? ' · 福佑' : '') + '</small> <span class="link" id="rate-detail">骰账 ›</span>'
        : '<span class="muted">点选好汉（最多' + (sp.data.max || 3) + '人）· 关键：' + ATTR()[ev.key || 'yong'] + '</span>') + '</div>' +
      '<div class="hero-row">' + g.roster.map(id => {
        const h = g.heroes[id], c = E.effectiveCost(g, id);
        const on = sel.includes(id);
        const elsewhere = busy.has(id) && !sp.assigned.includes(id);
        const isLead = prof && prof.leader === id;
        return '<button class="hero-chip' + (on ? ' on' : '') + (elsewhere ? ' dim' : '') + '" data-hero="' + id + '"' + (elsewhere ? ' disabled' : '') + '>' +
          '<span class="corner">' + h.tag + '</span>' +
          '<span class="seal">' + h.name[0] + '</span><b>' + h.name + (on ? ' ✓' : '') + (isLead ? ' 领队' : '') + '</b>' +
          '<small>' + ATTR()[ev.key || 'yong'] + h.attrs[ev.key || 'yong'] + ' · 运' + h.attrs.yun + ' · 耗' + c + '</small>' +
          (elsewhere ? '<small>已派驻他处</small>' : '') + '</button>';
      }).join('') + '</div>' +
      (sel.length ? '<div class="sum">本单：威望占用 ' + cost + ' · 钱粮 ' + newGrain +
        ' · <span class="link" id="favor-detail">好感账 ›</span></div>' : '') +
      (err ? '<div class="err">' + err + '</div>' : '') +
      '<button class="opt primary" id="btn-assign"' + (!sel.length || err ? ' disabled' : '') + '>派驻' + (sel.length ? '（' + sel.length + '人）' : '') + '</button>' +
      (sp.assigned.length ? '<button class="opt ghost" id="btn-unassign">撤回人马（退钱粮）</button>' : '') +
      '<button class="opt ghost" id="btn-back">返回舆图</button>';
    $('ov-body').querySelectorAll('[data-hero]').forEach(b => b.onclick = () => {
      if (b.disabled) return;
      const id = b.dataset.hero;
      const max = sp.data.max || 3;
      sel = sel.includes(id) ? sel.filter(x => x !== id) : sel.length < max ? [...sel, id] : sel;
      renderAssign();
    });
    const rd = $('rate-detail'); if (rd) rd.onclick = () => {
      const prof2 = E.diceProfile(g, ev, sel), p = prof2.parts;
      openSub('骰账 · 成功率构成',
        '<div class="sum">门槛 DC ' + p.dc0 + (p.dcCut ? ' − 词条减免 ' + p.dcCut + ' = <b>' + prof2.dc + '</b>' : '') +
        '<br>领队：' + g.heroes[prof2.leader].name + ' · ' + ATTR()[prof2.key] + ' +' + p.leadVal +
        (p.assist ? '<br>助手加成 +' + p.assist : '') +
        '<br>d20 + ' + prof2.bonus + ' ≥ ' + prof2.dc + '（掷出' + p.need + '以上即成）' +
        '<br>单次 ' + p.p1 + '%' + (prof2.reroll ? '<br>福佑：' + g.heroes[prof2.yunHero].name + ' 运势' + g.heroes[prof2.yunHero].attrs.yun + '，失败重骰 → <b>' + prof2.total + '%</b>' : '') +
        '<br><small>天骰：1必败，20必成。</small></div>');
    };
    const fd = $('favor-detail'); if (fd) fd.onclick = () => {
      const acc = E.favorAccount(g, ev, sel);
      openSub('好感账（派出×2）',
        '<div class="sum">' + acc.map(a => a.name + ' ' + (a.delta >= 0 ? '+' : '') + a.delta).join('<br>') + '</div>' +
        '<p class="story"><small>顺其性格加倍开心，逆其性格加倍恼火。</small></p>');
    };
    $('btn-assign').onclick = () => {
      const r = E.assign(g, sp.uid, sel);
      if (r.error) { renderAssign(); return; }
      buzz(15);
      closeOv(); render();
      // 派驻节奏：成功后舆图自动滚到下一个待办点位，减少来回横滑
      const nextIdx = g.spots.findIndex(s => !s.resolved && !s.assigned.length &&
        !(s.kind === 'main' && s.data.kind !== 'climax'));
      if (nextIdx >= 0) scrollToSpot(nextIdx);
    };
    const ub = $('btn-unassign'); if (ub) ub.onclick = () => { E.unassign(g, sp.uid); sel = []; renderAssign(); };
    $('btn-back').onclick = () => { closeOv(); render(); };
  }

  /* —— 旬末统一结算：逐点位骰子演出 —— */
  function doSettle() {
    const r = E.settleXun(g);
    if (r.error) { openSub('还不能结算', '<p class="story">' + r.error + '</p>'); return; }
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
        '<div class="sum">' + res.acc.map(a => a.name + ' 好感' + (a.delta >= 0 ? '+' : '') + a.delta).join(' · ') + '</div>' +
        '<p class="story">' + res.text + '</p>';
      if (res.chain) after += '<p class="story chain">⚡ ' + res.chain.text + '</p>';
      diceSequence(res.roll, after, next, '下一处 ›');
    } else {
      // ignore / miss：无骰，直出后果卡
      openOv(KIND_LABEL[res.spot.kind] + ' · ' + res.spot.data.title,
        '<p class="story">' + res.text + '</p>' + (res.delta ? fxChips(res.delta) : '') +
        '<button class="opt primary" id="btn-next">下一处 ›</button>');
      $('btn-next').onclick = next;
    }
  }

  /* 骰子演出：滚动→落定→福佑重骰→判词。判定引擎已算定，动画纯演出 */
  function diceSequence(roll, afterHtml, onDone, nextLabel) {
    const p = roll.prof;
    const body = $('ov-body');
    body.innerHTML =
      '<div class="dice-stage">' +
      '<div class="dice-row"><span class="die rolling" id="die1">?</span>' +
      '<span class="dice-plus" id="dice-eq1">掷骰中……</span></div>' +
      '<div id="dice-extra"></div></div>' +
      '<div id="dice-after"></div>';
    const spin = (el, final, cls, cb) => {
      let n = 0;
      const iv = setInterval(() => {
        el.textContent = 1 + Math.floor(Math.random() * 20);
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
      if (roll.d1 === 20 || roll.d2 === 20) note = '<div class="dice-reroll">天骰二十，必成！</div>';
      else if ((roll.d1 === 1 && !roll.rerolled) || (roll.rerolled && roll.d2 === 1)) note = '<div class="dice-reroll">天骰一点，天不遂人愿。</div>';
      buzz(roll.win ? 20 : [40, 60, 40]);
      $('dice-after').innerHTML = note + afterHtml + '<button class="opt primary" id="btn-next">' + (nextLabel || '返回庄上') + '</button>';
      $('btn-next').onclick = onDone;
    };
    spin($('die1'), roll.d1, roll.d1 === 20 ? 'hit' : '', () => {
      $('dice-eq1').textContent = '+ ' + p.bonus + ' = ' + roll.t1 + '　vs　门槛 ' + p.dc;
      if (!roll.rerolled) { finish(); return; }
      $('dice-extra').innerHTML =
        '<div class="dice-reroll">首骰不成 · ' + g.heroes[p.yunHero].name + '福佑（运势' + g.heroes[p.yunHero].attrs.yun + '），重骰！</div>' +
        '<div class="dice-row"><span class="die rolling" id="die2">?</span>' +
        '<span class="dice-plus" id="dice-eq2">掷骰中……</span></div>';
      setTimeout(() => {
        spin($('die2'), roll.d2, roll.win ? 'hit' : '', () => {
          $('dice-eq2').textContent = '+ ' + p.bonus + ' = ' + roll.t2 + '　vs　门槛 ' + p.dc;
          finish();
        });
      }, 400);
    });
  }

  function showSettleSummary(r) {
    let html = '<div class="sum">钱粮 ' + g.grain + ' · 威望 ' + g.prestige + ' · 态度 ' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) +
      (r.report.upkeep ? '<br>月度供养 −' + r.report.upkeep + '（' + g.roster.length + '人×15）' : '') + '</div>';
    if (r.report.hungry) html += '<p class="story chain">⚠ 断粮！' + r.report.hungry + '位好汉饿着肚子，全员好感−8。</p>';
    const fc = r.report.favChanges.filter(c => c.delta !== 0);
    if (fc.length) html += '<div class="sum">人心变动：<br>' + fc.map(c => c.name + (c.delta > 0 ? ' +' : ' ') + c.delta).join('<br>') + '</div>';
    if (r.ending) { showEnding(r.ending); return; }
    html += '<p class="story"><small>好汉们回庄了。进入' + XUN[r.nextXun - 1] + '，重新布防。</small></p>';
    openOv('六月' + XUN[r.report.xun - 1] + ' · 统一结算', html + '<button class="opt primary" id="btn-next">进入下一旬 ›</button>');
    E.startXun(g);
    $('btn-next').onclick = () => { closeOv(); render(); };
  }

  /* —— 聚义 —— */
  function showRecruit() {
    const open = g.windows.map((w, i) => ({ ...w, i })).filter(w => w.state === 'open');
    if (!open.length) {
      openOv('聚义 · 有人来投', '<p class="story">眼下没有人来投。旬数推进，自有消息。</p>');
      return;
    }
    openOv('聚义 · 有人来投', '<p class="story chain">此旬限定，过期即走。</p>' + open.map(w =>
      '<div class="recruit"><p class="story">' + w.text + '</p>' +
      '<div class="chips"><span class="chip tag">' + w.hint + '</span>' +
      (w.referrer ? '<span class="chip tag">需引荐</span>' : '') + '</div>' +
      '<button class="opt" data-rec="' + w.i + '"><b>结交</b><span class="chips"><span class="chip gold">粮−' + w.cost + '</span></span></button>' +
      '<button class="opt ghost" data-pass="' + w.i + '">不见，由他去</button></div>'
    ).join(''));
    $('ov-body').querySelectorAll('[data-rec]').forEach(b => b.onclick = () => {
      const w = g.windows[+b.dataset.rec];
      const r = E.recruit(g, +b.dataset.rec);
      if (r.ok) {
        const h = D.HEROES[w.hero];
        openOv('结交成功 · ' + h.nickname, heroCard(w.hero, { reveal: true, cost: w.cost, bio: true }) +
          '<button class="opt primary" id="btn-back">返回庄上</button>');
      } else {
        openOv('没留住', '<p class="story">此人拂袖而去，日后再有消息。</p><div class="sum">' + r.reasons.join('<br>') + '</div>' +
          '<button class="opt primary" id="btn-back">返回庄上</button>');
      }
      $('btn-back').onclick = () => { closeOv(); render(); };
    });
    $('ov-body').querySelectorAll('[data-pass]').forEach(b => b.onclick = () => {
      const w = g.windows[+b.dataset.pass];
      w.state = 'left'; w.cooldownUntil = g.xun + 1;
      g.log.push({ xun: g.xun, text: '【聚义】你不见那位来人，由他去了。日后再有消息。' });
      closeOv(); render();
    });
  }

  /* —— 好汉录/好汉卡 —— */
  const TAGS_CN = { fight:'好勇斗狠', raid:'打家劫舍', bribe:'打点官府', spy:'打探消息', scheme:'设局用计' };
  function moodOf(h) {
    const d = Math.abs(g.axis - h.anchor);
    return d <= 20 ? '归心' : d <= 50 ? '观望' : '离心';
  }
  function attrGrid(h) {
    return '<div class="attr-grid">' + ['yong','zhi','yun','shen'].map(k =>
      '<div class="attr-cell"><small>' + ATTR()[k] + '</small><b>' + h.attrs[k] + '</b></div>').join('') + '</div>';
  }
  function heroCard(id, opts) {
    const h = g.heroes[id];
    const c = E.effectiveCost(g, id);
    const o = opts || {};
    return '<div class="hero-card">' +
      '<span class="corner">' + h.tag + '</span>' +
      '<div class="hc-head"><span class="seal">' + h.name[0] + '</span>' +
      '<div><b class="hc-name">' + h.name + '</b><small class="hc-nick">' + h.nickname + ' · ' + h.tier + '</small></div></div>' +
      attrGrid(h) +
      '<div class="chips">' +
      '<span class="chip ' + (h.anchor < 0 ? 'red' : h.anchor > 0 ? 'green' : 'tag') + '">' + axisLabel(h.anchor) + ' ' + Math.abs(h.anchor) + '</span>' +
      '<span class="chip ink">驱使' + c + '</span><span class="chip gold">粮' + h.grain + '</span>' +
      (h.attrs.yun >= 7 ? '<span class="chip green">福佑·重骰</span>' : '') +
      (h.flaw ? '<span class="chip red">缺陷·' + h.flaw + '</span>' : '') +
      (o.reveal ? '<span class="chip gold">粮−' + o.cost + '</span><span class="chip ink">望+2</span>' : '') +
      '</div>' +
      miniAxis(h.anchor, g.axis) +
      (o.bio ? '<p class="story">' + h.bio + '</p>' : '') +
      '</div>';
  }
  function showRoster() {
    const busy = E.busyHeroes(g);
    openOv('好汉录 · 在寨' + g.roster.length + '人',
      '<div class="sum">你的位置：' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + ' · 在外' + busy.size + '人（一旬不可兼差）</div>' +
      '<div class="hero-row">' + g.roster.map(id => {
        const h = g.heroes[id];
        return '<button class="hero-chip" data-roster="' + id + '">' +
          '<span class="corner">' + h.tag + '</span>' +
          '<span class="seal">' + h.name[0] + '</span><b>' + h.name + '</b>' +
          '<small>' + axisLabel(h.anchor) + ' · 好感' + h.favor + '</small>' +
          '<small>' + (busy.has(id) ? '在外办差' : moodOf(h)) + ' · 运' + h.attrs.yun + '</small></button>';
      }).join('') + '</div>');
    $('ov-body').querySelectorAll('[data-roster]').forEach(b => b.onclick = () => {
      const id = b.dataset.roster, h = g.heroes[id], c = E.effectiveCost(g, id);
      openSub(h.name + ' · ' + h.nickname,
        heroCard(id, { bio: true }) +
        '<div class="sum">好感' + h.favor + ' · 体力' + h.stamina + '/' + h.maxStamina +
        ' · 与你相距' + Math.abs(g.axis - h.anchor) + ' → ' + moodOf(h) +
        (c < h.cost ? '<br>驱使' + c + '（原' + h.cost + '，好感折扣）' : '') + '</div>' +
        '<div class="sum">喜：' + h.likes.map(t => TAGS_CN[t] || t).join('、') +
        '<br>恶：' + h.hates.map(t => TAGS_CN[t] || t).join('、') + '</div>');
    });
  }

  function showEnding(e) {
    openOv('石碣背面 · 第109位',
      '<div class="ending"><div class="star-name">' + e.name + '</div>' +
      '<p class="story">' + e.text + '</p>' +
      '<div class="sum">终局态度 ' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + ' · 在寨' + g.roster.length + '人 · 钱粮' + g.grain + '</div>' +
      '<button class="opt primary" onclick="location.reload()">再入江湖</button></div>');
    g.phase = 'ending'; render();
  }

  /* —— 接线 —— */
  $('btn-start').onclick = start;
  $('btn-action').onclick = () => {
    if (g.phase === 'ending') showEnding(g.ending);
    else doSettle();
  };
  $('btn-recruit').onclick = () => showRecruit();
  $('btn-roster').onclick = () => showRoster();
  $('btn-log').onclick = () => {
    openOv('庄务日志', g.log.length ? g.log.map(l => '<p class="log-line"><small>旬' + l.xun + '</small> ' + l.text + '</p>').join('') : '<p class="story">尚无记事。</p>');
  };
  $('btn-axis-strip').onclick = () => {
    openOv('态度 · 绿林与官府',
      '<div class="sum">你的位置：' + axisLabel(g.axis) + ' · ' + axisRead(g.axis) + '<br>红侧绿林，绿侧官府，中点为界。好汉各有定见（○），你（●）靠近谁，谁便归心。</div>' +
      g.roster.map(id => {
        const h = g.heroes[id];
        return '<div class="sum"><b>' + h.name + '</b> · ' + axisLabel(h.anchor) + ' · ' + moodOf(h) +
          miniAxis(h.anchor, g.axis) + '</div>';
      }).join(''));
  };
  $('ov-close').onclick = closeOv;
  $('sub-close').onclick = closeSub;
})();