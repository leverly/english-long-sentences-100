(() => {
  const RAW = window.DATA || [];
  const AUDIO = window.AUDIO || {};
  const DATA = RAW.slice().sort((a, b) => a.learn - b.learn);
  const LS_KEY = 'ls100_game_v2';

  const LEVEL_NAMES = { 基础: '基础', 进阶: '进阶', 冲刺: '冲刺' };
  const STAGE_NAMES = { 1: '搭骨架', 2: '加逻辑', 3: '加修饰', 4: '攻嵌套' };
  const STAGE_RANGE = { 1: '1–27', 2: '28–58', 3: '59–80', 4: '81–100' };
  const KIND = {
    subject: { label: '主语', color: '#1D4ED8' },
    verb: { label: '谓语', color: '#C93A2E' },
    obj: { label: '宾语 / 表语', color: '#0E7C70' },
    conn: { label: '引导 / 连接', color: '#0E7C70' },
    adv: { label: '状语 / 定语', color: '#6A46B8' },
    neutral: { label: '其他', color: '#6B6F7A' }
  };
  const LEVEL_META = [
    { pill: '第 1 关', title: '抓住真正的谓语', lead: '先找出真正管整句话的主句谓语，不要被从句和非谓语骗到。' },
    { pill: '第 2 关', title: '拼出两层骨架', lead: '先拼主句，再拼第一层从句。点空位，再点词块。' },
    { pill: '第 3 关', title: '从整体拆到部分', lead: '先拆主句和从句，再一层层拆开；每拆完一层，读这一层的翻译。' },
    { pill: '第 4 关', title: '考点闯关', lead: '选对原句的准确翻译，再过一遍易错点。' }
  ];

  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    quests: {},
    last: null,
    stage: '1',
    query: '',
    current: null,
    level: 0,
    visitedChunks: new Set(),
    decomp: null,
    builder: null,
    quiz: null,
    audioTimeline: [],
    speaking: false,
    autoTimer: null
  };

  /* ---------- progress ---------- */
  function loadProgress() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      if (raw && typeof raw.quests === 'object') {
        Object.keys(raw.quests).forEach(k => {
          const q = raw.quests[k];
          if (q && Array.isArray(q.levels)) {
            state.quests[k] = { levels: [!!q.levels[0], !!q.levels[1], !!q.levels[2], !!q.levels[3]] };
          }
        });
      }
      if (raw && raw.last) state.last = Number(raw.last);
    } catch (e) {}
  }
  function saveProgress() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ quests: state.quests, last: state.last })); } catch (e) {}
  }
  function quest(learn) {
    if (!state.quests[learn]) state.quests[learn] = { levels: [false, false, false, false] };
    return state.quests[learn];
  }
  function starsOf(learn) {
    const q = state.quests[learn];
    return q ? q.levels.filter(Boolean).length : 0;
  }
  function isDone(learn) { return starsOf(learn) === 4; }
  function stats() {
    let stars = 0, done = 0;
    DATA.forEach(d => {
      const s = starsOf(d.learn);
      stars += s;
      if (s === 4) done++;
    });
    return { stars, done, xp: stars * 10 };
  }
  function updateHud() {
    const s = stats();
    $('#hudXpFill').style.width = (s.xp / 4000 * 100) + '%';
    $('#hudXpText').textContent = s.xp + ' / 4000';
    $('#hudStars').textContent = s.stars;
    $('#hudDone').textContent = s.done;
  }
  function starIcon(on) {
    return `<svg class="s-star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>`;
  }
  function starsRow(n, cls) {
    return `<span class="${cls}">${[1,2,3,4].map(i => `<svg class="${cls === 'r-stars' ? 'r-star' : 's-star'}${i <= n ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>`).join('')}</span>`;
  }
  function updateReaderStars() {
    const rec = state.current;
    $('#readerStars').innerHTML = [1,2,3,4].map(i => `<svg class="r-star${i <= starsOf(rec.learn) ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>`).join('');
  }
  function showToast(text) {
    const el = $('#xpToast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => el.classList.remove('show'), 1500);
  }
  function celebrate() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = $('#confetti');
    const colors = ['#FFD24A', '#FF6B5A', '#25C2D6', '#7A5AF8', '#0E7C5C'];
    for (let i = 0; i < 28; i++) {
      const sp = document.createElement('span');
      sp.style.left = (Math.random() * 100) + '%';
      sp.style.background = colors[i % colors.length];
      sp.style.animationDelay = (Math.random() * .35) + 's';
      sp.style.width = (6 + Math.random() * 6) + 'px';
      sp.style.height = (9 + Math.random() * 8) + 'px';
      box.appendChild(sp);
    }
    setTimeout(() => { box.innerHTML = ''; }, 2400);
  }
  function coach(text, tone) {
    const box = $('#coachBox');
    if (!box) return;
    $('#coachText').textContent = text;
    box.classList.remove('good', 'bad');
    if (tone) box.classList.add(tone);
  }

  /* ---------- units ---------- */
  const UNITS = {};
  DATA.forEach(d => {
    if (!UNITS[d.unit]) UNITS[d.unit] = { no: d.unit, title: d.unitTitle, family: d.family, stage: d.stage, rows: [] };
    UNITS[d.unit].rows.push(d);
  });
  const UNIT_LIST = Object.values(UNITS).sort((a, b) => a.no - b.no);

  /* ---------- home ---------- */
  function renderStages() {
    const html = [1,2,3,4].map(st => {
      const rows = DATA.filter(d => d.stage === st);
      const totalStars = rows.length * 4;
      let stars = 0, done = 0;
      rows.forEach(d => { const s = starsOf(d.learn); stars += s; if (s === 4) done++; });
      const pct = totalStars ? Math.round(stars / totalStars * 100) : 0;
      return `<button class="stage-card s${st}${state.stage === String(st) ? ' active' : ''}" type="button" data-stage="${st}">
        <div class="sc-top"><span class="stage-no">第 ${st} 阶段</span><span class="stage-name">${STAGE_NAMES[st]}</span></div>
        <span class="stage-range">学习序号 ${STAGE_RANGE[st]}</span>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="stage-foot"><span>${done}/${rows.length} 句</span><span>★ ${stars}/${totalStars}</span></div>
      </button>`;
    }).join('');
    $('#stageGrid').innerHTML = html;
    $$('.stage-card').forEach(el => el.addEventListener('click', () => {
      state.stage = el.dataset.stage;
      state.query = '';
      const input = $('#searchInput');
      if (input) input.value = '';
      renderHome();
    }));
  }
  function renderChips() {
    const chips = [['all', '全部'], ['1', `第 1 阶段 · ${STAGE_NAMES[1]}`], ['2', `第 2 阶段 · ${STAGE_NAMES[2]}`], ['3', `第 3 阶段 · ${STAGE_NAMES[3]}`], ['4', `第 4 阶段 · ${STAGE_NAMES[4]}`]]
      .map(([v, label]) => `<button class="chip${state.stage === v ? ' active' : ''}" type="button" data-stage="${v}">${label}</button>`).join('');
    $('#stageChips').innerHTML = chips;
    $$('.chip').forEach(el => el.addEventListener('click', () => {
      state.stage = el.dataset.stage;
      state.query = '';
      const input = $('#searchInput');
      if (input) input.value = '';
      renderHome();
    }));
  }
  function matches(d, q) {
    if (!q) return true;
    const hay = (d.sentence + ' ' + d.tag + ' ' + d.unitTitle + ' ' + d.family + ' #' + d.n + ' ' + d.learn).toLowerCase();
    return hay.includes(q);
  }
  function renderUnits() {
    const q = state.query.trim().toLowerCase();
    const stages = q ? [1,2,3,4] : (state.stage === 'all' ? [1,2,3,4] : [Number(state.stage)]);
    let html = '', shown = 0;
    stages.forEach(st => {
      UNIT_LIST.filter(u => u.stage === st).forEach(u => {
        const rows = u.rows.filter(d => matches(d, q));
        if (!rows.length) return;
        shown += rows.length;
        let done = 0, stars = 0;
        u.rows.forEach(d => { const s = starsOf(d.learn); stars += s; if (s === 4) done++; });
        const totalStars = u.rows.length * 4;
        const pct = totalStars ? Math.round(stars / totalStars * 100) : 0;
        html += `<section class="unit">
          <div class="unit-head">
            <span class="u-no">U${String(u.no).padStart(2, '0')}</span>
            <span class="u-fam">${esc(u.family)}</span>
            <span class="u-title">${esc(u.title)}</span>
            <span class="u-right"><span>${done}/${u.rows.length} 句</span><span class="u-bar"><em style="width:${pct}%"></em></span></span>
          </div>
          <div class="s-rows">
            ${rows.map(d => {
              const s = starsOf(d.learn);
              return `<button class="s-row${s === 4 ? ' done' : ''}" type="button" data-learn="${d.learn}">
                <span class="s-no">${String(d.learn).padStart(2, '0')}</span>
                <span class="s-main">
                  <span class="s-en">${esc(d.sentence)}</span>
                  <span class="s-meta"><i>#${d.n}</i><i>${esc(d.family)}</i><i>${esc(d.level)}</i><span class="tag">${esc(d.tag)}</span></span>
                </span>
                <span class="s-right">${[1,2,3,4].map(i => `<svg class="s-star${i <= s ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>`).join('')}${s === 4 ? '<span class="s-check">✓</span>' : ''}</span>
              </button>`;
            }).join('')}
          </div>
        </section>`;
      });
    });
    $('#unitList').innerHTML = html || `<div class="empty-state">没有找到匹配的句子，换个关键词试试。</div>`;
    if (q) {
      const note = document.createElement('div');
      note.className = 'empty-state';
      note.textContent = `全库匹配：${shown} 句`;
      $('#unitList').prepend(note);
    }
    $$('.s-row').forEach(el => {
      el.addEventListener('click', () => openReader(Number(el.dataset.learn)));
    });
  }
  function renderHome() {
    renderStages();
    renderChips();
    renderUnits();
    updateHud();
    const st = stats();
    const next = DATA.find(d => starsOf(d.learn) < 4);
    const btn = $('#continueBtn');
    if (next) {
      btn.textContent = `继续第 ${String(next.learn).padStart(2, '0')} 关 →`;
      btn.onclick = () => openReader(next.learn);
      $('#homeCoachText').textContent = st.done
        ? `已通关 ${st.done} 句，继续第 ${String(next.learn).padStart(2, '0')} 关？`
        : '今天拆第 1 句吧，四步就能通关。';
    } else {
      btn.textContent = '全部通关，随便复习一关 →';
      btn.onclick = () => openReader(state.last || 1);
      $('#homeCoachText').textContent = '100 句全通关！随便挑一关复习吧。';
    }
  }

  /* ---------- sentence ---------- */
  function renderSentence(rec) {
    const s = rec.sentence;
    let out = '', pos = 0;
    rec.chunks.forEach((c, i) => {
      if (c.start > pos) out += esc(s.slice(pos, c.start));
      out += `<span class="chunk kind-${c.kind}" data-ci="${i}" role="button" tabindex="0" aria-label="${esc(c.role)}">${esc(s.slice(c.start, c.end))}</span>`;
      pos = c.end;
    });
    out += esc(s.slice(pos));
    $('#sentence').innerHTML = out;
    $$('#sentence .chunk').forEach(el => {
      el.addEventListener('click', () => selectChunk(Number(el.dataset.ci)));
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectChunk(Number(el.dataset.ci)); } });
      el.addEventListener('mousemove', e => showTip(e, Number(el.dataset.ci)));
      el.addEventListener('mouseleave', hideTip);
    });
  }
  function renderLegend(rec) {
    const kinds = [...new Set(rec.chunks.map(c => c.kind))].filter(k => KIND[k]);
    $('#legend').innerHTML = kinds.map(k => `<span class="lg" style="--c:${KIND[k].color}"><i></i>${KIND[k].label}</span>`).join('') +
      '<span class="hint">点击彩色成分看解析</span>';
  }

  /* ---------- detail ---------- */
  function renderDetailEmpty() {
    $('#detailEmpty').hidden = false;
    $('#detailBody').hidden = true;
    $('#detailBody').innerHTML = '';
    $('#inlineDetail').hidden = true;
    $('#inlineDetail').innerHTML = '';
    $('#detailCount').textContent = `0 / ${state.current ? state.current.chunks.length : 0}`;
  }
  function showDetail(phrase, role, note, foot) {
    const html = `<p class="d-phrase">${esc(phrase)}</p><p class="d-role">${esc(role)}</p><p class="d-note">${esc(note)}</p><p class="d-foot">${esc(foot)}</p>`;
    $('#detailEmpty').hidden = true;
    $('#detailBody').hidden = false;
    $('#detailBody').innerHTML = html;
    $('#inlineDetail').hidden = false;
    $('#inlineDetail').innerHTML = html;
  }
  function selectChunk(i) {
    const rec = state.current;
    if (!rec || !rec.chunks[i]) return;
    state.visitedChunks.add(i);
    $$('#sentence .chunk').forEach(el => el.classList.toggle('selected', Number(el.dataset.ci) === i));
    $('#detailCount').textContent = `${state.visitedChunks.size} / ${rec.chunks.length}`;
    const c = rec.chunks[i];
    showDetail(c.text, c.role || '成分', c.note || '', `成分 ${String(i + 1).padStart(2, '0')} / ${String(rec.chunks.length).padStart(2, '0')}`);

  }
  function showTip(e, i) {
    if (!window.matchMedia('(hover: hover)').matches) return;
    const rec = state.current, c = rec.chunks[i], tip = $('#hoverTip');
    tip.innerHTML = `<b>${esc(c.role || '成分')}</b><span>${esc(c.layer || '点击看解析')}</span>`;
    tip.style.left = Math.min(e.clientX + 14, window.innerWidth - 170) + 'px';
    tip.style.top = Math.max(10, e.clientY - 50) + 'px';
    tip.classList.add('show');
  }
  function hideTip() { $('#hoverTip').classList.remove('show'); }
  window.addEventListener('scroll', hideTip, { passive: true });

  /* ---------- audio ---------- */
  const audio = $('#ttsAudio');
  let audioMeta = null, raf = null;
  function stopAudio() {
    try { audio.pause(); audio.currentTime = 0; } catch (e) {}
    clearSpeaking();
    updateSpeakLabel(false);
    cancelAnimationFrame(raf);
  }
  function clearSpeaking() {
    $$('#sentence .chunk.playing').forEach(el => el.classList.remove('playing'));
  }
  function paintAudio(t) {
    if (!audioMeta) return;
    let ci = -1;
    for (const seg of audioMeta.timeline) if (t >= seg.start && t < seg.end) { ci = seg.ci; break; }
    $$('#sentence .chunk.playing').forEach(el => { if (Number(el.dataset.ci) !== ci) el.classList.remove('playing'); });
    if (ci >= 0) {
      const el = $('#sentence').querySelector(`.chunk[data-ci="${ci}"]`);
      if (el) el.classList.add('playing');
    }
  }
  function tickAudio() {
    if (audio.paused) return;
    paintAudio(audio.currentTime);
    raf = requestAnimationFrame(tickAudio);
  }
  function updateSpeakLabel(playing) {
    const btn = $('#speakBtn'), icon = btn.querySelector('svg');
    btn.classList.toggle('playing', playing);
    $('#speakLabel').textContent = playing ? '暂停' : '朗读';
    icon.innerHTML = playing
      ? '<rect x="6" y="6" width="4" height="12" rx="1"/><rect x="14" y="6" width="4" height="12" rx="1"/>'
      : '<path d="M8 5v14l11-7z"/>';
  }
  function loadAudio(rec) {
    stopAudio();
    const meta = AUDIO[rec.n];
    if (!meta) { $('#speakBtn').hidden = true; audioMeta = null; return; }
    $('#speakBtn').hidden = false;
    audioMeta = meta;
    audio.src = meta.src;
    audio.currentTime = 0;
    updateSpeakLabel(false);
  }
  $('#speakBtn').addEventListener('click', () => {
    if (!audioMeta) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  audio.addEventListener('play', () => { updateSpeakLabel(true); cancelAnimationFrame(raf); tickAudio(); });
  audio.addEventListener('timeupdate', () => paintAudio(audio.currentTime));
  audio.addEventListener('seeked', () => paintAudio(audio.currentTime));
  audio.addEventListener('pause', () => { updateSpeakLabel(false); clearSpeaking(); cancelAnimationFrame(raf); });
  audio.addEventListener('ended', () => { clearSpeaking(); updateSpeakLabel(false); audio.currentTime = 0; });
  audio.addEventListener('error', () => { updateSpeakLabel(false); });

  /* ---------- level path ---------- */
  const LEVEL_BUTTONS = $$('.lvl');
  function renderLevelPath() {
    const rec = state.current, q = quest(rec.learn);
    LEVEL_BUTTONS.forEach((btn, i) => {
      const done = q.levels[i];
      const locked = i > 0 && !q.levels[i - 1];
      const next = !done && !locked && i !== state.level;
      btn.classList.toggle('on', i === state.level);
      btn.classList.toggle('done', done);
      btn.classList.toggle('next', next);
      btn.disabled = locked;
      const dot = btn.querySelector('.dot');
      if (done) dot.textContent = '✓';
      else if (locked) dot.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#lock"/></svg>';
      else dot.textContent = String(i + 1);
    });
  }
  const ADVANCE_MS = [1000, 900, 2200, 1200];
  function clearAuto() {
    if (state.autoTimer) { clearTimeout(state.autoTimer); state.autoTimer = null; }
  }
  function scheduleAdvance(i) {
    clearAuto();
    const learn = state.current.learn;
    state.autoTimer = setTimeout(() => {
      state.autoTimer = null;
      if (!state.current || state.current.learn !== learn || state.level !== i) return;
      if (i < 3) setLevel(i + 1);
      else go(1);
    }, ADVANCE_MS[i]);
  }
  function completeLevel(i) {
    const rec = state.current, q = quest(rec.learn);
    if (q.levels[i]) return;
    if (i > 0 && !q.levels[i - 1]) return;
    q.levels[i] = true;
    saveProgress();
    updateHud();
    updateReaderStars();
    renderLevelPath();
    showToast('+10 经验');
    const stars = starsOf(rec.learn);
    coach(stars === 4 ? '四关全过，这一句通关了！' : ['谓语抓到了，继续拼骨架。','骨架拼好了，开始从整体拆句。','整句拆完了，去闯最后一关。','考点也过了。'][state.level], 'good');
    if (stars === 4) celebrate();
    scheduleAdvance(i);
  }
  function setLevel(n) {
    const rec = state.current;
    if (!rec) return;
    clearAuto();
    const q = quest(rec.learn);
    if (n > 0 && !q.levels[n - 1]) return;
    state.level = n;
    $$('.panel').forEach(p => { p.hidden = Number(p.dataset.panel) !== n; });
    renderLevelPath();
    $('#levelPill').textContent = LEVEL_META[n].pill;
    $('#levelTitle').textContent = LEVEL_META[n].title;
    let lead = LEVEL_META[n].lead;
    if (n === 0) lead = `全句有 ${(rec.verbs && rec.verbs.length ? rec.verbs.length : 1)} 个动词性结构，只有一个真正管整句。点它。`;
    $('#levelLead').textContent = lead;
    if (!q.levels[n]) coach(['先抓出真正的主语和谓语。','先拼主句，再拼第一层从句。','先看整句，再一层一层拆开。','选对翻译，再过一遍易错点。'][n]);
  }
  LEVEL_BUTTONS.forEach(btn => btn.addEventListener('click', () => setLevel(Number(btn.dataset.level))));

  /* ---------- level 1 ---------- */
  function mainPredText(rec) {
    const parts = [];
    (rec.layers || []).forEach(l => {
      if (!/主句|强调|倒装|前半句|后半句/.test(l.label || '')) return;
      (l.parts || []).forEach(p => { if (/谓|系/.test(p.role || '')) parts.push(p.text); });
    });
    return parts.join(' ');
  }
  function isCorrectVerb(rec, v) {
    const vv = v.toLowerCase().replace(/[’]/g, "'");
    const pred = (rec.predicate || '').toLowerCase().replace(/[’]/g, "'");
    if (pred && (pred === vv || pred.includes(vv) || vv.includes(pred))) return true;
    if (rec.sec1 && rec.sec1.includes('并列') && mainPredText(rec).toLowerCase().includes(vv)) return true;
    return false;
  }
  function renderVerbs(rec) {
    let verbs = (rec.verbs || []).slice();
    if (!verbs.length) verbs = [rec.predicate];
    if (rec.predicate && !verbs.some(v => isCorrectVerb(rec, v))) verbs.unshift(rec.predicate);
    const done = quest(rec.learn).levels[0];
    $('#verbChips').innerHTML = verbs.map(v => `<button class="verb" type="button" data-verb="${esc(v)}">${esc(v)}</button>`).join('');
    $('#verbFeedback').className = 'feedback';
    $('#verbFeedback').textContent = done ? '本关已完成。' : '点击你认为的“主句谓语动词”';
    $('#verbAnalysisText').textContent = rec.sec1 || '';
    $('#verbAnalysis').open = false;
    let solved = done;
    $$('#verbChips .verb').forEach(btn => {
      if (done) {
        if (isCorrectVerb(rec, btn.dataset.verb)) btn.classList.add('ok');
        else btn.disabled = true;
        return;
      }
      btn.addEventListener('click', () => {
        if (solved) return;
        const v = btn.dataset.verb;
        if (isCorrectVerb(rec, v)) {
          solved = true;
          btn.classList.add('ok');
          $('#verbFeedback').className = 'feedback ok';
          $('#verbFeedback').innerHTML = `<b>✓ ${esc(rec.predicate || v)}</b> 找到主句谓语了。`;
          $$('#verbChips .verb').forEach(el => { if (el !== btn) el.disabled = true; });
          $('#verbAnalysis').open = true;
          completeLevel(0);
        } else {
          btn.classList.add('no');
          $('#verbFeedback').className = 'feedback no';
          $('#verbFeedback').innerHTML = `<b>✕ ${esc(v)}</b> 它属于从句或非谓语。再试一个。`;
          coach('不是它，再想想：谁在管整句话？', 'bad');
          setTimeout(() => btn.classList.remove('no'), 700);
        }
      });
    });
  }

  /* ---------- level 2 builder ---------- */
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function roleKind(role) {
    const r = role || '';
    if (r.includes('主语')) return 'subject';
    if (r.includes('谓语') || r.includes('系动词')) return 'verb';
    if (r.includes('宾语') || r.includes('表语') || r.includes('补语')) return 'obj';
    if (r.includes('引导') || r.includes('连接')) return 'conn';
    if (r.includes('状语') || r.includes('定语') || r.includes('插入') || r.includes('同位')) return 'adv';
    return 'neutral';
  }
  function makeBuilder(rec) {
    const layers = (rec.layers || []).slice(0, 2).filter(l => (l.parts || []).some(p => p && p.text));
    const slots = [];
    layers.forEach((l, li) => (l.parts || []).forEach(p => { if (p && p.text) slots.push({ text: p.text, role: p.role || '成分', layer: l.label || `第 ${li + 1} 层`, kind: roleKind(p.role) }); }));
    if (!slots.length) return null;
    const pool = slots.map((s, i) => ({ id: i, text: s.text }));
    pool.sort((a, b) => (hash(a.text + rec.learn) - hash(b.text + rec.learn)) || a.id - b.id);
    return { layers, slots, pool, filled: {}, fillChip: {}, armed: null, used: new Set() };
  }
  function renderLayers(rec, target) {
    target.innerHTML = (rec.layers || []).map(l => {
      const parts = (l.parts || []).filter(p => p && p.text).map(p => `<span class="l-part kind-${roleKind(p.role)}"><span>${esc(p.text)}</span>${p.role ? `<i>${esc(p.role)}</i>` : ''}</span>`).join('<span class="l-plus">+</span>');
      return `<div class="layer"><div class="layer-head"><b>${esc(l.label || '骨架')}</b>${l.kind ? `<span>${esc(l.kind)}</span>` : ''}</div><div class="l-parts">${parts || '<span class="l-plus">—</span>'}</div></div>`;
    }).join('');
  }
  function renderBuilder(rec) {
    const q = quest(rec.learn);
    const done = q.levels[1];
    if (!state.builder) state.builder = makeBuilder(rec);
    const b = state.builder;
    if (!b) {
      $('#builder').innerHTML = '<p class="feedback">这本书没有给出可分层的骨干，直接看原句成分。</p>';
      return;
    }
    if (done) {
      Object.keys(b.slots).forEach(k => { b.filled[k] = b.slots[k].text; });
    }
    const layersHtml = b.layers.map((l, li) => {
      const idx = b.slots.map((s, i) => ({ s, i })).filter(x => x.s.layer === (l.label || `第 ${li + 1} 层`));
      return `<div class="b-layer"><h3>${esc(l.label || `第 ${li + 1} 层`)} ${l.kind ? `<span style="font-weight:400;color:var(--muted)">· ${esc(l.kind)}</span>` : ''}</h3>
        <div class="b-slots">${idx.map(({ s, i }) => {
          const val = b.filled[i];
          return `<button class="b-slot${val ? ' filled kind-' + s.kind : ''}${b.armed === i ? ' armed' : ''}" type="button" data-slot="${i}">
            <span class="b-role">${esc(s.role)}</span>
            <span class="b-val${val ? '' : ' empty'}">${val ? esc(val) : '选一个词'}</span>
          </button>`;
        }).join('')}</div></div>`;
    }).join('');
    $('#builder').innerHTML = layersHtml + (done ? '' : `
      <div class="pool-head"><span>词块池</span><button type="button" id="builderReset">重置</button></div>
      <div class="pool">${b.pool.map(ch => `<button type="button" data-chip="${ch.id}"${b.used.has(ch.id) ? ' class="used"' : ''}>${esc(ch.text)}</button>`).join('')}</div>
      <p class="b-feedback" id="builderFeedback">先点空位，再点词块。</p>`);
    $('#reference').open = done;
    renderLayers(rec, $('#layers'));

    $('#builder').querySelectorAll('.b-slot').forEach(slot => slot.addEventListener('click', () => {
      if (done) return;
      const i = Number(slot.dataset.slot);
      if (b.filled[i]) {
        const chipId = b.fillChip[i];
        if (chipId != null) b.used.delete(chipId);
        delete b.fillChip[i];
        delete b.filled[i];
        b.armed = i;
        renderBuilder(rec);
        return;
      }
      b.armed = b.armed === i ? null : i;
      renderBuilder(rec);
    }));
    $('#builder').querySelectorAll('.pool button').forEach(chip => chip.addEventListener('click', () => {
      if (done) return;
      if (!b.armed) b.armed = b.slots.findIndex((s, i) => !b.filled[i]);
      if (b.armed < 0) return;
      const slot = b.slots[b.armed];
      if (chip.textContent.trim() === slot.text) {
        const target = b.armed;
        b.filled[target] = slot.text;
        b.fillChip[target] = Number(chip.dataset.chip);
        b.used.add(Number(chip.dataset.chip));
        b.armed = b.slots.findIndex((s, i) => !b.filled[i]);
        const allDone = b.slots.every((s, i) => b.filled[i]);
        if (allDone) completeLevel(1);
        renderBuilder(rec);
        if (allDone) $('#reference').open = true;
      } else {
        chip.classList.add('wrong');
        const fb = $('#builderFeedback');
        if (fb) { fb.className = 'b-feedback bad'; fb.textContent = '这块和空位的成分对不上，再想想。'; }
        coach('放错了，看看空位的角色提示。', 'bad');
        setTimeout(() => chip.classList.remove('wrong'), 600);
      }
    }));
    const reset = $('#builderReset');
    if (reset) reset.addEventListener('click', () => { state.builder = makeBuilder(rec); renderBuilder(rec); });
  }

  /* ---------- level 3 progressive decomposition ---------- */
  const normWords = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function chunkMatches(text, chunkText) {
    const t = normWords(text), c = normWords(chunkText);
    if (!t || !c) return false;
    return t === c || ` ${t} `.includes(` ${c} `) || ` ${c} `.includes(` ${t} `);
  }
  function phraseMatches(a, b) {
    const t = normWords(a), c = normWords(b);
    if (!t || !c) return false;
    if (t === c) return true;
    const tw = t.split(' ').length, cw = c.split(' ').length;
    return tw >= 2 && cw >= 2 && (` ${t} `.includes(` ${c} `) || ` ${c} `.includes(` ${t} `));
  }
  function partChunks(rec, part) {
    if (!part || !part.text) return [];
    return rec.chunks.map((c, i) => chunkMatches(part.text, c.text) ? i : -1).filter(i => i >= 0);
  }
  function layerChunks(rec, layer) {
    const set = new Set();
    (layer.parts || []).forEach(p => partChunks(rec, p).forEach(i => set.add(i)));
    return [...set];
  }
  function clearFocus() {
    $$('#sentence .chunk').forEach(el => el.classList.remove('dim-focus', 'part-focus'));
    $$('#compList .dc-part').forEach(el => el.classList.remove('selected'));
  }
  function paintFocus(indices) {
    clearFocus();
    if (!indices || !indices.length) return;
    const set = new Set(indices);
    $$('#sentence .chunk').forEach(el => {
      const i = Number(el.dataset.ci);
      el.classList.add(set.has(i) ? 'part-focus' : 'dim-focus');
    });
  }
  function selectPart(rec, li, pi) {
    const layer = rec.layers[li];
    const part = layer && layer.parts && layer.parts[pi];
    if (!part) return;
    const cis = partChunks(rec, part);
    paintFocus(cis);
    $$('#compList .dc-part').forEach(el => el.classList.toggle('selected', Number(el.dataset.l) === li && Number(el.dataset.p) === pi));
    const comp = (rec.components || []).find(c => phraseMatches(part.text, c.phrase));
    const note = comp ? comp.note : `在「${layer.label || '这一层'}」中作${part.role || '成分'}。`;
    showDetail(part.text, part.role || '成分', note || '', `第 ${li + 1} 层 · 第 ${pi + 1} 部分`);
  }
  function decompState(rec) {
    const done = quest(rec.learn).levels[2];
    if (!state.decomp || state.decomp.learn !== rec.learn) {
      state.decomp = { learn: rec.learn, opened: done ? (rec.layers || []).length : 0 };
    }
    return state.decomp;
  }
  function openLayer(rec, li) {
    const d = decompState(rec);
    if (li !== d.opened) return;
    d.opened = Math.min(li + 1, (rec.layers || []).length);
    renderDecomp(rec);
    const layer = rec.layers[li];
    paintFocus(layerChunks(rec, layer));
    const parts = layer.parts || [];
    if (parts.length) {
      const first = partChunks(rec, parts[0]);
      if (first.length) showDetail(parts[0].text, parts[0].role || '成分', (rec.components.find(c => phraseMatches(parts[0].text, c.phrase)) || {}).note || `在「${layer.label || '这一层'}」中作${parts[0].role || '成分'}。`, `第 ${li + 1} 层 · 第 1 部分`);
    }
    if (d.opened >= (rec.layers || []).length) {
      setTimeout(() => paintFocus([]), 250);
      completeLevel(2);
    }
  }
  function renderDecomp(rec) {
    const layers = rec.layers || [];
    const d = decompState(rec);
    const done = quest(rec.learn).levels[2];
    const opened = done ? layers.length : d.opened;
    $('#compProgress').textContent = `${opened} / ${layers.length} 层`;
    if (!layers.length) {
      $('#compList').innerHTML = '<p class="feedback">本句没有可分层的骨架。</p>';
      return;
    }
    const intro = layers.length === 1
      ? '整句只有一层骨架，把它拆开看看。'
      : `整句先分成 ${layers.length} 层：${layers.map(l => l.label || '骨架').join(' → ')}。`;
    const cards = layers.map((layer, li) => {
      const isDone = li < opened;
      const isActive = li === opened;
      const locked = li > opened;
      const parts = (layer.parts || []).filter(p => p && p.text);
      const partHtml = parts.map((p, pi) => `<button class="dc-part" type="button" data-l="${li}" data-p="${pi}" style="animation-delay:${pi * 55}ms">
        <span class="dc-role">${esc(p.role || '成分')}</span>
        <span class="dc-text">${esc(p.text)}</span>
      </button>`).join('');
      let body = '';
      if (isDone) {
        body = `<div class="dc-parts">${partHtml}</div>
          <div class="dc-trans"><span>这一层的翻译</span><p>${esc(layer.cn || rec.translation)}</p></div>`;
      } else if (isActive) {
        body = `<p class="dc-hint">${esc(layer.kind || '')}${layer.kind ? ' · ' : ''}先看这一层，再把它拆开。</p>
          <div class="dc-actions"><button class="dc-open" type="button" data-open="${li}">拆开这一层 →</button></div>`;
      } else {
        body = `<p class="dc-locked">先拆完上一层，再到这里。</p>`;
      }
      return `<article class="dc-layer${isDone ? ' done' : ''}${isActive ? ' active' : ''}${locked ? ' locked' : ''}" data-layer="${li}">
        <div class="dc-head">
          <span class="dc-dot">${isDone ? '✓' : (locked ? '🔒' : (li + 1))}</span>
          <div class="dc-title"><b>${esc(layer.label || `第 ${li + 1} 层`)}</b><span>${esc(layer.kind || '')}</span></div>
          <span class="dc-count">${isDone ? parts.length : 0} / ${parts.length} 部分</span>
        </div>
        <div class="dc-body">${body}</div>
      </article>`;
    }).join('');
    const final = opened >= layers.length
      ? `<div class="dc-final"><span>整句译文</span><p>${esc(rec.translation)}</p></div>` : '';
    $('#compList').innerHTML = `<p class="dc-intro">${esc(intro)}</p>${cards}${final}`;
    if (done || opened >= layers.length) {
      state.decomp.opened = layers.length;
      if (!done) completeLevel(2);
    }
    $$('#compList .dc-open').forEach(btn => btn.addEventListener('click', () => openLayer(rec, Number(btn.dataset.open))));
    $$('#compList .dc-part').forEach(btn => btn.addEventListener('click', () => selectPart(rec, Number(btn.dataset.l), Number(btn.dataset.p))));
  }

  /* ---------- level 4 quiz ---------- */
  function makeQuiz(rec) {
    const correct = rec.translation;
    const pool = DATA.filter(d => d.learn !== rec.learn && d.translation && d.translation !== correct);
    const picks = [];
    let seed = rec.learn * 7 + 3;
    for (let i = 0; i < 2 && pool.length; i++) {
      seed = (seed * 11 + 5) % pool.length;
      let cand = pool[seed];
      if (picks.includes(cand.translation)) {
        const alt = pool.find(x => !picks.includes(x.translation) && x.translation !== correct);
        if (!alt) break;
        cand = alt;
      }
      picks.push(cand.translation);
    }
    const opts = [correct, ...picks].sort((a, b) => hash(a + rec.learn) - hash(b + rec.learn));
    return { opts, answer: opts.indexOf(correct), correctText: correct };
  }
  function renderQuiz(rec) {
    if (!state.quiz) state.quiz = makeQuiz(rec);
    const quiz = state.quiz, done = quest(rec.learn).levels[3];
    $('#quizBox').innerHTML = `<p class="quiz-q">哪一句是原句的准确翻译？</p>
      <div class="opts">${quiz.opts.map((o, i) => `<button class="opt${done && i === quiz.answer ? ' correct' : ''}" type="button" data-opt="${i}">${esc(o)}</button>`).join('')}</div>
      <p class="quiz-feedback" id="quizFeedback">${done ? '这一关已完成。' : '选一个翻译。'}</p>`;
    $$('#quizBox .opt').forEach(btn => btn.addEventListener('click', () => {
      if (quest(rec.learn).levels[3]) return;
      const i = Number(btn.dataset.opt);
      if (i === quiz.answer) {
        $$('#quizBox .opt').forEach((el, k) => { if (k === quiz.answer) el.classList.add('correct'); else el.classList.add('dim'); });
        $('#quizFeedback').className = 'quiz-feedback good';
        $('#quizFeedback').textContent = '答对了，这就是原句的准确翻译。';
        completeLevel(3);
      } else {
        btn.classList.add('wrong');
        $('#quizFeedback').className = 'quiz-feedback bad';
        $('#quizFeedback').textContent = '这句和原句意思不一致，再读一遍原句。';
        coach('翻译对不上，再读一遍原句。', 'bad');
      }
    }));
    $('#traps').innerHTML = (rec.traps || []).map(t => `<div class="trap"><h4>${esc(t.title || '考点')}</h4><p>${esc(t.body || '')}</p></div>`).join('');
    $('#tmplEn').textContent = rec.template || '';
    $('#tmplCn').textContent = rec.exampleCn ? `例句：${rec.exampleCn}` : '';
    $('#exEn').textContent = rec.exampleEn || '';
    $('#exCn').textContent = rec.exampleEn ? `参考译文：${rec.exampleCn || ''}` : '';
  }
  $('#copyBtn').addEventListener('click', async () => {
    const text = $('#tmplEn').textContent;
    if (!text) return;
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {}; ta.remove(); }
    $('#copyBtn').textContent = '已复制';
    setTimeout(() => { $('#copyBtn').textContent = '复制模板'; }, 1400);
  });

  /* ---------- reader ---------- */
  function renderReader(rec) {
    clearAuto();
    state.current = rec;
    state.visitedChunks = new Set();
    state.decomp = null;
    state.builder = makeBuilder(rec);
    state.quiz = makeQuiz(rec);
    const idx = DATA.findIndex(d => d.learn === rec.learn);
    const q = quest(rec.learn);
    const firstOpen = q.levels.findIndex(v => !v);
    state.level = firstOpen === -1 ? 0 : firstOpen;
    $('#crumb').innerHTML = `<b>U${String(UNITS[rec.unit].no).padStart(2, '0')}</b><span>·</span><span>${esc(rec.unitTitle)}</span>`;
    $('#posLabel').textContent = `${String(idx + 1).padStart(2, '0')} / ${DATA.length}`;
    $('#footNo').textContent = String(rec.learn).padStart(2, '0');
    $('#prevBtn').disabled = idx <= 0; $('#nextBtn').disabled = idx >= DATA.length - 1;
    $('#prevBtn2').disabled = idx <= 0; $('#nextBtn2').disabled = idx >= DATA.length - 1;
    $('#rTag').textContent = rec.tag || rec.unitTitle;
    $('#rMeta').innerHTML = `<span class="badge">${esc(rec.level || '基础')}</span><span>学习 #${String(rec.learn).padStart(2, '0')}</span><span>原书 #${rec.n}</span><span>${esc(rec.family)}</span><span>${esc(rec.unitTitle)}</span><span>${esc(rec.source || '来源未标注')}</span><span>${rec.sentence.split(/\s+/).length} words</span>`;
    $('#transLine').textContent = rec.translation;
    $('#transLine').hidden = true;
    $('#transBtn').textContent = '译文';
    renderSentence(rec);
    renderLegend(rec);
    renderVerbs(rec);
    renderBuilder(rec);
    renderDecomp(rec);
    renderQuiz(rec);
    renderDetailEmpty();
    loadAudio(rec);
    updateReaderStars();
    setLevel(state.level);
  }

  function showReader(learn) {
    const rec = DATA.find(d => d.learn === learn);
    if (!rec) return showReader(DATA[0].learn);
    state.last = learn;
    saveProgress();
    $('#homeView').hidden = true;
    $('#readerView').hidden = false;
    stopAudio();
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderReader(rec);
    updateHud();
  }
  function showHome() {
    clearAuto();
    stopAudio();
    $('#readerView').hidden = true;
    $('#homeView').hidden = false;
    renderHome();
  }
  function openReader(learn) {
    state.last = learn;
    saveProgress();
    const hash = `#/s/${learn}`;
    if (location.hash !== hash) { location.hash = hash; return; }
    showReader(learn);
  }
  function go(delta) {
    const idx = DATA.findIndex(d => d.learn === state.current.learn);
    const next = DATA[idx + delta];
    if (next) openReader(next.learn);
  }

  /* ---------- events ---------- */
  $('#brandBtn').addEventListener('click', () => { location.hash = ''; showHome(); });
  $('#backBtn').addEventListener('click', () => { location.hash = ''; showHome(); });
  $('#prevBtn').addEventListener('click', () => go(-1));
  $('#nextBtn').addEventListener('click', () => go(1));
  $('#prevBtn2').addEventListener('click', () => go(-1));
  $('#nextBtn2').addEventListener('click', () => go(1));
  $('#transBtn').addEventListener('click', () => {
    const line = $('#transLine');
    line.hidden = !line.hidden;
    $('#transBtn').textContent = line.hidden ? '译文' : '收起译文';
  });
  $('#searchInput').addEventListener('input', e => { state.query = e.target.value; renderUnits(); });
  document.addEventListener('keydown', e => {
    if ($('#readerView').hidden) return;
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', () => stopAudio());

  function route() {
    const m = location.hash.match(/^#\/s\/(\d+)$/);
    if (m) showReader(Number(m[1]));
    else showHome();
  }

  loadProgress();
  updateHud();
  route();
})();
