(function () {
  'use strict';

  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const pad = (n) => String(n).padStart(2, '0');

  // ── 데이터 정리 ──────────────────────────────────────────
  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 ? d : null; // 2025-02-31 같은 값 거름
  }

  const raw = Array.isArray(window.GOVLOG_EVENTS) ? window.GOVLOG_EVENTS : [];
  const events = raw
    .map((e, i) => ({ ...e, _d: parseDate(e && e.date), _i: i }))
    .filter((e) => {
      if (!e._d) console.warn('[govlog] 날짜 형식이 잘못되어 제외됨 (YYYY-MM-DD):', e);
      return !!e._d;
    })
    .sort((a, b) => a._d - b._d || a._i - b._i);

  const usedIds = new Set();
  events.forEach((e, i) => {
    let id = String(e.id || `event-${e.date}`).trim().replace(/\s+/g, '-');
    while (usedIds.has(id)) id += '-' + (i + 1);
    usedIds.add(id);
    e.id = id;
    // 바 위의 위치(0~1): 사건 순서대로 같은 간격
    e._pos = events.length > 1 ? i / (events.length - 1) : 0.5;
  });

  // ── 유틸 ────────────────────────────────────────────────
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') Object.entries(v).forEach(([p, val]) => el.style.setProperty(p, val));
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false || c === '') continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function safeUrl(u) {
    try {
      const url = new URL(String(u), location.href);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch (_) { return null; }
  }

  const fmtLong = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
  const fmtDot = (d) => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x != null && x !== '') : []);

  // ── 요소 ────────────────────────────────────────────────
  const deck = document.getElementById('deck');
  const rail = document.getElementById('rail');
  const track = document.getElementById('track');
  const ticksEl = document.getElementById('ticks');
  const markerDate = document.getElementById('markerDate');
  const markerDot = document.querySelector('.marker-dot');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const counters = document.querySelectorAll('[data-counter]');
  const dateEls = {
    year: document.querySelectorAll('[data-date="year"]'),
    day: document.querySelectorAll('[data-date="day"]'),
    week: document.querySelectorAll('[data-date="week"]'),
    full: document.querySelectorAll('[data-date="full"]'),
  };
  const mobileMq = window.matchMedia('(max-width: 760px)');
  const pullHint = document.getElementById('pullHint');
  const crackEl = document.getElementById('crack');
  const crackAxis = document.getElementById('crackAxis');
  const crackLines = document.getElementById('crackLines');
  const crackTag = document.getElementById('crackTag');
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const updatedEl = document.getElementById('updated');
  const updated = window.GOVLOG_META && parseDate(window.GOVLOG_META.updated);
  if (updated) {
    updatedEl.textContent = `${fmtDot(updated)} 업데이트`;
    updatedEl.title = `최근 업데이트 ${fmtLong(updated)}`;
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; // 새로고침 때 이전 스크롤 위치가 덮어쓰지 않게

  // ── 카드 렌더 ───────────────────────────────────────────
  function buildCard(e, i) {
    const sections = list(e.sections).filter((s) => s && (s.heading || s.body));
    const points = list(e.points);
    const tags = list(e.tags);
    const sources = list(e.sources);

    const body = h('div', { class: 'card-body' },
      e.summary && h('p', { class: 'card-summary', text: e.summary }),
      sections.map((s) => h('section', { class: 'card-section' },
        s.heading && h('h3', { text: s.heading }),
        s.body && h('p', { text: s.body }))),
      points.length > 0 && h('section', { class: 'card-section card-points-wrap' },
        h('h3', { text: '핵심 쟁점' }),
        h('ul', { class: 'card-points' }, points.map((p) => h('li', { text: p })))),
      tags.length > 0 && h('div', { class: 'card-tags' }, tags.map((t) => h('span', { class: 'tag', text: '#' + t }))),
      sources.length > 0 && h('section', { class: 'card-sources' },
        h('h3', { text: '출처' }),
        h('ol', null, sources.map((s) => {
          const title = typeof s === 'string' ? s : (s.title || s.url || '');
          const href = safeUrl(typeof s === 'string' ? s : s.url);
          return h('li', null, href
            ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', text: title })
            : title);
        }))));

    // 제목부터 출처까지 카드 내용 전체가 한 덩어리로 스크롤됨
    const scroller = h('div', { class: 'card-scroll', tabindex: '-1' },
      h('header', { class: 'card-head' },
        h('div', { class: 'card-meta' },
          h('div', { class: 'card-chips' },
            e.category && h('span', { class: 'chip', text: e.category }),
            e.status && h('span', { class: 'chip chip-status', text: e.status }),
            e.sample && h('span', { class: 'chip chip-sample', text: '예시 데이터' })),
          h('span', { class: 'card-idx', text: `${pad(i + 1)} / ${pad(events.length)}` })),
        h('time', { class: 'card-date', datetime: e.date, text: fmtLong(e._d) }),
        h('h2', { class: 'card-title', text: e.title || '(제목 없음)' })),
      body);
    scroller.addEventListener('scroll', () => updateFade(scroller), { passive: true });

    const card = h('article', { class: 'card' }, scroller);

    return h('section', {
      class: 'slide',
      id: e.id,
      'data-index': i,
      'aria-label': `${fmtLong(e._d)} ${e.title || ''}`,
    }, card);
  }

  // 카드 내용이 더 남아 있으면 위·아래 가장자리를 흐리게
  function updateFade(body) {
    const max = body.scrollHeight - body.clientHeight;
    body.classList.toggle('fade-top', body.scrollTop > 4);
    body.classList.toggle('fade-bottom', max - body.scrollTop > 4);
  }

  function buildTicks() {
    let prevYear = null;
    events.forEach((e, i) => {
      const y = e._d.getFullYear();
      const showYear = y !== prevYear;
      prevYear = y;
      ticksEl.append(h('li', { class: 'tick', style: { '--pos': e._pos } },
        h('button', {
          type: 'button',
          title: `${e.date} · ${e.title || ''}`,
          'aria-label': `${fmtLong(e._d)} ${e.title || ''}로 이동`,
          onclick: () => goTo(i),
        }),
        showYear && h('span', { class: 'tick-year', text: y })));
    });
  }

  // ── 연혁 드래그: 막대를 잡고 끌면 사건을 차례로 넘긴다 ──
  // PC는 세로 막대, 모바일은 가로 막대. 끌지 않고 누르기만 하면 가장 가까운 사건으로 이동.
  function indexAtPointer(ev) {
    const r = track.getBoundingClientRect();
    const f = mobileMq.matches ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
    return Math.round(Math.min(1, Math.max(0, f)) * (events.length - 1));
  }

  let drag = null;
  track.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !events.length) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false };
  });
  track.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;
      drag.moved = true;
      try { track.setPointerCapture(ev.pointerId); } catch (_) { /* 이미 끝난 포인터 */ }
      track.classList.add('is-dragging');
    }
    ev.preventDefault();
    const i = indexAtPointer(ev);
    if (i !== current) goTo(i, true);
  });
  function endDrag(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    track.classList.remove('is-dragging');
    if (track.hasPointerCapture(ev.pointerId)) track.releasePointerCapture(ev.pointerId);
    if (d.moved) {
      // 끌기를 마친 직후의 click은 무시
      const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
      track.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => track.removeEventListener('click', swallow, { capture: true }), 50);
    } else if (ev.type === 'pointerup' && !ev.target.closest('button')) {
      goTo(indexAtPointer(ev)); // 막대 빈 곳을 누름
    }
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  // ── 상태 ────────────────────────────────────────────────
  let current = -1;
  let slides = [];

  function setText(nodes, text) { nodes.forEach((n) => { n.textContent = text; }); }

  function restart(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // 애니메이션 재시작
    el.classList.add(cls);
  }

  function setActive(i) {
    if (i === current || !events[i]) return;
    current = i;
    const e = events[i];
    const d = e._d;

    track.style.setProperty('--pos', e._pos);
    ticksEl.querySelectorAll('.tick').forEach((t, k) => {
      t.classList.toggle('passed', k <= i);
      t.classList.toggle('current', k === i);
    });
    slides.forEach((s, k) => s.classList.toggle('is-active', k === i));
    const body = slides[i].querySelector('.card-scroll');
    if (body) updateFade(body);

    setText(dateEls.year, String(d.getFullYear()));
    setText(dateEls.day, `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`);
    setText(dateEls.week, `${WEEK[d.getDay()]}요일`);
    setText(dateEls.full, `${fmtDot(d)} (${WEEK[d.getDay()]})`);
    restart(markerDate, 'flip');
    restart(markerDot, 'ping');

    setText(counters, `${pad(i + 1)} / ${pad(events.length)}`);
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === events.length - 1;

    placeCrackTag();
    if (location.hash.slice(1) !== e.id) history.replaceState(null, '', '#' + encodeURIComponent(e.id));
  }

  function goTo(i, instant) {
    if (!slides.length) return;
    i = Math.max(0, Math.min(slides.length - 1, i));
    if (instant) {
      deck.style.scrollBehavior = 'auto';
      deck.scrollTop = slides[i].offsetTop;
      deck.style.scrollBehavior = '';
      setActive(i);
    } else {
      deck.scrollTo({ top: slides[i].offsetTop, behavior: 'smooth' });
    }
  }

  // 현재 카드 본문을 먼저 넘기고, 끝에 닿으면 다음 카드로
  function step(dir) {
    const body = slides[current] && slides[current].querySelector('.card-scroll');
    if (body) {
      const max = body.scrollHeight - body.clientHeight;
      const room = dir > 0 ? max - body.scrollTop : body.scrollTop;
      if (room > 4) {
        body.scrollBy({ top: dir * Math.max(80, body.clientHeight * 0.8), behavior: 'smooth' });
        return;
      }
    }
    goTo(current + dir);
  }

  // 화면 가운데를 지나는 카드를 현재 카드로 본다
  function syncFromScroll() {
    const mid = deck.scrollTop + deck.clientHeight / 2;
    let idx = 0;
    for (let k = 0; k < slides.length; k++) {
      if (slides[k].offsetTop <= mid) idx = k; else break;
    }
    setActive(idx);
    revealCrack();
  }

  // ── 세게 스크롤해야 다음 카드로 ───────────────────────────
  // 본문을 끝까지 읽은 뒤에도 같은 방향으로 계속 세게 굴리면(또는 끌면) 넘어간다.
  const PULL_WHEEL = 360;   // 본문 끝에서 더 굴려야 하는 양(px)
  const PULL_TOUCH = 110;   // 본문 끝에서 더 끌어야 하는 거리(px)
  const PULL_FREE = 50;     // 본문이 짧거나 본문 밖에서 끌 때
  const GESTURE_GAP = 260;  // 이 시간(ms) 동안 입력이 없으면 새 동작으로 본다

  const wheel = { t: 0, dir: 0, amount: 0, locked: false, timer: 0 };
  let touch = null;

  function activeBody() { return slides[current] ? slides[current].querySelector('.card-scroll') : null; }
  function overflows(body) { return !!body && body.scrollHeight - body.clientHeight > 1; }
  function room(body, dir) {
    const max = body.scrollHeight - body.clientHeight;
    return dir > 0 ? max - body.scrollTop : body.scrollTop;
  }
  function blockedAt(dir) { return (dir > 0 && current >= slides.length - 1) || (dir < 0 && current <= 0); }

  function showPull(dir, p) {
    const blocked = blockedAt(dir);
    const shown = blocked ? Math.min(p, 0.25) : Math.min(p, 1);
    const card = slides[current] && slides[current].querySelector('.card');
    if (card) {
      card.style.transition = 'none';
      card.style.transform = `translateY(${-dir * shown * 34}px)`;
    }
    pullHint.classList.toggle('is-up', dir < 0);
    pullHint.style.setProperty('--p', blocked ? 0 : shown);
    pullHint.querySelector('.pull-label').textContent = blocked
      ? (dir > 0 ? '마지막 사건입니다' : '첫 사건입니다')
      : (dir > 0 ? '조금 더 내리면 다음 사건' : '조금 더 올리면 이전 사건');
    pullHint.classList.toggle('is-visible', p > 0.06);
  }

  function releasePull() {
    slides.forEach((s) => {
      const c = s.querySelector('.card');
      if (c.style.transform) { c.style.transition = ''; c.style.transform = ''; }
    });
    pullHint.classList.remove('is-visible');
  }

  function commitPull(dir) {
    releasePull();
    if (!blockedAt(dir)) goTo(current + dir);
  }

  window.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey || !slides.length) return;
    const scale = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? deck.clientHeight : 1;
    const dy = ev.deltaY * scale;
    if (Math.abs(dy) < 0.5) return; // 가로 스크롤
    const dir = dy > 0 ? 1 : -1;
    const now = performance.now();
    if (now - wheel.t > GESTURE_GAP) { wheel.locked = false; wheel.amount = 0; }
    wheel.t = now;

    // 방금 넘어간 동작의 관성은 무시
    if (wheel.locked) { ev.preventDefault(); return; }

    const body = activeBody();
    const inBody = !!body && body.contains(ev.target) && overflows(body);
    if (inBody && room(body, dir) > 1) {
      if (wheel.amount) { wheel.amount = 0; releasePull(); }
      return; // 본문 스크롤은 브라우저에 맡김
    }
    ev.preventDefault();

    // 본문 밖이거나 본문이 짧으면 한 번에 넘김
    if (!inBody) {
      wheel.locked = true;
      commitPull(dir);
      return;
    }

    if (dir !== wheel.dir) wheel.amount = 0;
    wheel.dir = dir;
    wheel.amount += Math.abs(dy);
    showPull(dir, wheel.amount / PULL_WHEEL);
    clearTimeout(wheel.timer);
    if (wheel.amount >= PULL_WHEEL && !blockedAt(dir)) {
      wheel.locked = true;
      wheel.amount = 0;
      commitPull(dir);
    } else {
      wheel.timer = setTimeout(() => { wheel.amount = 0; releasePull(); }, GESTURE_GAP);
    }
  }, { passive: false });

  deck.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1) { touch = null; return; }
    const y = ev.touches[0].clientY;
    const body = activeBody();
    touch = {
      lastY: y,
      lastT: performance.now(),
      v: 0,
      inBody: !!body && body.contains(ev.target) && overflows(body),
      pull: 0,
      dir: 0,
    };
  }, { passive: true });

  deck.addEventListener('touchmove', (ev) => {
    if (!touch || ev.touches.length !== 1) return;
    const y = ev.touches[0].clientY;
    const now = performance.now();
    const dy = touch.lastY - y; // +: 위로 밀어 올림 = 아래로 내리기
    touch.v = dy / Math.max(1, now - touch.lastT);
    touch.lastY = y;
    touch.lastT = now;
    if (!dy) return;
    const dir = dy > 0 ? 1 : -1;
    const body = activeBody();
    if (touch.inBody && touch.pull === 0 && room(body, dir) > 1) return; // 본문 스크롤

    if (touch.dir && dir !== touch.dir) {
      touch.pull = Math.max(0, touch.pull - Math.abs(dy));
      if (touch.pull === 0) touch.dir = 0;
    } else {
      touch.dir = dir;
      touch.pull += Math.abs(dy);
    }
    if (ev.cancelable) ev.preventDefault();
    if (touch.dir) showPull(touch.dir, touch.pull / (touch.inBody ? PULL_TOUCH : PULL_FREE));
    else releasePull();
  }, { passive: false });

  function endTouch() {
    if (!touch) return;
    const need = touch.inBody ? PULL_TOUCH : PULL_FREE;
    const flick = touch.dir && Math.sign(touch.v) === touch.dir && Math.abs(touch.v) > 0.6 && touch.pull > need * 0.35;
    if (touch.dir && (touch.pull >= need || flick)) commitPull(touch.dir);
    else releasePull();
    touch = null;
  }
  deck.addEventListener('touchend', endTouch);
  deck.addEventListener('touchcancel', () => { touch = null; releasePull(); });

  // ── 지지율 균열 그래프 ───────────────────────────────────
  // 시계 방향으로 90도 돌린 꺾은선: 위→아래가 시간, 왼쪽→오른쪽이 긍정률.
  const approval = (() => {
    const a = window.GOVLOG_APPROVAL;
    if (!a || !Array.isArray(a.points)) return null;
    const pts = a.points
      .map(([d, v, label]) => ({ d: parseDate(d), v: +v, label: label || d }))
      .filter((p) => p.d && Number.isFinite(p.v))
      .sort((x, y) => x.d - y.d);
    return pts.length ? { ...a, pts, min: +a.min || 30, max: +a.max || 70 } : null;
  })();


  function rng(seed) { // 매번 같은 모양이 나오도록 고정 난수
    let t = seed >>> 0;
    return () => {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function approvalAt(t) {
    const p = approval.pts;
    if (t <= p[0].d.getTime()) return p[0].v;
    if (t >= p[p.length - 1].d.getTime()) return p[p.length - 1].v;
    let k = 0;
    while (p[k + 1].d.getTime() < t) k++;
    const a = p[k].d.getTime(), b = p[k + 1].d.getTime();
    return p[k].v + (p[k + 1].v - p[k].v) * ((t - a) / (b - a || 1));
  }

  function nearestPoll(t) {
    return approval.pts.reduce((best, p) =>
      Math.abs(p.d.getTime() - t) < Math.abs(best.d.getTime() - t) ? p : best);
  }

  // 중심선을 따라 폭이 바뀌는 다각형(갈라진 틈)
  function ribbon(line) {
    const L = [], R = [];
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      let nx = -(b.y - a.y), ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len; ny /= len;
      const w = p.w / 2;
      L.push(`${(p.x + nx * w).toFixed(1)},${(p.y + ny * w).toFixed(1)}`);
      R.push(`${(p.x - nx * w).toFixed(1)},${(p.y - ny * w).toFixed(1)}`);
    });
    return `M${L.join('L')}L${R.reverse().join('L')}Z`;
  }
  const polyline = (line) => 'M' + line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L');

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.append(el);
    return el;
  }

  // 균열 그래프 방향
  //   PC   : 세로 띠 — 위→아래가 시간, 왼쪽→오른쪽이 지지율 (시계 방향으로 90도 돌린 그래프)
  //   모바일: 가로 띠 — 왼쪽→오른쪽이 시간, 아래→위가 지지율
  // 내부 계산은 u(시간 방향)·w(지지율 방향) 좌표로 하고, 마지막에 화면 좌표로 옮긴다.
  const crackView = { geo: null };

  function measureCrack() {
    if (!crackEl.offsetWidth) return null;
    const horizontal = mobileMq.matches;
    const tr = track.getBoundingClientRect();
    const cr = crackEl.getBoundingClientRect();
    if (horizontal) {
      const left = tr.left - cr.left;
      return { horizontal, W: cr.width, H: cr.height, L: cr.height, us: events.map((e) => left + e._pos * tr.width) };
    }
    const top = tr.top - cr.top;
    return { horizontal, W: cr.width, H: cr.height, L: cr.width, us: events.map((e) => top + e._pos * tr.height) };
  }

  function buildCrack() {
    crackView.geo = null;
    crackAxis.replaceChildren();
    crackLines.replaceChildren();
    const m = approval && events.length ? measureCrack() : null;
    crackEl.classList.toggle('is-empty', !m);
    if (!m) return;
    crackEl.classList.toggle('is-h', m.horizontal);

    const { horizontal, L, us } = m;
    const toXY = horizontal ? (u, w) => ({ x: u, y: L - w }) : (u, w) => ({ x: w, y: u });
    const u0 = us[0];
    const u1 = us[us.length - 1];
    const PAD = horizontal ? 10 : 16;
    const { min, max } = approval;
    const wOf = (v) => PAD + ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (L - PAD * 2);
    const evT = events.map((e) => e._d.getTime());
    const uOfTime = (t) => {
      const n = evT.length;
      if (n === 1 || t <= evT[0]) return us[0];
      if (t >= evT[n - 1]) return us[n - 1];
      let k = 0;
      while (evT[k + 1] < t) k++;
      const f = (t - evT[k]) / (evT[k + 1] - evT[k] || 1);
      return us[k] + (us[k + 1] - us[k]) * f;
    };
    const scale = horizontal ? 0.75 : 1;
    const widthOf = (v) => (1 + ((max - Math.min(max, v)) / (max - min)) * 4.2) * scale; // 지지율이 낮을수록 벌어짐

    // 축: 지지율 눈금
    const ax = crackAxis;
    for (let v = Math.floor(min / 10) * 10 + 10; v < max; v += 10) {
      const a = toXY(u0 - (horizontal ? 6 : 14), wOf(v));
      const b = toXY(u1 + 10, wOf(v));
      svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, ax);
      const t = horizontal ? { x: a.x - 9, y: a.y + 3.5 } : { x: a.x, y: a.y - 6 };
      svgEl('text', t, ax).textContent = v;
    }
    if (!horizontal) { // 모바일은 자리가 없어 수치 옆 설명으로 대신함
      svgEl('text', { x: 8, y: u0 - 40, class: 'axis-title' }, ax).textContent = '지지율(%) →';
      svgEl('text', { x: 8, y: u1 + 30, class: 'axis-title' }, ax).textContent = `출처: ${approval.source}`;
    }

    // 중심선 꼭짓점: 사건 시점(보간값) + 조사 시점
    const t0 = evT[0], t1 = evT[evT.length - 1];
    const nodes = [
      ...events.map((e, i) => ({ t: evT[i], v: approvalAt(evT[i]), ev: i })),
      ...approval.pts.filter((p) => p.d.getTime() > t0 && p.d.getTime() < t1).map((p) => ({ t: p.d.getTime(), v: p.v })),
    ].sort((a, b) => a.t - b.t || (a.ev != null ? -1 : 1));
    nodes.forEach((n) => { n.u = uOfTime(n.t); n.w = wOf(n.v); });

    // 들쭉날쭉한 균열 중심선
    const rand = rng(20250604);
    const main = [];
    nodes.forEach((n, k) => {
      if (k > 0) {
        const p = nodes[k - 1];
        const dist = Math.hypot(n.u - p.u, n.w - p.w);
        const steps = Math.max(1, Math.round(dist / 6));
        for (let s = 1; s < steps; s++) {
          const f = s / steps;
          const amp = Math.min(1.6 * scale, dist / 6); // 옆으로 흔들리는 폭
          main.push({
            u: p.u + (n.u - p.u) * f + (rand() - 0.5) * 1.2,
            w: p.w + (n.w - p.w) * f + (rand() - 0.5) * amp * 2,
            width: widthOf(p.v + (n.v - p.v) * f) * (0.75 + rand() * 0.5),
          });
        }
      }
      main.push({ u: n.u, w: n.w, width: widthOf(n.v) * (0.85 + rand() * 0.3), ev: n.ev });
    });
    if (main.length) { main[0].width = 0.4; main[main.length - 1].width = 0.4; }

    // 갈래 균열: 일부 사건 지점에서만 짧게, 시간 방향(아래·오른쪽)으로 거의 나란히 뻗음
    const branches = [];
    function branch(from, side, len, w0) {
      const pts = [{ u: from.u, w: from.w, width: w0 }];
      let u = from.u, w = from.w;
      let ang = Math.PI / 2 - side * (0.12 + rand() * 0.22); // 시간축에서 7~20도만 벌어짐
      const steps = 3 + Math.floor(rand() * 2);
      for (let s = 1; s <= steps; s++) {
        ang += (rand() - 0.5) * 0.25;
        const seg = len / steps;
        w = Math.min(L - 3, Math.max(3, w + Math.cos(ang) * seg));
        u += Math.sin(ang) * seg;
        pts.push({ u, w, width: w0 * (1 - s / steps) + 0.12 });
      }
      branches.push(pts);
    }
    const reach = horizontal ? 0.6 : 1;
    main.forEach((p) => {
      if (p.ev != null && rand() < 0.55) {
        branch(p, rand() < 0.5 ? 1 : -1, (8 + rand() * 12) * reach, Math.min(1.4, p.width * 0.5));
      }
    });

    const toScreen = (line) => line.map((p) => ({ ...toXY(p.u, p.w), w: p.width }));
    const mainXY = toScreen(main);
    svgEl('path', { d: polyline(mainXY), class: 'crack-shadow' }, crackLines);
    branches.forEach((b) => svgEl('path', { d: ribbon(toScreen(b)), class: 'crack-fill' }, crackLines));
    svgEl('path', { d: ribbon(mainXY), class: 'crack-fill' }, crackLines);
    svgEl('path', { d: polyline(mainXY), class: 'crack-lip' }, crackLines);

    crackView.geo = {
      horizontal,
      W: m.W,
      H: m.H,
      us,
      pts: events.map((e, i) => { const n = nodes.find((x) => x.ev === i); return toXY(n.u, n.w); }),
    };
    revealCrack();
    placeCrackTag();
  }

  // 스크롤한 만큼 균열이 시간 방향으로 번져 나간다
  function revealCrack() {
    const g = crackView.geo;
    if (!g || !slides.length) return;
    const h = slides[0].offsetHeight || 1;
    const f = Math.min(slides.length - 1, Math.max(0, deck.scrollTop / h));
    const k = Math.floor(f);
    const u = k >= g.us.length - 1 ? g.us[g.us.length - 1] : g.us[k] + (g.us[k + 1] - g.us[k]) * (f - k);
    crackLines.style.setProperty('--reveal', `${u + 4}px`);
  }

  function placeCrackTag() {
    const g = crackView.geo;
    if (!g || current < 0) return;
    const poll = nearestPoll(events[current]._d.getTime());
    crackTag.querySelector('b').textContent = `${poll.v}%`;
    crackTag.querySelector('small').textContent = g.horizontal ? `지지율 · ${approval.source} ${poll.label}` : `${approval.source} ${poll.label}`;
    const { x, y } = g.pts[current];
    // 넓은 쪽에 붙임
    crackTag.classList.toggle('on-left', g.horizontal ? x > g.W * 0.7 : x > g.W / 2);
    crackTag.classList.toggle('is-low', g.horizontal && y > g.H / 2); // 띠 아래쪽이면 글자를 점 위로
    crackTag.style.left = `${x}px`;
    crackTag.style.top = `${y}px`;
  }

  function indexFromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    return id ? events.findIndex((e) => e.id === id) : -1;
  }

  // ── 초기화 ──────────────────────────────────────────────
  if (!events.length) {
    rail.classList.add('is-empty');
    setText(counters, '00 / 00');
    prevBtn.disabled = nextBtn.disabled = true;
    setText(dateEls.full, '—');
    deck.append(h('section', { class: 'slide empty is-active' },
      h('article', { class: 'card' },
        h('h2', { class: 'card-title', text: '아직 등록된 사건이 없습니다' }),
        h('p', { class: 'card-summary' }, h('code', { text: 'data/events.js' }), '에 항목을 추가하면 여기에 카드가 나타납니다.'))));
    return;
  }

  const frag = document.createDocumentFragment();
  events.forEach((e, i) => frag.append(buildCard(e, i)));
  deck.append(frag);
  slides = Array.from(deck.children);
  buildTicks();

  let ticking = false;
  deck.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; syncFromScroll(); });
  }, { passive: true });
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    goTo(current, true); // 카드 높이가 바뀌어도 현재 카드에 맞춤
    const body = activeBody();
    if (body) updateFade(body);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(buildCrack, 120);
  });

  prevBtn.addEventListener('click', () => goTo(current - 1));
  nextBtn.addEventListener('click', () => goTo(current + 1));
  document.getElementById('brand').addEventListener('click', (ev) => {
    ev.preventDefault();
    goTo(0);
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable]')) return;
    const stepKeys = { ArrowDown: 1, PageDown: 1, ' ': ev.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 };
    const jumpKeys = { j: 1, k: -1 };
    if (ev.key in stepKeys) { ev.preventDefault(); step(stepKeys[ev.key]); }
    else if (ev.key in jumpKeys) { ev.preventDefault(); goTo(current + jumpKeys[ev.key]); }
    else if (ev.key === 'Home') { ev.preventDefault(); goTo(0); }
    else if (ev.key === 'End') { ev.preventDefault(); goTo(slides.length - 1); }
  });

  window.addEventListener('hashchange', () => {
    const i = indexFromHash();
    if (i >= 0 && i !== current) goTo(i);
  });

  const start = indexFromHash();
  goTo(start >= 0 ? start : 0, true);
  buildCrack();
  if (document.fonts) document.fonts.ready.then(buildCrack);
  deck.focus({ preventScroll: true });
})();
