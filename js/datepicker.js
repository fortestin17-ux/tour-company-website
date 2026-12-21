/* =========================================================================
   SAMPLE TOURS – date & time picker

   Native <input type=date|time> pickers are drawn by the browser in the
   *device* language, not the language chosen on the site. This replaces
   them with a picker rendered through Intl in the site language.

   Usage: <input type="date" name="x" [required] [data-empty="i18nKey"]>
   DatePicker.upgrade(root) turns every date/time input into a hidden input
   (same name, ISO value "YYYY-MM-DD" / "HH:MM") + a button that opens the
   picker. Change the value with DatePicker.set(input, value).
   ========================================================================= */
window.DatePicker = (function () {
  'use strict';
  let langFn = () => 'en';
  let tFn = (k) => k;
  const INTL = { en: 'en-AU', ko: 'ko-KR', vi: 'vi-VN', ja: 'ja-JP', zh: 'zh-CN', yue: 'zh-HK', th: 'th-TH-u-ca-gregory', id: 'id-ID', ms: 'ms-MY', pt: 'pt-BR', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ar: 'ar-u-nu-latn' };
  const FIRST_DAY = { en: 1, ko: 0, vi: 1, ja: 0, zh: 1, yue: 0, th: 0, id: 0, ms: 1, pt: 0, es: 1, fr: 1, de: 1, ar: 6 };
  const intl = (lang) => INTL[lang || langFn()] || 'en-AU';

  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

  function formatDate(iso, opts) {
    const d = parseISO(iso);
    if (!d) return iso || '';
    return new Intl.DateTimeFormat(intl(), opts || { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }).format(d);
  }
  function formatTime(hhmm) {
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
    if (!m) return hhmm || '';
    return new Intl.DateTimeFormat(intl(), { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, +m[1], +m[2]));
  }

  const inputs = new Set();
  let pop = null, cur = null, view = null;

  function display(input) {
    const btn = input._pkBtn;
    const v = input.value;
    const empty = !v;
    btn.classList.toggle('empty', empty);
    btn.textContent = empty
      ? (input.dataset.empty ? tFn(input.dataset.empty) : '—')
      : (input.dataset.pk === 'time' ? formatTime(v) : formatDate(v, { year: 'numeric', month: 'short', day: 'numeric' }));
  }

  function upgrade(root) {
    (root || document).querySelectorAll('input[type=date], input[type=time]').forEach((input) => {
      const kind = input.type;
      input.type = 'hidden';
      input.dataset.pk = kind;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pk-btn';
      btn.setAttribute('aria-haspopup', 'dialog');
      input.after(btn);
      input._pkBtn = btn;
      btn.addEventListener('click', (e) => { e.preventDefault(); if (cur === input) close(); else open(input); });
      inputs.add(input);
      display(input);
    });
  }

  function set(input, value, silent) {
    input.value = value || '';
    display(input);
    if (!silent) input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* ---------- popover ---------- */
  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'pk-pop';
    pop.setAttribute('role', 'dialog');
    pop.hidden = true;
    document.body.appendChild(pop);
    pop.addEventListener('mousedown', (e) => e.preventDefault());
    pop.addEventListener('click', onPopClick);
    document.addEventListener('mousedown', (e) => { if (cur && !pop.contains(e.target) && e.target !== cur._pkBtn) close(); });
    document.addEventListener('touchstart', (e) => { if (cur && !pop.contains(e.target) && e.target !== cur._pkBtn) close(); }, { passive: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) { const b = cur._pkBtn; close(); b.focus(); } });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true, capture: true });
    return pop;
  }

  function open(input) {
    ensurePop();
    cur = input;
    const d = parseISO(input.value) || parseISO(input.min) || new Date();
    view = { y: d.getFullYear(), m: d.getMonth() };
    render();
    pop.hidden = false;
    input._pkBtn.setAttribute('aria-expanded', 'true');
    place();
    const focusEl = pop.querySelector('.on') || pop.querySelector('button:not([disabled])');
    if (focusEl) focusEl.focus({ preventScroll: true });
  }
  function close() {
    if (!pop || !cur) return;
    cur._pkBtn.setAttribute('aria-expanded', 'false');
    pop.hidden = true;
    cur = null;
  }

  function place() {
    if (!cur || !pop || pop.hidden) return;
    const anchor = cur._pkBtn.closest('.fld') || cur._pkBtn;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let left = document.documentElement.dir === 'rtl' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, vw - w - 8));
    let top = r.bottom + 6;
    if (top + h > vh - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    top = Math.max(8, Math.min(top, vh - h - 8));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function render() {
    pop.dir = document.documentElement.dir || 'ltr';
    pop.setAttribute('aria-label', tFn(cur.dataset.pk === 'time' ? 'time' : 'date'));
    pop.className = 'pk-pop ' + (cur.dataset.pk === 'time' ? 'pk-time' : 'pk-date');
    pop.innerHTML = cur.dataset.pk === 'time' ? renderTime() : renderDate();
  }

  function renderDate() {
    const loc = intl();
    const lang = langFn();
    const first = FIRST_DAY[lang] ?? 1;
    const min = parseISO(cur.min), max = parseISO(cur.max);
    const sel = cur.value;
    const todayISO = isoOf(new Date());
    const title = new Intl.DateTimeFormat(loc, { year: 'numeric', month: 'long' }).format(new Date(view.y, view.m, 1));
    const wdFmt = new Intl.DateTimeFormat(loc, { weekday: 'short' });
    const heads = [];
    for (let i = 0; i < 7; i++) { const wd = (first + i) % 7; heads.push(wdFmt.format(new Date(2023, 0, 1 + wd))); } // 2023-01-01 is a Sunday
    if (heads.some((h) => h.length > 4)) { // e.g. Arabic full names – fall back to the narrow form so columns don't collide
      const nFmt = new Intl.DateTimeFormat(loc, { weekday: 'narrow' });
      heads.forEach((_, i) => { heads[i] = nFmt.format(new Date(2023, 0, 1 + ((first + i) % 7))); });
    }
    const start = new Date(view.y, view.m, 1);
    const lead = (start.getDay() - first + 7) % 7;
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const dayFmt = new Intl.DateTimeFormat(loc, { day: 'numeric' });
    const fullFmt = new Intl.DateTimeFormat(loc, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const dt = new Date(view.y, view.m, d);
      const iso = isoOf(dt);
      const off = (min && dt < min) || (max && dt > max);
      cells += `<button type="button" data-day="${iso}"${off ? ' disabled' : ''} class="${iso === sel ? 'on' : ''}${iso === todayISO ? ' today' : ''}" aria-label="${fullFmt.format(dt)}"${iso === sel ? ' aria-pressed="true"' : ''}>${dayFmt.format(dt).replace(/[^\d٠-٩]/g, '') || d}</button>`;
    }
    const prevOff = min && new Date(view.y, view.m, 0) < min;
    const nextOff = max && new Date(view.y, view.m + 1, 1) > max;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayOff = (min && today < min) || (max && today > max);
    return `<div class="pk-head">
        <button type="button" class="pk-nav" data-nav="-1" aria-label="${tFn('pkPrevMonth')}"${prevOff ? ' disabled' : ''}>‹</button>
        <b>${title}</b>
        <button type="button" class="pk-nav" data-nav="1" aria-label="${tFn('pkNextMonth')}"${nextOff ? ' disabled' : ''}>›</button>
      </div>
      <div class="pk-wd">${heads.map((h) => `<span>${h}</span>`).join('')}</div>
      <div class="pk-grid">${cells}</div>
      <div class="pk-foot">
        ${cur.required ? '<span></span>' : `<button type="button" data-clear>${tFn(cur.dataset.empty || 'pkClear')}</button>`}
        <button type="button" data-today${todayOff ? ' disabled' : ''}>${tFn('pkToday')}</button>
      </div>`;
  }

  function renderTime() {
    const loc = intl();
    const [h, m] = (cur.value || '10:00').split(':').map(Number);
    const hFmt = new Intl.DateTimeFormat(loc, { hour: 'numeric' });
    let hours = '', mins = '';
    for (let i = 0; i < 24; i++) hours += `<button type="button" data-h="${i}" class="${i === h ? 'on' : ''}">${hFmt.format(new Date(2000, 0, 1, i))}</button>`;
    for (let i = 0; i < 60; i += 5) mins += `<button type="button" data-m="${i}" class="${i === m ? 'on' : ''}">${pad(i)}</button>`;
    return `<div class="pk-cols"><div class="pk-col" data-col="h">${hours}</div><div class="pk-col" data-col="m">${mins}</div></div>
      <div class="pk-foot"><span class="pk-now">${formatTime(cur.value || '10:00')}</span><button type="button" data-done>${tFn('pkDone')}</button></div>`;
  }

  function onPopClick(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled || !cur) return;
    if (b.dataset.nav) {
      const d = new Date(view.y, view.m + Number(b.dataset.nav), 1);
      view = { y: d.getFullYear(), m: d.getMonth() };
      render(); place();
    } else if (b.dataset.day) {
      const input = cur; close(); set(input, b.dataset.day); input._pkBtn.focus();
    } else if ('today' in b.dataset) {
      const input = cur; close(); set(input, isoOf(new Date())); input._pkBtn.focus();
    } else if ('clear' in b.dataset) {
      const input = cur; close(); set(input, ''); input._pkBtn.focus();
    } else if (b.dataset.h) {
      const [, m] = (cur.value || '10:00').split(':');
      set(cur, `${pad(b.dataset.h)}:${m || '00'}`);
      render();
    } else if (b.dataset.m) {
      const [h] = (cur.value || '10:00').split(':');
      const input = cur;
      set(input, `${h}:${pad(b.dataset.m)}`);
      close(); input._pkBtn.focus();
    } else if ('done' in b.dataset) {
      const input = cur; close(); input._pkBtn.focus();
    }
  }

  // keep the selected hour/minute in view when the time list opens
  const obs = new MutationObserver(() => {
    if (!pop || pop.hidden) return;
    pop.querySelectorAll('.pk-col .on').forEach((el) => { el.parentElement.scrollTop = el.offsetTop - el.parentElement.clientHeight / 2 + el.offsetHeight / 2; });
  });

  return {
    configure({ lang, t }) { if (lang) langFn = lang; if (t) tFn = t; },
    upgrade(root) { upgrade(root); if (pop) obs.observe(pop, { childList: true }); else { ensurePop(); obs.observe(pop, { childList: true }); } },
    set,
    refresh() { inputs.forEach((i) => { if (i.isConnected) display(i); else inputs.delete(i); }); if (cur) { render(); place(); } },
    close,
    formatDate,
    formatTime,
    intl,
  };
})();
