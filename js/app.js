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
  const railDate = document.getElementById('railDate');
  const markerDot = document.querySelector('.marker-dot');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const counters = document.querySelectorAll('[data-counter]');
  const dateEls = { full: document.querySelectorAll('[data-date="full"]') };
  const pullHint = document.getElementById('pullHint');
  const graphEl = document.getElementById('graph');
  const graphAxis = document.getElementById('graphAxis');
  const graphLines = document.getElementById('graphLines');
  const graphTag = document.getElementById('graphTag');
  const graphDrop = document.getElementById('graphDrop');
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
      ticksEl.append(h('li', { class: 'tick', style: { '--pos': pos[i] } },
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
  // PC·모바일 모두 위쪽 가로 막대. 끌지 않고 누르기만 하면 가장 가까운 사건으로 이동.
  // 점 간격이 고르지 않으므로 지금 화면에 놓인 위치에서 가장 가까운 사건을 고른다.
  // 끄는 동안에는 배치를 멈춰 두어(손가락 아래 점이 움직이지 않게) 놓은 뒤에 다시 배치한다.
  function indexAtPointer(ev) {
    const r = track.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
    let best = 0;
    pos.forEach((p, k) => { if (Math.abs(p - f) < Math.abs(pos[best] - f)) best = k; });
    return best;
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
      if (layoutPending) relayout(true);
    } else if (ev.type === 'pointerup' && !ev.target.closest('button')) {
      goTo(indexAtPointer(ev)); // 막대 빈 곳을 누름
    }
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  // ── 상태 ────────────────────────────────────────────────
  let current = -1;
  let ready = false; // 첫 화면은 배치 애니메이션 없이
  let slides = [];

  // ── 연혁 배치: 현재 사건에 가까울수록 느슨하게, 멀수록 촘촘하게 ──
  // 이웃한 두 사건 사이 간격마다 비중을 매긴다: 현재 사건에서 몇 번째 떨어진 간격인지(순서 거리)로 정한다.
  // 날짜 거리로 정하면 날짜가 몰린 구간과 듬성한 구간에서 한 칸 이동할 때의 변화량이 크게 들쭉날쭉해지므로
  // 순서 거리를 쓴다 → 어느 점에서든 한 칸 옮기면 '렌즈'가 정확히 한 간격만큼 미끄러져 변화량이 고르다.
  const LENS = 3;           // 종 모양 렌즈의 폭(간격 수). 이만큼 떨어지면 비중이 1/e
  const MIN_GAP = 0.16;     // 아주 먼 간격의 최소 비중 (가장 가까운 간격은 약 1 + MIN_GAP)
  // 현재 점의 자리를 '순서대로 고르게 놓았을 때의 자리' 쪽으로 이만큼 당긴다(0~1).
  // 렌즈가 막대 끝에서 잘리면 현재 점이 가운데서는 거의 안 움직이고 끝에서는 크게 튀는데, 이를 고르게 한다.
  const ANCHOR = 0.75;
  const LAYOUT_MS = 520;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let pos = events.map((e, i) => (events.length > 1 ? i / (events.length - 1) : 0.5)); // 화면에 놓인 위치(0~1)
  let layoutAnim = 0;
  let layoutPending = false;

  function layoutFor(ci) {
    const n = events.length;
    if (n < 2) return [0.5];
    const w = [];
    for (let k = 0; k < n - 1; k++) {
      const d = (k + 0.5 - ci) / LENS; // 간격 k 의 가운데와 현재 사건 사이 순서 거리
      w.push(MIN_GAP + Math.exp(-d * d));
    }
    // 현재 점 왼쪽·오른쪽 간격을 따로 맞춰 현재 점이 정한 자리(at)에 오게 한다
    const left = w.slice(0, ci), right = w.slice(ci);
    const sumL = left.reduce((a, b) => a + b, 0);
    const sumR = right.reduce((a, b) => a + b, 0);
    const at = ANCHOR * (ci / (n - 1)) + (1 - ANCHOR) * (sumL / (sumL + sumR));
    const out = [0];
    left.forEach((x) => out.push(out[out.length - 1] + (x / sumL) * at));
    right.forEach((x) => out.push(out[out.length - 1] + (x / sumR) * (1 - at)));
    out[n - 1] = 1;
    return out;
  }

  // 현재 배치(pos)대로 점·표시·그래프를 다시 그림
  function renderLayout() {
    Array.from(ticksEl.children).forEach((t, k) => t.style.setProperty('--pos', pos[k].toFixed(5)));
    track.style.setProperty('--pos', current >= 0 ? pos[current].toFixed(5) : 0);
    buildGraph();
    thinTicks();
  }

  // 새 현재 사건에 맞춰 배치를 옮김 (부드럽게 이동)
  function relayout(animate) {
    if (current < 0) return;
    layoutPending = false;
    const target = layoutFor(current);
    cancelAnimationFrame(layoutAnim);
    if (!animate || reduceMotion.matches) { pos = target; renderLayout(); return; }
    const from = pos.slice();
    const t0 = performance.now();
    const frame = (now) => {
      const f = Math.min(1, (now - t0) / LAYOUT_MS);
      const e = 1 - Math.pow(1 - f, 3);
      pos = from.map((p, k) => p + (target[k] - p) * e);
      renderLayout();
      if (f < 1) layoutAnim = requestAnimationFrame(frame);
    };
    layoutAnim = requestAnimationFrame(frame);
  }

  // 점끼리 겹치면 현재 사건에서 가까운 점부터 남기고 겹치는 점은 그리지 않는다.
  // 연도 숫자는 서로 겹치지 않게 옆으로 비키고, 그래도 자리가 없으면 숨긴다.
  function thinTicks() {
    const W = track.clientWidth;
    const ticks = Array.from(ticksEl.children);
    const n = ticks.length;
    if (!W || !n) return;
    const x = pos.map((p) => p * W);
    const btn = ticks[0].querySelector('button');
    const gap = btn.offsetWidth + 4;
    const c = Math.max(0, current);
    const keep = new Array(n).fill(false);
    keep[c] = true;
    [1, -1].forEach((dir) => {
      const end = dir > 0 ? n - 1 : 0;
      if (end === c) return;
      let last = c;
      for (let k = c + dir; k !== end + dir; k += dir) {
        if (Math.abs(x[k] - x[last]) >= gap) { keep[k] = true; last = k; }
      }
      // 맨 끝 점은 남긴다: 바로 앞에 남긴 점과 겹치면 그 점 대신
      if (!keep[end] && last !== c) { keep[last] = false; keep[end] = true; }
    });
    ticks.forEach((t, k) => {
      t.classList.toggle('dot-hidden', !keep[k]);
      t.querySelector('button').tabIndex = keep[k] ? 0 : -1;
    });

    // 연도: 막대 위·아래 줄마다 왼쪽부터 차례로 놓고, 앞 연도와 겹치면 오른쪽으로 비킴
    const lanes = { true: -Infinity, false: -Infinity };
    ticks.forEach((t, k) => {
      const el = t.querySelector('.tick-year');
      if (!el) return;
      const w = el.offsetWidth;
      const below = t.classList.contains('year-below');
      const natural = k === 0 ? x[k] - 3 : x[k] - w / 2;
      const left = Math.max(natural, lanes[below] + 8);
      const shift = left - natural;
      const hide = shift > w * 0.75 || left + w > W + 24;
      t.classList.toggle('year-hidden', hide);
      el.style.setProperty('--shift', `${hide ? 0 : shift.toFixed(1)}px`);
      if (!hide) lanes[below] = left + w;
    });
  }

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

    ticksEl.querySelectorAll('.tick').forEach((t, k) => {
      t.classList.toggle('passed', k <= i);
      t.classList.toggle('current', k === i);
    });
    slides.forEach((s, k) => s.classList.toggle('is-active', k === i));
    const body = slides[i].querySelector('.card-scroll');
    if (body) updateFade(body);

    setText(dateEls.full, `${fmtDot(d)} (${WEEK[d.getDay()]})`);
    restart(railDate, 'flip');
    restart(markerDot, 'ping');

    setText(counters, `${pad(i + 1)} / ${pad(events.length)}`);
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === events.length - 1;

    if (drag && drag.moved) { // 끄는 중에는 배치를 그대로 두고 표시만 옮김
      layoutPending = true;
      track.style.setProperty('--pos', pos[i].toFixed(5));
      thinTicks();
      placeGraphTag();
    } else {
      relayout(ready);
    }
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
    revealGraph();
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

  // ── 지지율 그래프 ───────────────────────────────────────
  // 연혁 막대 뒤에 깔리는 꺾은선: 왼쪽→오른쪽이 시간(연혁 점 위치), 아래→위가 긍정률.
  // 연혁 막대가 50% 기준선 높이에 놓여, 선이 막대 아래로 내려가면 과반 아래.
  const approval = (() => {
    const a = window.GOVLOG_APPROVAL;
    if (!a || !Array.isArray(a.points)) return null;
    const pts = a.points
      .map(([d, v, label]) => ({ d: parseDate(d), v: +v, label: label || d }))
      .filter((p) => p.d && Number.isFinite(p.v))
      .sort((x, y) => x.d - y.d);
    if (!pts.length) return null;
    const min = +a.min || 30, max = +a.max || 70;
    const ref = Math.min(max, Math.max(min, a.ref != null ? +a.ref : 50));
    return { ...a, pts, min, max, ref };
  })();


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

  const polyline = (line) => 'M' + line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L');

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
    if (parent) parent.append(el);
    return el;
  }

  // 내부 계산은 u(시간 방향 = x)·w(지지율 방향, 아래에서 위) 좌표로 하고, 화면 좌표로 옮긴다.
  const graphView = { geo: null };

  function measureGraph() {
    if (!graphEl.offsetWidth) return null;
    const tr = track.getBoundingClientRect();
    const cr = graphEl.getBoundingClientRect();
    const left = tr.left - cr.left;
    return {
      W: cr.width,
      H: cr.height,
      left,
      right: left + tr.width,
      trackTop: tr.top - cr.top,
      trackH: tr.height,
      us: pos.map((p) => left + p * tr.width),
    };
  }

  function buildGraph() {
    graphView.geo = null;
    graphAxis.replaceChildren();
    graphLines.replaceChildren();
    const m = approval && events.length ? measureGraph() : null;
    graphEl.classList.toggle('is-empty', !m);
    if (!m) return;

    const { W, H, us } = m;
    const L = H;
    const toXY = (u, w) => ({ x: u, y: L - w });
    const u0 = us[0];
    const u1 = us[us.length - 1];
    const PAD = 10;
    const { min, max, ref } = approval;
    const wOf = (v) => PAD + ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (L - PAD * 2);
    const yOf = (v) => L - wOf(v);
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
    // 연혁 막대를 50% 기준선 높이에 맞춤
    const lineY = yOf(ref);
    track.style.setProperty('--line-y', `${(((lineY - m.trackTop) / m.trackH) * 100).toFixed(2)}%`);

    // 축: 기준선 아래(과반 미만) 영역을 아주 옅게, 10% 간격 눈금
    const ax = graphAxis;
    svgEl('rect', { x: m.left - 6, y: lineY, width: m.right - m.left + 12, height: Math.max(0, yOf(min) + PAD - lineY), class: 'axis-band' }, ax);
    for (let v = Math.ceil(min / 10) * 10; v <= max; v += 10) {
      const y = yOf(v);
      if (y < 6 || y > H - 4) continue;
      if (v !== ref) svgEl('line', { x1: m.left - 4, y1: y, x2: m.right + 6, y2: y }, ax);
      svgEl('text', { x: m.left - 9, y: y + 3.5, class: v === ref ? 'axis-ref' : null }, ax).textContent = v;
    }

    // 꺾은선 꼭짓점: 사건 시점(보간값) + 조사 시점
    const t0 = evT[0], t1 = evT[evT.length - 1];
    const nodes = [
      ...events.map((e, i) => ({ t: evT[i], v: approvalAt(evT[i]), ev: i })),
      ...approval.pts.filter((p) => p.d.getTime() > t0 && p.d.getTime() < t1).map((p) => ({ t: p.d.getTime(), v: p.v })),
    ].sort((a, b) => a.t - b.t || (a.ev != null ? -1 : 1));
    nodes.forEach((n) => { n.u = uOfTime(n.t); n.w = wOf(n.v); });

    // 꺾은선 + 아래쪽 옅은 면
    const line = nodes.map((n) => toXY(n.u, n.w));
    const bottom = H.toFixed(1);
    const defs = svgEl('defs', {}, graphLines);
    const grad = svgEl('linearGradient', { id: 'graphGrad', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svgEl('stop', { offset: 0, class: 'graph-grad-top' }, grad);
    svgEl('stop', { offset: 1, class: 'graph-grad-end' }, grad);
    svgEl('path', {
      d: `${polyline(line)}L${line[line.length - 1].x.toFixed(1)},${bottom}L${line[0].x.toFixed(1)},${bottom}Z`,
      class: 'graph-area',
      fill: 'url(#graphGrad)',
    }, graphLines);
    svgEl('path', { d: polyline(line), class: 'graph-line' }, graphLines);

    const pts = events.map((e, i) => { const n = nodes.find((x) => x.ev === i); return toXY(n.u, n.w); });

    // 연도 표기는 그래프 선이 지나가지 않는 쪽(막대 위·아래)에 둔다
    ticksEl.querySelectorAll('.tick').forEach((t, i) => {
      t.classList.toggle('year-below', !!t.querySelector('.tick-year') && pts[i].y < lineY);
    });

    graphView.geo = { W, H, us, lineY, pts, line };
    revealGraph();
    placeGraphTag();
  }

  // 스크롤한 만큼 그래프가 시간 방향으로 그려져 나간다
  function revealGraph() {
    const g = graphView.geo;
    if (!g || !slides.length) return;
    const h = slides[0].offsetHeight || 1;
    const f = Math.min(slides.length - 1, Math.max(0, deck.scrollTop / h));
    const k = Math.floor(f);
    const u = k >= g.us.length - 1 ? g.us[g.us.length - 1] : g.us[k] + (g.us[k + 1] - g.us[k]) * (f - k);
    graphLines.style.setProperty('--reveal', `${u + 4}px`);
  }

  // 화면 x 위치에서 그래프 선의 y
  function graphYAt(g, x) {
    let best = g.line[0];
    for (const p of g.line) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
    return best.y;
  }

  // 현재 사건의 지지율 표시: 그래프 위 점 + 연혁 점까지 이어지는 점선 + 수치
  function placeGraphTag() {
    const g = graphView.geo;
    if (!g || current < 0) return;
    const poll = nearestPoll(events[current]._d.getTime());
    graphTag.querySelector('b').textContent = `${poll.v}%`;
    graphTag.querySelector('small').textContent = `지지율 · ${approval.source} ${poll.label}`;
    const { x, y } = g.pts[current];
    graphTag.style.left = `${x}px`;
    graphTag.style.top = `${y}px`;

    // 글자 자리: 오른쪽(아직 그려지지 않은 미래 쪽)은 선이 없어 깨끗하므로 우선 오른쪽.
    // 자리가 없으면 왼쪽에 두되, 지나온 선이 위에서 오면 점 아래로, 아래에서 오면 점 위로 비킨다.
    const TOP = -15, BH = 28, GAP = 11, OFF = 12;
    const tw = Math.max(...Array.from(graphTag.children, (c) => c.offsetWidth));
    const onLeft = x + OFF + tw > g.W - 4;
    graphTag.classList.toggle('on-left', onLeft);
    let T = y + TOP;
    if (onLeft) {
      const yl = graphYAt(g, x - OFF - tw / 2);
      T = yl < y ? y + 6 : y - 6 - BH;
    }
    // 연혁 막대·점을 덮지 않게: 막대 근처면 막대 바깥으로 비켜 놓는다
    if (T < g.lineY + GAP && T + BH > g.lineY - GAP) T = y <= g.lineY ? g.lineY - GAP - BH : g.lineY + GAP;
    T = Math.min(g.H - 2 - BH, Math.max(2, T));
    graphTag.style.setProperty('--dy', `${(T - (y + TOP)).toFixed(1)}px`);

    graphDrop.style.left = `${x}px`;
    graphDrop.style.top = `${Math.min(y, g.lineY)}px`;
    graphDrop.style.height = `${Math.abs(y - g.lineY)}px`;
    graphDrop.style.opacity = Math.abs(y - g.lineY) > 8 ? 1 : 0;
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
    resizeTimer = setTimeout(renderLayout, 120);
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
  renderLayout();
  ready = true;
  if (document.fonts) document.fonts.ready.then(renderLayout);
  deck.focus({ preventScroll: true });
})();
