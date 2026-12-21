/* =========================================================================
   SAMPLE TOURS – app logic (vanilla JS, no build step)
   ========================================================================= */
(async () => {
  'use strict';
  const D = window.SITE_DATA;
  const BE = window.SiteBackend;
  const P = window.DatePicker;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg><use href="#${id}"/></svg>`;

  /* ---------- storage (safe) ---------- */
  const store = {
    get(k, d, s = localStorage) { try { const v = s.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v, s = localStorage) { try { s.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
    del(k, s = localStorage) { try { s.removeItem(k); } catch { /* noop */ } },
  };

  /* ---------- admin config (content-i18n, brand, settings, images…) ----------
     Read-only here; written by admin.html through js/config-api.js.
     Inside the admin's preview pane the admin page hands over its unsaved draft instead (see ADMIN LIVE PREVIEW). */
  let pvOrigin = '*';
  let pvScene = ''; // admin preview: screen shown (see ADMIN LIVE PREVIEW)
  const PV = new URLSearchParams(location.search).has('preview') && window.parent !== window ? await previewHandshake() : null;
  const ADMIN_CFG = (PV && PV.cfg) || await window.ConfigAPI.getConfig();
  if (PV) pvPrepare();
  const I18N_OVERRIDES = (ADMIN_CFG.I18N_OVERRIDES && typeof ADMIN_CFG.I18N_OVERRIDES === 'object') ? ADMIN_CFG.I18N_OVERRIDES : {};
  /* kept in sync with js/vendor-skills/setting-font.js's FONT_STACKS */
  const FONT_STACKS = {
    default: '-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR","Malgun Gothic",sans-serif',
    rounded: '"SF Pro Rounded",-apple-system,"Segoe UI Variable","Segoe UI","Noto Sans KR","Malgun Gothic",sans-serif',
    serif: '"Noto Serif KR","Nanum Myeongjo",Georgia,"Times New Roman",serif',
    compact: '"Malgun Gothic","Segoe UI",-apple-system,sans-serif',
  };

  /* ---------- state ---------- */
  const browserLang = (navigator.language || 'en').toLowerCase();
  const guessLang = browserLang.startsWith('zh-hk') || browserLang.startsWith('zh-mo') ? 'yue' : browserLang.slice(0, 2);
  const QS = new URLSearchParams(location.search);
  const PREVIEW = QS.has('preview');
  const S = {
    lang: (I18N[QS.get('lang')] && QS.get('lang')) || store.get('lv_lang', I18N[guessLang] ? guessLang : 'en'),
    cur: store.get('lv_cur', 'AUD'),
    user: BE.auth.user(),
  };
  const lookup = (lang, k) => (I18N_OVERRIDES[lang] && I18N_OVERRIDES[lang][k]) || (I18N[lang] && I18N[lang][k]);
  /** translation, or `fb` when no language (not even English) has the key */
  const tx = (k, fb) => lookup(S.lang, k) || lookup('en', k) || fb;
  const t = (k) => tx(k, k);
  const rid = (id) => id.replace(/-/g, '_');
  const tpl = (k, vars) => Object.entries(vars).reduce((s, [name, v]) => s.split(`{${name}}`).join(v), t(k));
  const SHIPPED_VEHICLES_I18N = Object.fromEntries(window.SITE_DATA.vehicles.map((v) => [v.id, { name: v.name, desc: v.desc }]));
  const SUB_KEY = { 'East Asia': 'sub_east_asia', 'South East Asia': 'sub_south_east_asia', 'Oceania': 'sub_oceania', 'North America': 'sub_north_america', 'Europe': 'sub_europe', 'Middle East': 'sub_middle_east' };
  const tSub = (sub) => tx(SUB_KEY[sub], sub);
  const tRegion = (r) => ({ name: tx(`region_${rid(r.id)}_name`, r.name), desc: tx(`region_${rid(r.id)}_desc`, r.desc) });
  const tCountry = (c) => tx(`country_${rid(c.id)}`, c.name);
  const citySlugKey = (name) => `city_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/(^_|_$)/g, '')}`;
  const tCity = (name) => tx(citySlugKey(name), name);
  // admin-entered name in this language → shipped translation (if the English name is unchanged) → English
  const vText = (v, field, key) => {
    const own = v[field + 's'] || {};
    if (own[S.lang]) return own[S.lang];
    const sh = SHIPPED_VEHICLES_I18N[v.id];
    if (sh && (!own.en || own.en === sh[field])) return tx(`vehicle_${v.id}_${key}`, own.en || sh[field]);
    return own.en || v[field];
  };
  const tVehicle = (v) => (v.names || SHIPPED_VEHICLES_I18N[v.id] ? vText(v, 'name', 'name') : v.name);
  const tVehicleDesc = (v) => vText(v, 'desc', 'desc');
  const statusLabel = (s) => (s === 'Confirmed' ? t('statusConfirmed') : s === 'Cancelled' ? t('statusCancelled') : s === 'Refunded' ? t('statusRefunded') : t('statusConfirmationPending'));
  const statusClass = (s) => (s === 'Confirmed' ? 'ok' : s === 'Cancelled' || s === 'Refunded' ? 'bad' : 'pending');
  const fDate = (iso) => P.formatDate(iso);
  const fTime = (hhmm) => P.formatTime(hhmm);

  /* ---------- admin settings overrides (contact, links, IDs, banner/stat numbers, vehicles, currencies) ---------- */
  (function applySettingsOverrides(patch) {
    const mergeInto = (target, src) => {
      Object.keys(src || {}).forEach((k) => {
        const v = src[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          if (!target[k] || typeof target[k] !== 'object') target[k] = {};
          mergeInto(target[k], v);
        } else if (v !== undefined && v !== '') {
          target[k] = v;
        }
      });
    };
    const { stats, vehicles, ...rest } = patch;
    mergeInto(D, rest);
    if (stats) D.stats.forEach((s) => { const p = stats[s.icon]; if (p) mergeInto(s, p); });
    if (vehicles) D.vehicles.forEach((v) => { const p = vehicles[v.id]; if (p) mergeInto(v, p); });
  })((ADMIN_CFG.SETTINGS_OVERRIDES && typeof ADMIN_CFG.SETTINGS_OVERRIDES === 'object') ? ADMIN_CFG.SETTINGS_OVERRIDES : {});

  /* ---------- admin → Vehicles list (add / remove / edit); replaces the shipped four when saved ---------- */
  const SHIPPED_VEHICLES = Object.fromEntries(D.vehicles.map((v) => [v.id, v]));
  const CUSTOM_VEHICLES = Array.isArray(ADMIN_CFG.VEHICLES) && ADMIN_CFG.VEHICLES.length;
  if (CUSTOM_VEHICLES) {
    D.vehicles = ADMIN_CFG.VEHICLES.filter((v) => v && v.id).map((v) => {
      const sh = SHIPPED_VEHICLES[v.id] || {};
      return {
        id: v.id, names: v.name || {}, descs: v.desc || {},
        name: (v.name && v.name.en) || sh.name || v.id, desc: (v.desc && v.desc.en) || sh.desc || '',
        pax: Number(v.pax) || 0, bags: Number(v.bags) || 0, models: v.models || '',
        img: v.img || sh.img || 'assets/img/vehicle-minivan.svg', price: Number(v.price) || sh.price || 0,
      };
    });
  }

  /* ---------- admin image overrides (empty slot = keep the shipped image) ---------- */
  D.pageImg = { about: 'assets/img/service-private-tour.png', ticketBanner: '' };
  (function applyImageOverrides(img) {
    if (!img || typeof img !== 'object') return;
    const pick = (k) => (typeof img[k] === 'string' && img[k].trim()) || null;
    D.hero.slides.forEach((s, i) => { s.poster = pick(`hero.${i}.poster`) || s.poster; s.video = pick(`hero.${i}.video`) || s.video; });
    D.regions.forEach((r) => { r.img = pick(`region.${r.id}`) || r.img; });
    D.services.forEach((s) => { s.img = pick(`service.${s.id}`) || s.img; });
    D.countries.forEach((c) => { c.img = pick(`country.${c.id}`) || c.img; });
    if (!CUSTOM_VEHICLES) D.vehicles.forEach((v) => { v.img = pick(`vehicle.${v.id}`) || v.img; });
    Object.keys(img).forEach((k) => { if (k.startsWith('city.') && pick(k)) D.cityImg[k.slice(5)] = pick(k); });
    D.pageImg.about = pick('page.about') || D.pageImg.about;
    D.pageImg.ticketBanner = pick('banner.ticket') || '';
  })(ADMIN_CFG.IMAGE_OVERRIDES);

  const SOCIALS = Array.isArray(ADMIN_CFG.SOCIAL_LINKS)
    ? ADMIN_CFG.SOCIAL_LINKS.filter((s) => s && s.url)
    : Object.entries(D.social).map(([platform, url]) => ({ platform, url }));
  const TOUR_HOURS = (Array.isArray(ADMIN_CFG.TOUR_HOURS) && ADMIN_CFG.TOUR_HOURS.length ? ADMIN_CFG.TOUR_HOURS : D.tourHours)
    .map(Number).filter((h) => h >= 1 && h <= 24).sort((a, b) => a - b);
  const PR = window.PriceRules;
  const PRICE_RULES = (ADMIN_CFG.PRICES && Array.isArray(ADMIN_CFG.PRICES.rules)) ? ADMIN_CFG.PRICES.rules : [];
  const EXTRAS = (ADMIN_CFG.PRICES && Array.isArray(ADMIN_CFG.PRICES.extras)) ? ADMIN_CFG.PRICES.extras : [];
  const SURCHARGES = (ADMIN_CFG.PRICES && Array.isArray(ADMIN_CFG.PRICES.surcharges)) ? ADMIN_CFG.PRICES.surcharges : [];
  const PAY_CFG = ADMIN_CFG.PAYMENTS || {};
  const PAY_METHODS = (Array.isArray(PAY_CFG.methods) ? PAY_CFG.methods : D.paymentMethodsEnabled).filter((m) => D.payments.includes(m));

  /* ---------- exchange rates: today's live rate (admin → Currencies can switch to manual) ---------- */
  const FX_LIVE = ADMIN_CFG.FX_MODE !== 'manual';
  await (async function loadFx() {
    if (!FX_LIVE) return;
    const today = new Date().toISOString().slice(0, 10);
    const cached = store.get('lv_fx', null);
    let rates = cached && cached.date === today ? cached.rates : null;
    if (!rates) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 3000);
        const j = await (await fetch('https://open.er-api.com/v6/latest/AUD', { signal: ctl.signal })).json();
        clearTimeout(timer);
        if (j.result === 'success' && j.rates) {
          rates = {};
          Object.keys(D.currencies).forEach((c) => { if (j.rates[c] > 0) rates[c] = j.rates[c]; });
          store.set('lv_fx', { date: today, rates });
        }
      } catch { /* offline or blocked – keep the admin/shipped rates */ }
    }
    if (rates) Object.assign(D.currencies, rates);
  })();

  /* ---------- data helpers ---------- */
  D.countries.forEach((c) => { c.airports = c.airports.map((a) => (Array.isArray(a) ? { code: a[0], name: a[1], city: a[2] } : a)); });
  const AIRPORTS = D.countries.flatMap((c) => c.airports.map((a) => ({ ...a, country: c })));
  const CITIES = [];
  D.countries.forEach((c) => {
    const names = [...new Set([...c.airports.map((a) => a.city), ...(c.extraCities || [])])];
    names.forEach((city) => CITIES.push({ city, country: c }));
  });
  const countryById = (id) => D.countries.find((c) => c.id === id);
  const regionById = (id) => D.regions.find((r) => r.id === id);
  const cityImg = (city, country) => D.cityImg[city] || country.img;
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  const NO_DEC = ['JPY', 'KRW', 'IDR', 'VND', 'TWD', 'THB', 'PHP', 'INR'];
  const num = (n, cur) => {
    const d = NO_DEC.includes(cur) ? 0 : (Number.isInteger(n) ? 0 : 2);
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const fmt = (amount, cur) => `${cur} ${num(amount, cur)}`;
  const fmtAUD = (aud, dec = false) => `AUD ${aud.toLocaleString('en-US', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: 2 })}`;
  const conv = (aud) => {
    const rate = D.currencies[S.cur] || 1;
    const v = aud * rate;
    return fmt(NO_DEC.includes(S.cur) ? Math.round(v) : Math.round(v * 100) / 100, S.cur);
  };
  const approx = (aud) => (S.cur === 'AUD' ? '' : ` <span class="approx">(≈ ${conv(aud)})</span>`);
  const points = (aud) => Math.round(aud * D.points.rate * D.points.displayMultiplier);

  /* ---------- toast ---------- */
  let toastT;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 3600);
  }
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  /* =======================================================================
     I18N / CURRENCY
     ======================================================================= */
  P.configure({ lang: () => S.lang, t });
  function applyLang() {
    const html = document.documentElement;
    html.lang = S.lang === 'yue' ? 'zh-HK' : S.lang;
    html.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    $$('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    $$('[data-tp]').forEach((el) => { el.placeholder = t(el.dataset.tp); });
    $$('[data-t-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.tAria)); });
    $('#langLabel').textContent = LANG_CODE[S.lang] || S.lang.toUpperCase();
    $('#ftrHours').textContent = companyHours();
    updateAuthUI();
    P.refresh();
  }
  function applyCur() {
    $('#curLabel').textContent = S.cur;
  }
  // Admin Contact tab can override the hours line (one text for every language); otherwise translated.
  const companyHours = () => ((ADMIN_CFG.SETTINGS_OVERRIDES && ADMIN_CFG.SETTINGS_OVERRIDES.company && ADMIN_CFG.SETTINGS_OVERRIDES.company.hours) || tx('companyHours', D.company.hours));

  /* =======================================================================
     SHEET (language / currency / chat)
     ======================================================================= */
  function openSheet(title, html) {
    $('#sheetTitle').textContent = title;
    $('#sheetBody').innerHTML = html;
    $('#sheet').hidden = false;
    $('#sheetScrim').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    $('#sheetScrim').hidden = true;
    if (!$('#drawer').classList.contains('open') && $('#flow').hidden) document.body.style.overflow = '';
  }
  $('#sheetClose').onclick = closeSheet;
  $('#sheetScrim').onclick = closeSheet;

  $('#langBtn').onclick = () => {
    openSheet(t('language'), `<div class="opt-grid">${LANGS.map(([c, n]) =>
      `<button class="opt${c === S.lang ? ' on' : ''}" data-lang="${c}"><span>${esc(n)}<small>${LANG_CODE[c]}</small></span>${c === S.lang ? `<span class="tick">${icon('i-check')}</span>` : ''}</button>`).join('')}</div>`);
    $$('#sheetBody [data-lang]').forEach((b) => b.onclick = async () => {
      const next = b.dataset.lang;
      if (!I18N[next]) { try { await window.loadLangPack(next); } catch { return toast(t('msgLangLoadFail')); } }
      S.lang = next; if (!PREVIEW) store.set('lv_lang', S.lang);
      applyLang(); renderHome(); renderAirportList(); renderHoursSeg(); renderDestOptions(); renderStepperLabels(); setDir(dir);
      closeSheet(); route();
      if (!$('#flow').hidden) { setStepOneLabel(); renderStep(); }
    });
  };
  const CUR_NAMES = { AED: 'UAE Dirham', AUD: 'Australian Dollar', BRL: 'Brazilian Real', CAD: 'Canadian Dollar', CNY: 'Chinese Yuan', EUR: 'Euro', GBP: 'British Pound', HKD: 'Hong Kong Dollar', IDR: 'Indonesian Rupiah', INR: 'Indian Rupee', JPY: 'Japanese Yen', KRW: 'Korean Won', MYR: 'Malaysian Ringgit', NZD: 'New Zealand Dollar', PHP: 'Philippine Peso', SGD: 'Singapore Dollar', THB: 'Thai Baht', TWD: 'New Taiwan Dollar', USD: 'US Dollar', VND: 'Vietnamese Dong' };
  const curName = (c) => {
    try { return new Intl.DisplayNames([P.intl()], { type: 'currency' }).of(c) || CUR_NAMES[c]; } catch { return CUR_NAMES[c] || ''; }
  };
  $('#curBtn').onclick = () => {
    openSheet(t('currency'), `<div class="opt-grid">${Object.keys(D.currencies).map((c) =>
      `<button class="opt${c === S.cur ? ' on' : ''}" data-cur="${c}"><span>${c}<small>${esc(curName(c))}</small></span>${c === S.cur ? `<span class="tick">${icon('i-check')}</span>` : ''}</button>`).join('')}</div>
      <p class="sheet-note">${esc(t('currencyNote'))}${FX_LIVE ? ' · <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>' : ''}</p>`);
    $$('#sheetBody [data-cur]').forEach((b) => b.onclick = () => {
      S.cur = b.dataset.cur; store.set('lv_cur', S.cur); applyCur(); closeSheet(); if (location.hash.startsWith('#/')) route(); if (!$('#flow').hidden) renderStep();
    });
  };

  /* =======================================================================
     MESSENGERS / SOCIALS
     ======================================================================= */
  const MSG_ORDER = [['whatsapp', 'b-whatsapp'], ['kakao', 'b-kakao'], ['zalo', 'b-zalo'], ['line', 'b-line']];
  function messengerHTML(mode) {
    return MSG_ORDER.map(([k, ic]) => {
      const m = D.messengers[k];
      const [name, lang] = m.label.split(' (');
      return `<a class="msg-btn ${k}" href="${esc(m.url)}" target="_blank" rel="noopener">${icon(ic)}<span>${esc(mode === 'grid' ? name : m.label)}${mode === 'grid' && lang ? `<br><small>${esc(lang.replace(')', ''))}</small>` : ''}</span></a>`;
    }).join('');
  }
  function renderMessengers() {
    $$('[data-messengers]').forEach((el) => { el.innerHTML = messengerHTML(el.dataset.messengers); });
  }
  function openChat(note) {
    openSheet(t('chatWithUs'), `${note ? `<p class="panel-text">${esc(note)}</p>` : ''}<div class="msg-list">${messengerHTML('list')}</div>
      <p class="sheet-note">${esc(companyHours())} · <a href="mailto:${esc(D.company.email)}">${esc(D.company.email)}</a></p>`);
  }
  $('#fab').onclick = () => openChat();
  // a messenger button tapped → staff get an alert in the admin (once per messenger per 10 min per visitor)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.msg-btn');
    if (!a) return;
    const which = [...a.classList].find((c) => c !== 'msg-btn') || 'messenger';
    const key = `lv_chat_${which}`;
    if (Date.now() - (store.get(key, 0) || 0) < 600000) return;
    store.set(key, Date.now());
    BE.sendInquiry('chat', { name: S.user ? S.user.name : null, email: S.user ? S.user.email : null, lang: S.lang, details: { messenger: which, page: location.hash || '#home' } });
  });
  const SOCIAL_ICONS = ['facebook', 'instagram', 'youtube', 'tiktok', 'x', 'threads', 'linkedin', 'pinterest', 'wechat', 'whatsapp', 'kakao', 'line', 'zalo'];
  const safeUrl = (u) => (/^(https?:|mailto:)/i.test(String(u).trim()) ? String(u).trim() : '#');
  $('#socials').innerHTML = SOCIALS.map(({ platform, url, label }) => {
    const ic = SOCIAL_ICONS.includes(platform) ? platform : 'link';
    const name = label || platform;
    return `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener" aria-label="${esc(name)}" title="${esc(name)}">${icon('b-' + ic)}</a>`;
  }).join('');
  $('#ftrEmail').textContent = D.company.email;
  $('#ftrEmail').href = `mailto:${D.company.email}`;
  $('#ftrCopy').textContent = D.company.copyright;
  $('#ftrVer').textContent = window.SITE_VERSION || '';

  /* =======================================================================
     HEADER / DRAWER
     ======================================================================= */
  const hdr = $('#hdr');
  const onScroll = () => {
    const sub = !$('#page').hidden;
    hdr.classList.toggle('solid', sub || window.scrollY > 40);
    $('#fab').classList.toggle('idle', !sub && window.scrollY < window.innerHeight * 0.9);
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  function openDrawer() {
    $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#drawer').removeAttribute('inert');
    $('#drawerScrim').hidden = false; document.body.style.overflow = 'hidden';
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#drawer').setAttribute('inert', '');
    $('#drawerScrim').hidden = true; document.body.style.overflow = '';
  }
  $('#menuBtn').onclick = openDrawer;
  $('#drawerClose').onclick = closeDrawer;
  $('#drawerScrim').onclick = closeDrawer;
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(); });

  // any [data-go-tab] → home booking box on that tab
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go-tab]');
    if (!b) return;
    e.preventDefault();
    closeDrawer();
    goTab(b.dataset.goTab);
  });
  function goTab(tab) {
    if (location.hash.startsWith('#/')) { history.pushState(null, '', location.pathname + location.search); route(); }
    selectTab(tab);
    requestAnimationFrame(() => {
      const y = $('#plan').getBoundingClientRect().top + window.scrollY - (hdr.offsetHeight + 10);
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    });
  }
  const goHome = (e) => {
    e.preventDefault();
    closeDrawer();
    if (location.hash) { history.pushState(null, '', location.pathname + location.search); route(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  $('#logoLink').onclick = goHome;
  $('#homeBtn').onclick = goHome;

  /* =======================================================================
     AUTH (Supabase Auth in live mode — Google or email only)
     ======================================================================= */
  /** First 3 letters of the signed-in name (Alexander → ALE) – keeps the mobile header on one line. */
  const shortName = (u) => {
    const letters = ((u.name || u.email.split('@')[0]).match(/\p{L}/gu) || []).slice(0, 3).join('');
    return (letters || u.email.slice(0, 3)).toUpperCase();
  };
  function updateAuthUI() {
    const lb = $('#loginBtn');
    const label = $('#loginLabel');
    const dl = $('#drawerLogin');
    if (S.user) {
      label.removeAttribute('data-t');
      label.textContent = shortName(S.user);
      lb.href = '#/account'; lb.title = S.user.name || S.user.email; lb.setAttribute('aria-label', S.user.name || S.user.email);
      lb.classList.add('me'); lb.classList.remove('icon-only');
      dl.innerHTML = `${icon('i-user')}<span>${esc(S.user.name || S.user.email)}</span>`; dl.href = '#/account';
    } else {
      label.dataset.t = 'login';
      label.textContent = t('login');
      lb.href = '#/login'; lb.title = t('login'); lb.setAttribute('aria-label', t('login'));
      lb.classList.remove('me');
      lb.classList.toggle('long', [...t('login')].length > 6);
      dl.innerHTML = `${icon('i-user')}<span>${esc(t('login'))}</span>`; dl.href = '#/login';
    }
    // long translations ("Trang chủ", "الرئيسية") get a smaller font so the header stays on one line
    $('#homeBtn').classList.toggle('long', [...t('homeBtn')].length > 5);
  }
  BE.auth.onChange((u) => {
    const was = S.user && S.user.id;
    S.user = u;
    updateAuthUI();
    if ((u && u.id) !== was) updateBadge();
  });

  /* =======================================================================
     HERO
     ======================================================================= */
  const hero = { i: 0, timer: null, slides: [] };
  function buildHero() {
    const wrap = $('#heroSlides');
    wrap.innerHTML = D.hero.slides.map((s, i) =>
      `<div class="hero-slide${i === 0 ? ' on' : ''}"><img src="${esc(s.poster)}" alt="" ${i > 1 ? 'loading="lazy"' : 'fetchpriority="high"'}></div>`).join('');
    hero.slides = $$('.hero-slide', wrap);
    renderHeroDots();
    attachVideo(0); attachVideo(1);
    $('#heroPrev').onclick = () => showSlide(hero.i - 1, true);
    $('#heroNext').onclick = () => showSlide(hero.i + 1, true);
    // swipe
    let x0 = null;
    const h = $('#hero');
    h.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    h.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) showSlide(hero.i + (dx < 0 ? 1 : -1), true);
      x0 = null;
    }, { passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? stopHero() : startHero()));
    startHero();
    initMusic();
  }
  function renderHeroDots() {
    $('#heroDots').innerHTML = D.hero.slides.map((_, i) => `<button aria-label="${esc(tpl('ariaSlideTpl', { n: i + 1 }))}"${i === hero.i ? ' class="on"' : ''}></button>`).join('');
    $$('#heroDots button').forEach((b, i) => b.onclick = () => showSlide(i, true));
  }
  // Video: only current + next are loaded (mobile data). Missing file → poster photo stays.
  function attachVideo(i) {
    const slide = hero.slides[i];
    const src = D.hero.slides[i] && D.hero.slides[i].video;
    if (!slide || !src || slide.dataset.v) return;
    slide.dataset.v = '1';
    const v = document.createElement('video');
    Object.assign(v, { muted: true, defaultMuted: true, playsInline: true, loop: true, preload: 'auto' });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
    v.poster = D.hero.slides[i].poster;
    v.style.cssText = 'position:absolute;inset:0;opacity:0;transition:opacity .6s';
    v.addEventListener('error', () => v.remove(), true);
    v.addEventListener('loadeddata', () => { v.style.opacity = '1'; if (slide.classList.contains('on')) v.play().catch(() => {}); });
    const so = document.createElement('source');
    so.src = src; so.type = 'video/mp4';
    so.addEventListener('error', () => v.remove());
    v.appendChild(so);
    slide.appendChild(v);
  }
  function showSlide(n, user) {
    const len = hero.slides.length;
    const next = (n + len) % len;
    const prevV = $('video', hero.slides[hero.i]);
    if (prevV) prevV.pause();
    hero.slides[hero.i].classList.remove('on');
    hero.i = next;
    hero.slides[next].classList.add('on');
    const v = $('video', hero.slides[next]);
    if (v) { try { v.currentTime = 0; } catch { /* noop */ } v.play().catch(() => {}); }
    attachVideo(next); attachVideo((next + 1) % len);
    $$('#heroDots button').forEach((b, i) => b.classList.toggle('on', i === next));
    if (user) startHero();
  }
  function startHero() { stopHero(); hero.timer = setInterval(() => showSlide(hero.i + 1), D.hero.intervalMs); }
  function stopHero() { clearInterval(hero.timer); }
  function initMusic() {
    if (!D.hero.bgm) return;
    const a = new Audio();
    a.loop = true; a.preload = 'metadata'; a.volume = 0.35;
    a.addEventListener('loadedmetadata', () => { $('#musicBtn').hidden = false; });
    a.src = D.hero.bgm;
    const btn = $('#musicBtn');
    btn.onclick = () => {
      if (a.paused) { a.play().then(() => { btn.classList.add('playing'); btn.dataset.tAria = 'ariaPauseMusic'; btn.setAttribute('aria-label', t('ariaPauseMusic')); }).catch(() => {}); }
      else { a.pause(); btn.classList.remove('playing'); btn.dataset.tAria = 'ariaPlayMusic'; btn.setAttribute('aria-label', t('ariaPlayMusic')); }
    };
  }

  /* =======================================================================
     PLAN YOUR TRIP – tabs & forms
     ======================================================================= */
  function selectTab(tab) {
    $$('#planTabs [data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      if (on) {
        const tabs = $('#planTabs');
        tabs.scrollTo({ left: b.offsetLeft - 16, behavior: 'smooth' });
      }
    });
    $$('.panel').forEach((p) => p.classList.toggle('on', p.dataset.panel === tab));
    P.close();
  }
  $$('#planTabs [data-tab]').forEach((b) => b.onclick = () => selectTab(b.dataset.tab));
  const tabs = $('#planTabs');
  const updMore = () => $('#tabsMore').classList.toggle('end', Math.abs(tabs.scrollLeft) + tabs.clientWidth >= tabs.scrollWidth - 8);
  tabs.addEventListener('scroll', updMore, { passive: true });
  window.addEventListener('resize', updMore);
  $('#tabsMore').onclick = () => tabs.scrollBy({ left: (document.dir === 'rtl' ? -1 : 1) * tabs.clientWidth * 0.7, behavior: 'smooth' });

  // steppers
  function initSteppers(root = document) {
    $$('.stepper', root).forEach((st) => {
      if (st.dataset.ready) return;
      st.dataset.ready = '1';
      const min = +st.dataset.min, max = +st.dataset.max;
      let v = +st.dataset.val;
      st.innerHTML = `<button type="button" data-t-aria="ariaDecrease" aria-label="${esc(t('ariaDecrease'))}">${icon('i-minus')}</button><output>${v}</output><button type="button" data-t-aria="ariaIncrease" aria-label="${esc(t('ariaIncrease'))}">${icon('i-plus')}</button><input type="hidden" name="${st.dataset.name}" value="${v}">`;
      const [dec, inc] = $$('button', st);
      const out = $('output', st), inp = $('input', st);
      const set = (n) => { v = Math.min(max, Math.max(min, n)); out.textContent = v; inp.value = v; dec.disabled = v <= min; inc.disabled = v >= max; };
      dec.onclick = () => set(v - 1);
      inc.onclick = () => set(v + 1);
      set(v);
    });
  }
  function renderStepperLabels() {
    $$('.stepper [data-t-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.tAria)));
  }
  initSteppers();

  // dates: min = today, default one week ahead; then swap native pickers for site-language ones
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const today = new Date();
  const addDays = (n, from = today) => { const d = new Date(from); d.setDate(d.getDate() + n); return d; };
  // earliest selectable day = the date that is still "today" somewhere on Earth (UTC−12), because
  // pick-up times are local to the destination (a Sydney customer may book "today" in Hawaii)
  const earliestOnEarth = () => new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 10);
  $$('input[type=date]').forEach((i) => { i.min = earliestOnEarth(); });
  $$('#fAirport [name=date], #fTour [name=date], #fCab [name=date], #fFlight [name=depart]').forEach((i) => { i.value = iso(addDays(7)); });
  $('#fHotel [name=checkin]').value = iso(addDays(7));
  $('#fHotel [name=checkout]').value = iso(addDays(9));
  $('#fHotel [name=checkout]').min = iso(addDays(8));
  P.upgrade(document);
  $('#fHotel [name=checkin]').addEventListener('change', (e) => {
    const co = $('#fHotel [name=checkout]');
    const next = iso(addDays(1, new Date(e.target.value + 'T00:00')));
    co.min = next;
    if (!co.value || co.value <= e.target.value) P.set(co, next, true);
  });
  $('#fFlight [name=depart]').addEventListener('change', (e) => {
    const ret = $('#fFlight [name=ret]');
    ret.min = e.target.value;
    if (ret.value && ret.value < e.target.value) P.set(ret, '', true);
  });

  // airport datalist for flights
  function renderAirportList() {
    $('#airportList').innerHTML = AIRPORTS.map((a) => `<option value="${a.code}">${esc(a.name)} – ${esc(tCity(a.city))}, ${esc(tCountry(a.country))}</option>`).join('');
  }
  renderAirportList();

  // hours segment (admin chooses which of 4–14h are offered)
  function renderHoursSeg() {
    const seg = $('#hoursSeg');
    const prev = seg.querySelector('input') ? +seg.querySelector('input').value : null;
    const sel = TOUR_HOURS.includes(prev) ? prev : (TOUR_HOURS.includes(8) ? 8 : TOUR_HOURS[0]);
    seg.innerHTML = TOUR_HOURS.map((h) => `<button type="button" data-h="${h}"${h === sel ? ' class="on"' : ''}>${esc(tpl('hoursShortTpl', { n: h }))}</button>`).join('') + `<input type="hidden" name="hours" value="${sel}">`;
    $$('#hoursSeg button').forEach((b) => b.onclick = () => {
      $$('#hoursSeg button').forEach((x) => x.classList.toggle('on', x === b));
      $('#hoursSeg input').value = b.dataset.h;
    });
  }
  renderHoursSeg();

  /* ---------- autocomplete ---------- */
  function autocomplete(input, source, onPick) {
    const list = input.parentElement.querySelector('.ac-list');
    let items = [], hl = -1;
    const close = () => { list.hidden = true; hl = -1; };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      items = source(q).slice(0, 12);
      if (!items.length) { list.innerHTML = `<div style="padding:12px;color:#7b8190;font-size:14px">${esc(t('acNoMatch'))}</div>`; list.hidden = false; return; }
      list.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}"${i === hl ? ' class="hl"' : ''}>${it.html}</button>`).join('');
      list.hidden = false;
    };
    input.addEventListener('input', () => { input.dataset.picked = ''; onPick(null); hl = -1; render(); });
    input.addEventListener('focus', render);
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { hl = Math.min(items.length - 1, hl + 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); render(); e.preventDefault(); }
      else if (e.key === 'Enter' && hl >= 0) { e.preventDefault(); pick(items[hl]); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) pick(items[+b.dataset.i]); });
    input.addEventListener('blur', () => setTimeout(close, 120));
    function pick(it) { input.value = it.label; input.dataset.picked = '1'; close(); onPick(it.value); }
  }
  const norm = (s) => String(s || '').toLowerCase();
  const matches = (q, ...fields) => !q || fields.some((f) => norm(f).includes(q));
  const citySource = (q) => CITIES.filter((c) => matches(q, c.city, tCity(c.city), c.country.name, tCountry(c.country)))
    .map((c) => ({ value: c, label: `${tCity(c.city)}, ${tCountry(c.country)}`, html: `<span>${esc(tCity(c.city))}</span><small>${c.country.flag} ${esc(tCountry(c.country))}</small>` }));

  const fA = $('#fAirport');
  const destSel = fA.querySelector('[name=dest]');
  let dir = 'pickup';
  function setDir(next) {
    dir = next;
    fA.querySelector('[name=dir]').value = next;
    $$('#dirSeg button').forEach((b) => b.classList.toggle('on', b.dataset.dir === next));
    // pickup: airport → accommodation · drop-off: accommodation → airport
    $('#airportFl').dataset.t = next === 'pickup' ? 'pickup' : 'dropoffAirport';
    $('#destFl').dataset.t = next === 'pickup' ? 'destination' : 'pickupArea';
    $('#airportFl').textContent = t($('#airportFl').dataset.t);
    $('#destFl').textContent = t($('#destFl').dataset.t);
    fA.querySelector('[name=airport]').placeholder = t('airportFieldPh');
  }
  $$('#dirSeg button').forEach((b) => b.onclick = () => setDir(b.dataset.dir));
  let pickedAirport = null;
  /* Destination choices for an airport. value = canonical English name (sent with the booking),
     label = site language. Changing the airport always resets the choice. */
  const destChoices = (a) => (D.airportDestinations[a.code]
    ? D.airportDestinations[a.code].map((d) => ({ value: d, label: tCity(d) }))
    : [{ value: `${a.city} City Centre`, label: tpl('destCityCentreTpl', { city: tCity(a.city) }) }, { value: `${a.city} Hotels (city area)`, label: tpl('destCityHotelsTpl', { city: tCity(a.city) }) }]);
  function renderDestOptions(keep = true) {
    const prev = keep ? destSel.value : '';
    if (!pickedAirport) { destSel.innerHTML = `<option value="">${esc(t('selectAirportFirst'))}</option>`; destSel.disabled = true; return; }
    destSel.innerHTML = `<option value="">${esc(t('selectDestinationArea'))}</option>${destChoices(pickedAirport).map((d) => `<option value="${esc(d.value)}">${esc(d.label)}</option>`).join('')}<option value="ETC">${esc(t('etcOtherChat'))}</option>`;
    destSel.disabled = false;
    if (prev) destSel.value = prev;
  }
  function setAirport(a) { pickedAirport = a; renderDestOptions(false); }
  autocomplete(fA.querySelector('[name=airport]'),
    (q) => AIRPORTS.filter((a) => matches(q, a.code, a.name, a.city, tCity(a.city), a.country.name, tCountry(a.country), a.name + ' airport'))
      .map((a) => ({ value: a, label: `${a.name} (${a.code}) – ${tCity(a.city)}`, html: `<span class="code">${a.code}</span><span>${esc(a.name)}<br><small style="margin:0">${esc(tCity(a.city))}</small></span><small>${a.country.flag} ${esc(tCountry(a.country))}</small>` })),
    (a) => { setAirport(a); if (a) destSel.focus(); });

  const fT = $('#fTour');
  let pickedCity = null;
  autocomplete(fT.querySelector('[name=city]'), citySource, (c) => { pickedCity = c; });

  const fC = $('#fCab');
  let pickedCabCity = null;
  autocomplete(fC.querySelector('[name=city]'), citySource, (c) => { pickedCabCity = c; });
  const findCity = (typed) => {
    const q = norm(typed.split(',')[0].trim());
    return CITIES.find((c) => norm(c.city) === q || norm(tCity(c.city)) === q) || null;
  };

  /* ---------- form submits ---------- */
  const fd = (f) => Object.fromEntries(new FormData(f).entries());
  // new tab for partner sites; "noopener" as a window feature makes open() return null, so cut the opener by hand
  const openNew = (url) => {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch { /* cross-origin already */ } } else location.href = url;
  };

  fA.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = fd(fA);
    if (!pickedAirport) { toast(t('msgPickAirport')); fA.querySelector('[name=airport]').focus(); return; }
    if (!v.dest) { toast(t('msgPickDest')); destSel.focus(); return; }
    if (v.dest === 'ETC') { openChat(tpl('chatNoteAirportTpl', { airport: `${pickedAirport.name} (${pickedAirport.code})`, date: fDate(v.date), time: fTime(v.time) })); return; }
    startFlow({ svc: 'airport', dir: v.dir || 'pickup', date: v.date, time: v.time, airport: pickedAirport, country: pickedAirport.country, dest: v.dest, pax: +v.pax, bags: +v.bags });
  });
  fT.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = fd(fT);
    if (!pickedCity) pickedCity = findCity(v.city);
    if (!pickedCity) { openChat(tpl('chatNoteTourTpl', { city: v.city, date: fDate(v.date), time: fTime(v.time), hours: v.hours, pax: v.pax })); return; }
    startFlow({ svc: 'tour', date: v.date, time: v.time, city: pickedCity.city, country: pickedCity.country, hours: +v.hours, pax: +v.pax, bags: +v.bags });
  });
  fC.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = fd(fC);
    if (!pickedCabCity) pickedCabCity = findCity(v.city);
    if (!pickedCabCity) { openChat(tpl('chatNoteCabTpl', { city: v.city, date: fDate(v.date), time: fTime(v.time) })); return; }
    const pickup = (v.pickup || '').trim(), dropoff = (v.dropoff || '').trim();
    if (pickup.length < 3) { toast(t('msgCabPickup')); fC.querySelector('[name=pickup]').focus(); return; }
    if (dropoff.length < 3) { toast(t('msgCabDropoff')); fC.querySelector('[name=dropoff]').focus(); return; }
    startFlow({ svc: 'cab', date: v.date, time: v.time, city: pickedCabCity.city, country: pickedCabCity.country, pickup, dropoff, pax: +v.pax, bags: +v.bags });
  });
  const code3 = (s) => { const m = String(s).toUpperCase().match(/\b([A-Z]{3})\b/); return m ? m[1].toLowerCase() : ''; };
  const yymmdd = (d) => d.replace(/-/g, '').slice(2);
  $('#fFlight').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = fd(e.target);
    const from = code3(v.from), to = code3(v.to);
    if (!from || !to) { toast(t('msgEnterAirportCodes')); return; }
    const A = D.affiliate.skyscanner;
    let url = `${A.base}/${from}/${to}/${yymmdd(v.depart)}/${v.ret ? yymmdd(v.ret) + '/' : ''}?adultsv2=${v.adults}&currency=${S.cur}${v.ret ? '' : '&rtn=0'}`;
    if (A.associateId) url += `&associateid=${encodeURIComponent(A.associateId)}`;
    openNew(url);
  });
  $('#fHotel').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = fd(e.target);
    if (!v.q.trim()) { toast(t('msgFillRequired')); return; }
    const A = D.affiliate.tripadvisor;
    openNew(`${A.base}?q=${encodeURIComponent(v.q)}&searchSessionId=&checkin=${v.checkin}&checkout=${v.checkout}&adults=${v.guests}&rooms=${v.rooms}${A.partnerId ? '&m=' + encodeURIComponent(A.partnerId) : ''}`);
  });
  // Tickets / banner search → search inside this site
  const siteSearch = (e) => {
    e.preventDefault();
    const q = String(new FormData(e.target).get('q') || '').trim();
    if (!q) return;
    location.hash = `#/search/${encodeURIComponent(q)}`;
  };
  // Tickets tab → Klook (affiliate) · "Book 200,000+ activities" banner → search inside this site
  $('#fTicket').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = String(new FormData(e.target).get('q') || '').trim();
    if (!q) return;
    const A = D.affiliate.klook;
    openNew(`${A.base}?query=${encodeURIComponent(q)}${A.aid ? '&aid=' + encodeURIComponent(A.aid) : ''}`);
  });
  $('#fTicket2').addEventListener('submit', siteSearch);
  if (D.pageImg.ticketBanner) $('.ticket-banner').style.backgroundImage = `url("${encodeURI(D.pageImg.ticketBanner)}")`;

  // guests booked yesterday
  (function guests() {
    const g = D.guests;
    if (g.mode === 'off') return;
    let n = g.value;
    if (g.mode === 'random') {
      const y = iso(addDays(-1));
      let h = 0;
      for (const c of y) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      n = g.min + (h % (g.max - g.min + 1));
    }
    $('#guestsNum').textContent = n.toLocaleString('en-US');
    $('#guestsLine').hidden = false;
  })();

  /* =======================================================================
     HOME SECTIONS
     ======================================================================= */
  function renderHome() {
    $('#regions').innerHTML = D.regions.map((r) => { const tr = tRegion(r); return `
      <div class="region">
        <a class="region-img" href="#/explore/all/${r.id}" aria-label="${esc(tr.name)}"><img src="${esc(r.img)}" alt="${esc(tr.name)}" loading="lazy"></a>
        <h3><a href="#/explore/all/${r.id}">${esc(tr.name)}</a></h3>
        <p>${esc(tr.desc)}</p>
        <button class="btn btn-light" data-go-tab="airport">${esc(t('getQuote'))}</button>
      </div>`; }).join('');

    $('#serviceCards').innerHTML = D.services.map((s) => `
      <a class="svc" href="${svcHref(s.id)}">
        <div class="svc-img"><img src="${esc(s.img)}" alt="${esc(tx(s.id, s.title))}" loading="lazy"></div>
        <div class="svc-body"><h3>${esc(tx(s.id, s.title))}</h3><p>${esc(tx(`service_${s.id}_text`, s.text))}</p><span class="link-green">${esc(t('bookNow'))} ${icon('i-arrow')}</span></div>
      </a>`).join('');

    renderDestTabs();

    $('#statsGrid').innerHTML = D.stats.map((s) => `
      <div class="stat"><div class="stat-ic ${s.icon}">${icon('i-' + s.icon)}</div>
      <div class="stat-num" data-to="${s.value}" data-dec="${s.decimals || 0}" data-suf="${esc(s.suffix)}">0${esc(s.suffix)}</div>
      <div class="stat-label">${esc(tx(`statLabel_${s.icon}`, s.label))}</div></div>`).join('');
    countUp();

    $('#whyGrid').innerHTML = D.why.map((w, i) => `
      <div class="why-card"><div class="why-ic ${w.icon}">${icon('i-' + w.icon)}</div><h3>${esc(tx(`why_${i}_title`, w.title))}</h3><p>${esc(tx(`why_${i}_text`, w.text))}</p></div>`).join('');
    renderHeroDots();
  }
  // Flight / Hotel / Ticket / Cab → booking box; Airport / Tour → explore hierarchy
  const svcHref = (id) => (id === 'airport' || id === 'tour' ? `#/explore/${id}` : `#/go/${id}`);

  const POPULAR = ['japan', 'korea', 'taiwan', 'china', 'thailand', 'malaysia', 'indonesia', 'philippines', 'australia', 'new-zealand', 'uae', 'usa:San Francisco'];
  let destTab = 'popular';
  function renderDestTabs() {
    const tabsDef = [['popular', t('popular')], ...['asia', 'oceania', 'north-america', 'europe', 'middle-east'].map((id) => [id, tRegion(regionById(id)).name])];
    $('#destTabs').innerHTML = tabsDef.map(([id, n]) => `<button data-d="${id}"${id === destTab ? ' class="on"' : ''}>${esc(n)}</button>`).join('');
    $$('#destTabs button').forEach((b) => b.onclick = () => { destTab = b.dataset.d; renderDestTabs(); });
    const cards = destTab === 'popular'
      ? POPULAR.map((p) => {
        const [cid, city] = p.split(':');
        const c = countryById(cid);
        return city
          ? { href: `#/explore/all/${c.region}/${c.id}/${slug(city)}`, img: cityImg(city, c), name: tCity(city), sub: `${c.flag} ${tCountry(c)}` }
          : { href: `#/explore/all/${c.region}/${c.id}`, img: c.img, name: tCountry(c), sub: `${c.flag} ${tSub(c.sub)}` };
      })
      : D.countries.filter((c) => c.region === destTab).map((c) => ({ href: `#/explore/all/${c.region}/${c.id}`, img: c.img, name: tCountry(c), sub: `${c.flag} ${tSub(c.sub)}` }));
    $('#destGrid').innerHTML = cards.map((c, i) => `
      <a class="dest" href="${c.href}" style="animation-delay:${i * 30}ms">
        <img src="${esc(c.img)}" alt="${esc(c.name)}" loading="lazy" onerror="this.remove()">
        <span class="dest-name"><b>${esc(c.name)}</b><small>${esc(c.sub)}</small></span>
      </a>`).join('');
  }
  function countUp() {
    const els = $$('.stat-num');
    const run = (el) => {
      const to = +el.dataset.to, dec = +el.dataset.dec, suf = el.dataset.suf;
      const t0 = performance.now(), dur = 1400;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = (to * e).toFixed(dec) + suf;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
    const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } }), { threshold: .4 });
    els.forEach((el) => io.observe(el));
  }

  $('#fNews').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = String(new FormData(e.target).get('email') || '').trim();
    if (!validEmail(email)) { toast(t('msgValidEmail')); return; }
    const list = store.get('lv_news', []);
    if (!list.includes(email)) { list.push(email); BE.sendInquiry('newsletter', { email, lang: S.lang }); }
    store.set('lv_news', list);
    e.target.reset();
    toast(t('msgSubscribed'));
  });

  /* =======================================================================
     BOOKING FLOW (steps 02 → 04) – Airport Transfer / Private Driver Tour / Book My Cab
     ======================================================================= */
  let B = null; // current booking draft
  let step = 2;
  const priceCtx = (v) => ({
    svc: B.svc, dir: B.dir || null, country: B.country.id, airport: B.airport ? B.airport.code : null,
    city: B.city || null, dest: B.dest || null, hours: B.hours || null, vehicle: v ? v.id : null,
  });
  // route price (Prices tab) + automatic surcharges + extras the customer picked
  const quoteFor = (v) => {
    const base = PR.priceFor(priceCtx(v), { rules: PRICE_RULES, baseAud: v.price, baseOnsite: B.country.onsite, baseHours: 4 });
    return PR.withExtras(base, { ...priceCtx(v), date: B.date, time: B.time }, { extras: EXTRAS, surcharges: SURCHARGES, selected: B.extras || {}, lang: S.lang });
  };
  const priceOf = (v) => quoteFor(v).aud;
  const onsiteOf = (v) => quoteFor(v || B.vehicle).onsite;
  const extraLine = (l) => `${l.name}${l.qty > 1 ? ` × ${l.qty}` : ''}${l.percent ? ` (+${l.percent}%)` : ''}`;
  const onsiteText = (v) => tpl('onsiteTextTpl', { amt: fmt(onsiteOf(v), B.country.cur) });
  const SVC_LETTER = { airport: 'A', tour: 'P', cab: 'C' };
  const svcLabel = (svc) => (svc === 'airport' ? t('airport') : svc === 'tour' ? t('tour') : t('cab'));

  // a booking draft survives the login redirect and a cancelled payment page
  const DRAFT_KEY = 'lv_draft';
  const draftOf = (b) => ({
    svc: b.svc, dir: b.dir || null, date: b.date, time: b.time, airport: b.airport ? b.airport.code : null, dest: b.dest || null, city: b.city || null,
    country: b.country.id, hours: b.hours || null, pickup: b.pickup || null, dropoff: b.dropoff || null, pax: b.pax, bags: b.bags,
    vehicle: b.vehicle ? b.vehicle.id : null, contact: b.contact, pay: b.pay, extras: b.extras || {},
  });
  function fromDraft(d) {
    const country = countryById(d.country);
    const vehicle = D.vehicles.find((v) => v.id === d.vehicle) || null;
    if (!country || !vehicle) return null;
    return { ...d, country, vehicle, airport: d.airport ? AIRPORTS.find((a) => a.code === d.airport) : null };
  }
  const saveDraft = () => store.set(DRAFT_KEY, { b: draftOf(B), ts: Date.now() }, sessionStorage);
  const clearDraft = () => store.del(DRAFT_KEY, sessionStorage);
  function readDraft() {
    const d = store.get(DRAFT_KEY, null, sessionStorage);
    if (!d || Date.now() - d.ts > 6 * 3600e3) return null;
    return fromDraft(d.b);
  }

  function setStepOneLabel() {
    $('#steps li[data-s="1"] span').textContent = B.svc === 'tour' ? t('stepLabelTour') : B.svc === 'cab' ? t('stepLabelCab') : t('stepLabelTransfer');
  }
  function startFlow(data, atStep = 2) {
    B = { contact: null, vehicle: null, pay: null, ...data };
    step = atStep;
    $('#flow').hidden = false;
    $('#fab').classList.add('hide');
    document.body.style.overflow = 'hidden';
    P.close();
    setStepOneLabel();
    renderStep();
    history.pushState({ flow: true }, '', location.href);
  }
  function closeFlow(fromPop) {
    if ($('#flow').hidden) return;
    $('#flow').hidden = true;
    $('#fab').classList.remove('hide');
    document.body.style.overflow = '';
    if (!fromPop && history.state && history.state.flow) history.back();
  }
  $('#flowClose').onclick = () => closeFlow();

  function orderInfo() {
    const lines = [[t('olService'), svcLabel(B.svc)]];
    if (B.svc === 'airport') lines.pop();
    if (B.svc === 'airport') {
      const air = `${B.airport.name} (${B.airport.code})`;
      lines.push([t('olService'), t(B.dir === 'dropoff' ? 'dirDropoff' : 'dirPickup')]);
      lines.push(B.dir === 'dropoff' ? [t('olFrom'), tCity(B.dest)] : [t('olFrom'), air]);
      lines.push(B.dir === 'dropoff' ? [t('olTo'), air] : [t('olTo'), tCity(B.dest)]);
    }
    if (B.svc === 'tour') lines.push([t('olCity'), `${tCity(B.city)}, ${tCountry(B.country)}`], [t('olDuration'), tpl('durationHoursTpl', { n: B.hours })]);
    if (B.svc === 'cab') lines.push([t('olCity'), `${tCity(B.city)}, ${tCountry(B.country)}`], [t('olFrom'), B.pickup], [t('olTo'), B.dropoff]);
    lines.push([t('olDate'), `${fDate(B.date)} · ${fTime(B.time)}`], [t('olPassengers'), B.pax], [t('olLuggage'), B.bags]);
    if (B.vehicle) lines.push([t('olVehicle'), tVehicle(B.vehicle)]);
    if (B.contact) lines.push([t('olName'), B.contact.name]);
    if (B.vehicle) {
      quoteFor(B.vehicle).lines.forEach((l) => lines.push([extraLine(l), [l.aud ? `+ ${fmtAUD(l.aud)}` : '', l.onsite ? `+ ${fmt(l.onsite, B.country.cur)}` : ''].filter(Boolean).join(' · ')]));
      lines.push([t('olPayNow'), fmtAUD(priceOf(B.vehicle), true)], [t('olPayToDriver'), fmt(onsiteOf(), B.country.cur)]);
    }
    return `<div class="box"><h3>${esc(t('orderInfoTitle'))}</h3><ul class="order-list">${lines.map(([k, v]) => `<li><span>${esc(k)}</span><span>${esc(v)}</span></li>`).join('')}</ul></div>`;
  }

  function renderStep() {
    if (!B) return;
    $$('#steps li').forEach((li) => {
      const s = +li.dataset.s;
      li.classList.toggle('done', s < step);
      li.classList.toggle('on', s === step);
    });
    const body = $('#flowBody');
    if (step === 2) body.innerHTML = stepVehicles();
    if (step === 3) body.innerHTML = stepContact();
    if (step === 4) body.innerHTML = stepPayment();
    body.scrollTop = 0;
    initSteppers(body);
    bindStep();
  }

  function stepVehicles() {
    const cards = D.vehicles.map((v) => {
      const fits = v.pax >= B.pax && v.bags >= B.bags;
      const vName = tVehicle(v);
      const vDesc = tVehicleDesc(v);
      return `<div class="veh${fits ? '' : ' na'}${B.vehicle && B.vehicle.id === v.id ? ' on' : ''}">
        <div class="veh-img"><img src="${esc(v.img)}" alt="${esc(vName)}" onerror="this.onerror=null;this.src='assets/img/vehicle-minivan.svg'"></div>
        <div>
          <h4>${esc(vName)}</h4>
          <div class="veh-meta"><span>${icon('i-users')} ${esc(tpl('passengerCountTpl', { n: v.pax }))}</span><span>${icon('i-luggage')} ${esc(tpl('baggageCountTpl', { n: v.bags }))}</span></div>
          <p class="veh-desc">${esc(vDesc)}<br>${esc(v.models)}</p>
        </div>
        <div class="veh-price">
          <p class="p1">${esc(t('payNowColonLabel'))} <b>${fmtAUD(priceOf(v))}</b><span class="paynote">(${esc(onsiteText(v))})</span>${approx(priceOf(v))}
            ${quoteFor(v).lines.filter((l) => l.type === 'surcharge').map((l) => `<span class="paynote surch">${esc(tpl('inclSurchargeTpl', { name: extraLine(l) }))}</span>`).join('')}</p>
          ${!fits ? `<span class="paynote">${esc(t('tooSmallForGroup'))}</span>`
            : priceOf(v) > 0 ? `<button class="btn btn-green" data-veh="${v.id}">${esc(t('orderBtn'))}</button>`
            : `<button class="btn btn-light" data-chat>${esc(t('priceOnRequest'))}</button>`}
        </div>
      </div>`;
    }).join('');
    return `<div class="flow-layout two"><div>${cards}<div class="flow-actions"><button class="btn btn-light" data-back>${icon('i-left')} ${esc(t('back'))}</button></div></div>${orderInfo()}</div>`;
  }

  function stepContact() {
    const c = B.contact || {};
    const msgs = ['WhatsApp', 'KakaoTalk', 'Zalo', 'WeChat', 'Line'];
    return `<div class="flow-layout two"><form class="box" id="contactForm" novalidate>
      <h3>${esc(t('contactInfoTitle'))}</h3>
      <div class="form-grid">
        <div class="f-row"><label for="cName">${esc(t('fullNameFieldLabel'))}</label><input id="cName" name="name" required maxlength="100" autocomplete="name" value="${esc(c.name || (S.user && S.user.name) || '')}"></div>
        <div class="f-row"><label for="cEmail">${esc(t('emailAddressLabel'))}</label><input id="cEmail" type="email" name="email" required maxlength="200" autocomplete="email" value="${esc(c.email || (S.user && S.user.email) || '')}">
          <div id="email2Wrap"${c.email2 ? '' : ' hidden'} style="margin-top:8px"><input type="email" name="email2" maxlength="200" placeholder="${esc(t('additionalEmailPh'))}" value="${esc(c.email2)}"></div>
          <button type="button" class="add-link" id="addEmail"${c.email2 ? ' hidden' : ''}>${esc(t('addEmailLink'))}</button></div>
        ${B.svc === 'airport' ? `<div class="f-row"><label for="cFlight">${esc(t('flightNumberLabel'))}</label><input id="cFlight" name="flight" required maxlength="10" placeholder="e.g. KE401" value="${esc(c.flight)}" style="text-transform:uppercase"></div>` : ''}
        <div class="f-row"><label>${esc(t('messengerLabel'))} <small style="font-weight:500">${esc(t('selectOneOrMore'))}</small></label>
          <div class="checks">${msgs.map((m) => `<label><input type="checkbox" name="messenger" value="${m}"${(c.messenger || []).includes(m) ? ' checked' : ''}>${m}</label>`).join('')}</div></div>
        <div class="f-row"><label for="cPhone">${esc(t('phoneFieldLabel'))}</label><input id="cPhone" type="tel" name="phone" required maxlength="40" autocomplete="tel" placeholder="+61 400 000 000" value="${esc(c.phone)}"></div>
        ${B.svc === 'cab' ? '' : `<div class="f-row"><label for="cHotel">${esc(t('hotelFieldLabel'))}</label><textarea id="cHotel" name="hotel" required maxlength="300" placeholder="${esc(t('hotelFieldPh'))}">${esc(c.hotel)}</textarea></div>`}
        ${PR.availableExtras(EXTRAS, { svc: B.svc }).length ? `<div class="f-row"><label>${esc(t('extrasLabel'))} <small style="font-weight:500">${esc(t('extrasOptional'))}</small></label>
          <div class="extras">${PR.availableExtras(EXTRAS, { svc: B.svc }).map((x) => `<div class="extra-row"><span>${esc(PR.nameOf(x, S.lang))}<small>+ ${fmtAUD(Number(x.aud) || 0)} ${esc(t('perItem'))}</small></span>
            <div class="stepper" data-name="extra_${esc(x.id)}" data-min="0" data-max="${Number(x.max) || 4}" data-val="${(B.extras || {})[x.id] || 0}"></div></div>`).join('')}</div></div>` : ''}
        <div class="f-row"><label for="cInfo">${esc(t('additionalInfoLabel'))}</label><textarea id="cInfo" name="info" maxlength="1000" placeholder="${esc(t('additionalInfoPh'))}">${esc(c.info)}</textarea></div>
      </div>
      <div class="flow-actions"><button type="button" class="btn btn-light" data-back>${icon('i-left')} ${esc(t('back'))}</button><button class="btn btn-green" type="submit">${esc(t('continue'))}</button></div>
    </form>${orderInfo()}</div>`;
  }

  function stepPayment() {
    const total = priceOf(B.vehicle);
    if (B.pay && !PAY_METHODS.includes(B.pay)) B.pay = null;
    return `<div class="flow-layout two"><div class="box">
      <p class="total">${esc(tpl('totalPaymentNowTpl', { amt: fmtAUD(total, true) }))}</p>
      <p class="total-sub">(${esc(onsiteText())})${approx(total)}</p>
      ${S.user ? '' : `<p class="notice-inline">${icon('i-user')} ${esc(t('msgLoginToPay'))}</p>`}
      <p style="font-weight:600;margin-bottom:10px">${esc(t('choosePaymentMethod'))}</p>
      <div class="pay-grid">${PAY_METHODS.map((p) => `<button type="button" class="pay-opt${B.pay === p ? ' on' : ''}" data-pay="${esc(p)}">${esc(tx(`pay_${slug(p).replace(/-/g, '_')}`, p))}</button>`).join('')}</div>
      <div class="flow-actions"><button class="btn btn-light" data-back>${icon('i-left')} ${esc(t('back'))}</button><button class="btn btn-green" id="payBtn"${B.pay ? '' : ' disabled'}>${esc(S.user ? tpl('payBtnTpl', { amt: fmtAUD(total, true) }) : t('loginAndPayBtn'))}</button></div>
      <p class="legal-small">${tpl('legalPayAgreeTpl', { link: `<a href="#/policies" target="_blank">${esc(t('refundPolicyLinkText'))}</a>` })}</p>
    </div>${orderInfo()}</div>`;
  }

  function bindStep() {
    const body = $('#flowBody');
    $$('[data-back]', body).forEach((b) => b.onclick = () => { if (step === 2) closeFlow(); else { step--; renderStep(); } });
    $$('[data-veh]', body).forEach((b) => b.onclick = () => { B.vehicle = D.vehicles.find((v) => v.id === b.dataset.veh); step = 3; renderStep(); });
    const form = $('#contactForm');
    if (form) {
      $('#addEmail').onclick = (e) => { $('#email2Wrap').hidden = false; e.target.hidden = true; $('#email2Wrap input').focus(); };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        $$('.err', form).forEach((x) => x.remove());
        const f = new FormData(form);
        const c = { name: f.get('name').trim(), email: f.get('email').trim(), email2: (f.get('email2') || '').trim(), flight: (f.get('flight') || '').trim().toUpperCase(), messenger: f.getAll('messenger'), phone: f.get('phone').trim(), hotel: (f.get('hotel') || '').trim(), info: f.get('info').trim() };
        const errs = [];
        if (c.name.length < 2) errs.push(['name', t('msgFullName')]);
        if (!validEmail(c.email)) errs.push(['email', t('msgValidEmail')]);
        if (c.email2 && !validEmail(c.email2)) errs.push(['email2', t('msgValidEmail')]);
        if (B.svc === 'airport' && !/^[A-Z0-9]{2}\s?\d{1,4}[A-Z]?$/.test(c.flight)) errs.push(['flight', t('msgValidFlight')]);
        if (!c.messenger.length) errs.push(['messenger', t('msgChooseMessenger')]);
        if (c.phone.replace(/\D/g, '').length < 7) errs.push(['phone', t('msgPhoneCountryCode')]);
        if (B.svc !== 'cab' && c.hotel.length < 5) errs.push(['hotel', t('msgHotelAddress')]);
        if (errs.length) {
          errs.forEach(([n, m]) => { const el = form.querySelector(`[name=${n}]`); el.closest('.f-row').insertAdjacentHTML('beforeend', `<p class="err">${esc(m)}</p>`); });
          form.querySelector(`[name=${errs[0][0]}]`).focus();
          return;
        }
        B.extras = {};
        PR.availableExtras(EXTRAS, { svc: B.svc }).forEach((x) => { const n = +f.get(`extra_${x.id}`) || 0; if (n) B.extras[x.id] = n; });
        B.contact = c; step = 4; renderStep();
      });
    }
    $$('[data-pay]', body).forEach((b) => b.onclick = () => { B.pay = b.dataset.pay; renderStep(); });
    const pay = $('#payBtn');
    if (pay) pay.onclick = () => {
      // payment is for signed-in customers only — keep the draft and come back to this step after login
      if (!S.user) {
        saveDraft();
        store.set('lv_after_login', '#/resume', sessionStorage);
        closeFlow();
        setTimeout(() => { location.hash = '#/login'; }, 30);
        return;
      }
      $('#confirmText').innerHTML = tpl('confirmTextTpl', { amt: `<b>${fmtAUD(priceOf(B.vehicle), true)}</b>`, method: esc(tx(`pay_${slug(B.pay).replace(/-/g, '_')}`, B.pay)), date: esc(fDate(B.date)), onsite: `<b>${fmt(onsiteOf(), B.country.cur)}</b>` });
      $('#confirmYes').disabled = false;
      $('#confirmYes').textContent = t('confirmModalConfirm');
      $('#confirmModal').hidden = false;
    };
  }
  $('#confirmNo').onclick = () => { $('#confirmModal').hidden = true; };
  $('#confirmYes').onclick = async () => {
    const btn = $('#confirmYes');
    btn.disabled = true;
    btn.textContent = t('msgRedirectingToPayment');
    try {
      saveDraft();
      const res = await BE.createCheckout({ ...draftOf(B), lang: S.lang, displayCurrency: S.cur });
      location.href = res.url;
    } catch (e) {
      btn.disabled = false;
      btn.textContent = t('confirmModalConfirm');
      $('#confirmModal').hidden = true;
      toast(e.message === 'backendRequired' ? t('msgServiceUnavailable') : tx(`err_${e.message}`, t('msgPaymentError')));
    }
  };

  async function updateBadge() {
    const n = S.user ? (await BE.myBookings()).length : 0;
    const b = $('#cartBadge');
    b.textContent = n; b.hidden = !n;
  }

  /* =======================================================================
     ROUTER (sub pages) – a page may return HTML, a Promise of HTML, or null
     ======================================================================= */
  const page = $('#page'), home = $('#home'), pb = $('#pageBody');
  let homeScroll = 0;
  let navDepth = 0;
  let routeSeq = 0;

  window.addEventListener('popstate', () => { if (!$('#flow').hidden) closeFlow(true); });
  window.addEventListener('hashchange', () => { navDepth++; route(); });
  $('#pageBack').onclick = () => { if (navDepth > 0) history.back(); else location.hash = ''; };

  async function route() {
    const seq = ++routeSeq;
    P.close();
    const h = decodeURIComponent(location.hash || '');
    if (!h.startsWith('#/')) {
      const wasSub = !page.hidden;
      page.hidden = true; home.hidden = false; document.body.classList.remove('subpage');
      if (wasSub) window.scrollTo(0, homeScroll);
      const anchor = h.length > 1 && document.getElementById(h.slice(1));
      if (anchor) anchor.scrollIntoView({ behavior: 'smooth' });
      onScroll();
      return;
    }
    if (page.hidden) homeScroll = window.scrollY;
    const parts = h.slice(2).split('/').filter(Boolean);
    const [p0] = parts;
    const handler = PAGES[p0] || PAGES.notfound;
    let html = handler(parts.slice(1));
    if (html && typeof html.then === 'function') {
      show(`<div class="wrap empty"><p>${esc(t('loadingText'))}</p></div>`);
      html = await html;
      if (seq !== routeSeq) return;
    }
    if (html === null) return; // page handled navigation itself
    show(html);
    if (handler.bind) handler.bind(parts.slice(1));
    initSteppers(pb);
  }
  function show(html) {
    pb.innerHTML = html;
    home.hidden = true; page.hidden = false; document.body.classList.add('subpage');
    window.scrollTo(0, 0);
    onScroll();
  }

  const crumbs = (items) => `<nav class="crumbs">${items.map(([label, href], i) => (href && i < items.length - 1 ? `<a href="${href}">${esc(label)}</a>` : `<span>${esc(label)}</span>`)).join('<span>›</span>')}</nav>`;
  const cardLink = (href, img, name, sub) => `<a class="card-link" href="${href}"><img src="${esc(img)}" alt="${esc(name)}" loading="lazy" onerror="this.remove()"><span>${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></a>`;
  const SVC_NAME = { all: 'All services', airport: 'Airport Transfer', tour: 'Private Driver Tour' };
  const airportsLabel = (n) => (S.lang === 'en' ? `${n} airport${n > 1 ? 's' : ''}` : tpl('airportsCountTpl', { n }));
  const loginGate = (msgKey) => `<div class="wrap auth login-gate"><h1>${esc(t('login'))}</h1><p>${esc(t(msgKey))}</p><a class="btn btn-green btn-block" href="#/login">${esc(t('logInBtn'))}</a></div>`;
  const bookingCard = (b) => `<div class="bk">
      <div class="bk-top"><div><div class="bk-no">${esc(b.no || '')}</div><div style="font-weight:600">${esc(svcLabel(b.svc))}</div></div>
      <span class="status ${statusClass(b.status)}">${esc(statusLabel(b.status))}</span></div>
      <div class="bk-lines">
        <span>${icon('i-cal')} ${esc(fDate(b.date))} · ${esc(fTime(b.time))}</span>
        <span>${esc(b.svc === 'tour' ? tpl('bkHoursTpl', { city: tCity(b.city), n: b.hours }) : `${b.from} → ${b.svc === 'airport' ? tCity(b.to) : b.to}`)}</span>
        <span>${esc(tpl('bkPaxBagsTpl', { veh: b.vehicleId ? tVehicle({ id: b.vehicleId, name: b.vehicle }) : b.vehicle, pax: b.pax, bags: b.bags }))}</span>
        <span>${esc(tpl('bkPaidTpl', { amt: fmtAUD(b.aud, true) }))}${S.cur !== 'AUD' ? ` (≈ ${conv(b.aud)})` : ''} · ${esc(tpl('bkToDriverTpl', { amt: b.onsite }))}</span>
        <span>${esc(tpl('bkPointsTpl', { pts: (b.points || 0).toLocaleString('en-US') }))}</span>
      </div></div>`;

  const PAGES = {
    notfound: () => `<div class="wrap empty"><h1 class="page-title">${esc(t('pageNotFoundTitle'))}</h1><p>${esc(t('pageNotFoundText'))}</p><p style="margin-top:18px"><a class="btn btn-green" href="#">${esc(t('goHomeBtn'))}</a></p></div>`,

    go: ([tab]) => { setTimeout(() => goTab(tab || 'airport'), 0); return null; },

    resume: () => {
      setTimeout(() => {
        history.replaceState(null, '', location.pathname + location.search);
        route();
        const d = readDraft();
        if (d) startFlow(d, d.contact ? 4 : d.vehicle ? 3 : 2);
      }, 0);
      return null;
    },

    services: () => `<div class="wrap"><h1 class="page-title">${esc(t('ourServices'))}</h1><p class="lead">${esc(t('servicesLeadText'))}</p>
      <div class="cards">${D.services.map((s) => cardLink(svcHref(s.id), s.img, tx(s.id, s.title), tx(`service_${s.id}_text`, s.text))).join('')}</div></div>`,

    /* site search: #/search/{query} – destinations, cities, airports and products on this site */
    search: ([q = '']) => {
      const query = norm(q.trim());
      const hit = (...f) => query && f.some((x) => norm(x).includes(query));
      const regions = D.regions.filter((r) => hit(r.name, tRegion(r).name));
      const countries = D.countries.filter((c) => hit(c.name, tCountry(c), c.sub, tSub(c.sub)));
      const cities = CITIES.filter((c) => hit(c.city, tCity(c.city)) || countries.includes(c.country));
      const airports = AIRPORTS.filter((a) => hit(a.code, a.name, a.city, tCity(a.city), a.country.name, tCountry(a.country)));
      const services = D.services.filter((s) => hit(s.title, tx(s.id, s.title), s.text, tx(`service_${s.id}_text`, s.text)));
      const cityHref = (c) => `#/explore/all/${c.country.region}/${c.country.id}/${slug(c.city)}`;
      const groups = [
        [t('destinations'), [...regions.map((r) => cardLink(`#/explore/all/${r.id}`, r.img, tRegion(r).name, tRegion(r).desc)), ...countries.map((c) => cardLink(`#/explore/all/${c.region}/${c.id}`, c.img, `${c.flag} ${tCountry(c)}`, tSub(c.sub)))]],
        [t('airport'), airports.map((a) => cardLink(`${cityHref({ city: a.city, country: a.country })}/at-${a.code.toLowerCase()}`, cityImg(a.city, a.country), tpl('airportTransferTitleTpl', { name: a.name, code: a.code }), `${tCity(a.city)}, ${tCountry(a.country)}`))],
        [t('tour'), cities.map((c) => cardLink(`${cityHref(c)}/tour`, cityImg(c.city, c.country), tpl('cityTourTitleTpl', { city: tCity(c.city) }), `${c.country.flag} ${tCountry(c.country)}`))],
        [t('services'), services.map((s) => cardLink(svcHref(s.id), s.img, tx(s.id, s.title), tx(`service_${s.id}_text`, s.text)))],
      ].filter(([, items]) => items.length);
      const total = groups.reduce((n, [, items]) => n + items.length, 0);
      return `<div class="wrap"><h1 class="page-title">${esc(t('search'))}</h1>
        <form class="search-bar" id="searchPageForm"><input name="q" value="${esc(q)}" placeholder="${esc(t('siteSearchPh'))}" aria-label="${esc(t('search'))}" maxlength="80"><button class="btn btn-green" type="submit">${icon('i-search')} ${esc(t('search'))}</button></form>
        ${query ? `<p class="lead">${esc(tpl('searchResultsTpl', { n: total, q }))}</p>` : ''}
        ${groups.map(([title, items]) => `<section class="search-group"><h2>${esc(title)}</h2><div class="cards">${items.slice(0, 24).join('')}</div></section>`).join('')}
        ${query && !total ? `<div class="empty">${icon('i-search')}<p>${esc(t('searchNoResults'))}</p><p style="margin-top:16px"><button class="btn btn-green" data-chat>${esc(t('chatWithUs'))}</button></p></div>` : ''}
      </div>`;
    },

    /* explore hierarchy: #/explore/{svc}/{region}/{country}/{city}/{product} */
    explore: ([svc = 'all', regionId, countryId, citySlug, prodId]) => {
      if (!SVC_NAME[svc]) svc = 'all';
      const base = `#/explore/${svc}`;
      const svcTabs = `<div class="svc-tabs">${Object.keys(SVC_NAME).map((k) => `<a data-replace href="${location.hash.replace(`/explore/${svc}`, `/explore/${k}`)}"${k === svc ? ' class="on"' : ''}>${esc(k === 'all' ? t('exploreWorldwide') : t(k))}</a>`).join('')}</div>`;
      const trail = [[svc === 'all' ? t('exploreWorldwide') : t(svc), base]];
      if (!regionId) {
        return `<div class="wrap">${crumbs(trail)}<h1 class="page-title">${esc(svc === 'all' ? t('exploreWorldwide') : t(svc))}</h1>${svcTabs}
          <div class="cards">${D.regions.map((r) => { const tr = tRegion(r); return cardLink(`${base}/${r.id}`, r.img, tr.name, tr.desc); }).join('')}</div></div>`;
      }
      const region = regionById(regionId);
      if (!region) return PAGES.notfound();
      const trRegion = tRegion(region);
      trail.push([trRegion.name, `${base}/${region.id}`]);
      if (!countryId) {
        const cs = D.countries.filter((c) => c.region === region.id);
        return `<div class="wrap">${crumbs(trail)}
          <div class="page-hero"><img src="${esc(region.img)}" alt=""><div><h1>${esc(trRegion.name)}</h1><p>${esc(trRegion.desc)}</p></div></div>${svcTabs}
          <div class="cards">${cs.map((c) => cardLink(`${base}/${region.id}/${c.id}`, c.img, `${c.flag} ${tCountry(c)}`, airportsLabel(c.airports.length))).join('')}</div>
          <p style="margin-top:24px"><button class="btn btn-green" data-go-tab="airport">${esc(t('getQuote'))}</button></p></div>`;
      }
      const country = countryById(countryId);
      if (!country) return PAGES.notfound();
      trail.push([tCountry(country), `${base}/${region.id}/${country.id}`]);
      const cities = [...new Set([...country.airports.map((a) => a.city), ...(country.extraCities || [])])];
      if (!citySlug) {
        return `<div class="wrap">${crumbs(trail)}
          <div class="page-hero"><img src="${esc(country.img)}" alt=""><div><h1>${country.flag} ${esc(tCountry(country))}</h1><p>${esc(tpl('citiesCountTpl', { n: cities.length }))}</p></div></div>${svcTabs}
          <div class="cards">${cities.map((c) => cardLink(`${base}/${region.id}/${country.id}/${slug(c)}`, cityImg(c, country), tCity(c), tCountry(country))).join('')}</div></div>`;
      }
      const city = cities.find((c) => slug(c) === citySlug);
      if (!city) return PAGES.notfound();
      trail.push([tCity(city), `${base}/${region.id}/${country.id}/${citySlug}`]);
      const prods = productsFor(svc, country, city);
      if (!prodId) {
        return `<div class="wrap">${crumbs(trail)}
          <div class="page-hero"><img src="${esc(cityImg(city, country))}" alt=""><div><h1>${esc(tCity(city))}</h1><p>${country.flag} ${esc(tCountry(country))}</p></div></div>${svcTabs}
          <div class="cards">${prods.map((p) => cardLink(`${base}/${region.id}/${country.id}/${citySlug}/${p.id}`, p.img, p.title, tpl('fromPriceOnsiteTpl', { price: fmtAUD(p.from) }))).join('')}</div></div>`;
      }
      const p = productsFor('all', country, city).find((x) => x.id === prodId);
      if (!p) return PAGES.notfound();
      trail.push([p.title]);
      return productPage(p, trail, country, city);
    },

    cart: async () => {
      if (!S.user) return loginGate('msgLoginToSeeBookings');
      const list = await BE.myBookings();
      const totalAUD = list.reduce((s, b) => s + b.aud, 0);
      const pts = list.reduce((s, b) => s + (b.points || 0), 0);
      return `<div class="wrap"><h1 class="page-title">${esc(t('yourCartTitle'))}</h1>
        <div class="cart-sum">
          <div class="sum-card pts"><small>${esc(t('yourPointLabel'))}</small><b>${pts.toLocaleString('en-US')} P</b><span style="font-size:13px;opacity:.8">≈ AUD ${(pts / D.points.displayMultiplier).toFixed(2)}</span></div>
          <div class="sum-card"><small>${esc(t('totalPaidLabel'))}</small><b>${conv(totalAUD)}</b><span style="font-size:13px;color:var(--muted)">${S.cur === 'AUD' ? esc(t('chargedInAUD')) : esc(tpl('chargedTpl', { amt: fmtAUD(totalAUD, true) }))}</span></div>
        </div>
        <h2 style="font-size:20px;margin:26px 0 12px">${esc(t('paymentHistoryTitle'))}</h2>
        ${list.length ? list.map(bookingCard).join('')
          : `<div class="empty">${icon('i-bag')}<p>${esc(t('emptyCart'))}</p><p style="margin-top:16px"><button class="btn btn-green" data-go-tab="airport">${esc(t('planTrip'))}</button></p></div>`}
        <div class="info-item" style="margin-top:20px"><h4 aria-level="2">${icon('i-gift')} ${esc(t('howPointWorksTitle'))}</h4><p>${esc(t('howPointWorksText'))}</p></div>
      </div>`;
    },

    /* #/thanks/b/{bookingId} – where the payment page returns to */
    thanks: async ([, id]) => {
      clearDraft();
      const bk = await BE.getBooking(id || '');
      const waiting = !bk || !bk.no;
      updateBadge();
      return `<div class="wrap thanks"><div class="thanks-ic">${icon('i-check')}</div>
        <h1 class="page-title">${esc(t('paymentCompleteTitle'))}</h1>
        <p style="color:var(--ink-2)" id="thanksRef">${waiting ? esc(t('msgConfirmingPayment'))
          : bk ? `${tpl('bookingRefTpl', { no: `<b>${esc(bk.no)}</b>` })} · <span class="status ${statusClass(bk.status)}">${esc(statusLabel(bk.status))}</span>` : ''}</p>
        <p class="msg">${esc(t(bk && bk.status === 'Confirmed' ? 'thanksMsgConfirmed' : 'thanksMsg'))}</p>
        <div class="flow-actions"><a class="btn btn-light" href="#">${esc(t('homeLabel'))}</a><a class="btn btn-green" href="#/cart">${esc(t('cart'))}</a></div>
        <p class="legal-small" style="margin-top:18px">${tpl('questionsTpl', { email: esc(D.company.staffEmail) })} · <a href="#" data-chat>${esc(t('chatWithUs'))}</a></p></div>`;
    },

    login: () => {
      if (S.user) { setTimeout(() => { location.hash = '#/account'; }, 0); return null; }
      const paying = !!readDraft();
      return `<div class="wrap auth">
        <h1>${esc(t('welcomeBackTitle'))}</h1><p>${esc(t('loginSubtitle'))}</p>
        ${paying ? `<p class="notice">${esc(t('msgLoginToPay'))}</p>` : ''}
        <div class="social-btns"><button class="social-btn google" id="googleBtn" type="button">${icon('b-google')}${esc(t('continueWithGoogle'))}</button></div>
        <div class="or">${esc(t('orUseEmail'))}</div>
        <div class="seg-tabs"><button class="on" data-mode="login">${esc(t('logInBtn'))}</button><button data-mode="signup">${esc(t('signUpTab'))}</button></div>
        <form id="authForm" class="form-grid" novalidate>
          <div class="f-row" id="nameRow" hidden><label for="aName">${esc(t('fullNameFieldLabel2'))}</label><input id="aName" name="name" maxlength="100" autocomplete="name"></div>
          <div class="f-row"><label for="aEmail">${esc(t('formEmail'))}</label><input id="aEmail" type="email" name="email" required maxlength="200" autocomplete="email"></div>
          <div class="f-row pw"><label for="aPw">${esc(t('passwordLabel'))}</label><input id="aPw" type="password" name="pw" required minlength="6" maxlength="72" autocomplete="current-password"><button type="button" id="pwEye" aria-label="${esc(t('ariaShowPassword'))}" style="top:calc(50% + 12px)">${icon('i-eye')}</button></div>
          <div class="row-between"><label><input type="checkbox" name="remember" checked> ${esc(t('rememberMe'))}</label><button type="button" id="forgot">${esc(t('forgotPassword'))}</button></div>
          <button class="btn btn-green btn-block" type="submit" id="authSubmit">${esc(t('logInBtn'))}</button>
        </form></div>`;
    },

    /* after the link in the confirmation e-mail (see handleEmailLink) */
    /* after the link in a confirmation / reset e-mail (see handleEmailLink) */
    confirmed: () => {
      const res = store.get('lv_confirm_result', null, sessionStorage) || { kind: 'invalid' };
      const draft = readDraft();
      const signedIn = !!S.user;
      // confirm → the account is confirmed (signed in here, or ready to log in elsewhere)
      const okConfirm = res.kind === 'confirm';
      const title = okConfirm ? 'confirmedTitle' : 'confirmLinkInvalidTitle';
      const text = okConfirm
        ? (signedIn ? tpl('confirmedTextTpl', { email: S.user.email }) : t('confirmedLoginText'))
        : t(res.kind === 'reset' ? 'resetLinkInvalid' : 'confirmLinkInvalid');
      const actions = okConfirm && signedIn
        ? `<a class="btn btn-green btn-block" href="${draft ? '#/resume' : '#/account'}">${esc(t(draft ? 'confirmContinueBooking' : 'confirmGoAccount'))}</a>
           <a class="btn btn-light btn-block" href="#">${esc(t('homeLabel'))}</a>`
        : `<a class="btn btn-green btn-block" href="#/login">${esc(t('logInBtn'))}</a>
           ${!okConfirm && store.get('lv_pending_email', null, sessionStorage) ? `<button class="btn btn-light btn-block" id="resendBtn2">${esc(t('resendConfirm'))}</button>` : ''}`;
      return `<div class="wrap thanks confirm-page">
        <div class="thanks-ic${okConfirm ? '' : ' warn'}">${icon(okConfirm ? 'i-check' : 'i-mail')}</div>
        <h1 class="page-title">${esc(t(title))}</h1>
        <p class="msg">${esc(text)}</p>
        <div class="flow-actions" style="flex-direction:column;max-width:340px;margin:22px auto 0">${actions}</div></div>`;
    },

    'reset-password': () => `<div class="wrap auth"><h1>${esc(t('newPasswordTitle'))}</h1>
      <form id="pwForm" class="form-grid" novalidate>
        <div class="f-row"><label for="nPw">${esc(t('passwordLabel'))}</label><input id="nPw" type="password" name="pw" required minlength="6" maxlength="72" autocomplete="new-password"></div>
        <button class="btn btn-green btn-block" type="submit">${esc(t('saveBtn'))}</button>
      </form></div>`,

    account: async () => {
      if (!S.user) { setTimeout(() => { location.hash = '#/login'; }, 0); return null; }
      const list = await BE.myBookings();
      const pts = list.reduce((s, b) => s + (b.points || 0), 0);
      return `<div class="wrap auth"><h1>${esc(tpl('helloTpl', { name: S.user.name || S.user.email }))}</h1><p>${esc(S.user.email)}</p>
        <div class="cart-sum"><div class="sum-card pts"><small>${esc(t('yourPointLabel'))}</small><b>${pts.toLocaleString('en-US')} P</b></div><div class="sum-card"><small>${esc(t('bookingsLabel'))}</small><b>${list.length}</b></div></div>
        <div class="form-grid"><a class="btn btn-light btn-block" href="#/cart">${icon('i-bag')} ${esc(t('cart'))}</a><button class="btn btn-dark btn-block" id="logout">${esc(t('logout'))}</button></div></div>`;
    },

    about: () => `<div class="wrap prose">
      <div class="page-hero"><img src="${esc(D.pageImg.about)}" alt=""><div><h1>${esc(t('about'))}</h1><p>${esc(D.company.tagline)}</p></div></div>
      <p>${esc(t('aboutIntro'))}</p>
      <h2>${esc(t('whatWeBelieveTitle'))}</h2><p>${esc(t('whatWeBelieveText'))}</p>
      <h2>${esc(t('whyChoose'))}</h2><ul>${D.why.map((w, i) => `<li><b>${esc(tx(`why_${i}_title`, w.title))}</b> – ${esc(tx(`why_${i}_text`, w.text))}</li>`).join('')}</ul>
      <p style="margin-top:24px"><button class="btn btn-green" data-go-tab="airport">${esc(t('planTrip'))}</button></p></div>`,

    destinations: () => `<div class="wrap"><h1 class="page-title">${esc(t('destinations'))}</h1><p class="lead">${esc(tpl('countriesAirportsGrowingTpl', { n: D.countries.length, m: AIRPORTS.length }))}</p>
      ${D.regions.map((r) => { const tr = tRegion(r); return `<h2 style="font-size:22px;margin:30px 0 4px"><a href="#/explore/all/${r.id}">${esc(tr.name)}</a></h2>
        <div class="cards">${D.countries.filter((c) => c.region === r.id).map((c) => cardLink(`#/explore/all/${r.id}/${c.id}`, c.img, `${c.flag} ${tCountry(c)}`, c.airports.map((a) => a.code).join(' · '))).join('')}</div>`; }).join('')}</div>`,

    contact: () => `<div class="wrap prose"><h1 class="page-title">${esc(t('contactUs'))}</h1>
      <div class="info-list">
        <div class="info-item"><h4 aria-level="2">${icon('i-mail')} ${esc(t('emailLabel'))}</h4><p><a href="mailto:${esc(D.company.email)}">${esc(D.company.email)}</a></p></div>
        <div class="info-item"><h4 aria-level="2">${icon('i-clock')} ${esc(t('hours'))}</h4><p>${esc(companyHours())}</p></div>
        <div class="info-item"><h4 aria-level="2">${icon('i-shield')} ${esc(t('emergencyContact'))}</h4><p><a href="mailto:${esc(D.company.staffEmail)}">${esc(D.company.staffEmail)}</a> · <a href="#" data-chat>${esc(t('chatWithUs'))}</a></p></div>
      </div>
      <h2>${esc(t('chatWithUs'))}</h2><div class="msg-grid">${messengerHTML('grid')}</div>
      <h2>${esc(t('sendMessageTitle'))}</h2>
      <form class="form-grid" id="contactPage" novalidate>
        <div class="f-row"><label for="ctName">${esc(t('formName'))}</label><input id="ctName" name="name" required maxlength="100"></div>
        <div class="f-row"><label for="ctEmail">${esc(t('formEmail'))}</label><input id="ctEmail" type="email" name="email" required maxlength="200"></div>
        <div class="f-row"><label for="ctMsg">${esc(t('formMessage'))}</label><textarea id="ctMsg" name="msg" required maxlength="3000"></textarea></div>
        <button class="btn btn-green" type="submit">${esc(t('sendBtn'))}</button>
      </form></div>`,

    partner: () => `<div class="wrap prose"><h1 class="page-title">${esc(t('partner'))}</h1>
      <p class="lead">${esc(t('partnerLead'))}</p>
      <form class="form-grid" id="partnerForm" style="margin-top:20px" novalidate>
        <div class="f-row"><label for="pName">${esc(t('partnerCompanyLabel'))}</label><input id="pName" name="name" required maxlength="120"></div>
        <div class="f-row"><label for="pType">${esc(t('partnerTypeLabel'))}</label><select id="pType" name="type" required><option value="Local driver">${esc(t('optLocalDriver'))}</option><option value="Transport company">${esc(t('optTransportCompany'))}</option><option value="Hotel / accommodation">${esc(t('optHotelAccommodation'))}</option><option value="Tour / activity operator">${esc(t('optTourOperator'))}</option><option value="Travel agency / affiliate">${esc(t('optTravelAgency'))}</option><option value="Other">${esc(t('optOther'))}</option></select></div>
        <div class="f-row"><label for="pCity">${esc(t('partnerCityLabel'))}</label><input id="pCity" name="city" required maxlength="120" placeholder="e.g. Osaka, Japan"></div>
        <div class="f-row"><label for="pFleet">${esc(t('partnerFleetLabel'))}</label><input id="pFleet" name="fleet" maxlength="200" placeholder="e.g. 2 × Toyota Alphard, 1 × HiAce"></div>
        <div class="f-row"><label for="pEmail">${esc(t('partnerEmailLabel'))}</label><input id="pEmail" type="email" name="email" required maxlength="200"></div>
        <div class="f-row"><label for="pPhone">${esc(t('partnerPhoneLabel'))}</label><input id="pPhone" name="phone" required maxlength="80" placeholder="WhatsApp, KakaoTalk, Zalo, Line…"></div>
        <div class="f-row"><label for="pMsg">${esc(t('partnerAboutLabel'))}</label><textarea id="pMsg" name="msg" maxlength="3000"></textarea></div>
        <button class="btn btn-green" type="submit">${esc(t('applyBtn'))}</button>
      </form></div>`,

    policies: ([which]) => `<div class="wrap prose"><h1 class="page-title">${esc(which === 'privacy' ? t('privacyPolicyTitle') : which === 'terms' ? t('termsOfUseTitle') : t('refundPolicyPageTitle'))}</h1>
      ${which === 'privacy' ? `<p>${tpl('privacyText', { email: `<a href="mailto:${esc(D.company.email)}">${esc(D.company.email)}</a>` })}</p>`
        : which === 'terms' ? `<p>${tpl('termsText', { email: `<a href="mailto:${esc(D.company.email)}">${esc(D.company.email)}</a>` })}</p>`
        : `<p>${esc(t('refundApplies'))}</p>
          <table class="tbl" style="margin-top:14px"><thead><tr><th>${esc(t('cancellationCol'))}</th><th>${esc(t('refundCol'))}</th></tr></thead><tbody>${D.refund.map((_, i) => `<tr><td>${esc(t(`refund_${i}_cond`))}</td><td>${esc(t(`refund_${i}_text`))}</td></tr>`).join('')}</tbody></table>
          <p style="margin-top:14px">${tpl('refundOnsiteNote', { email: `<a href="mailto:${esc(D.company.email)}">${esc(D.company.email)}</a>` })}</p>`}
      <p style="margin-top:18px"><a class="link-green" href="#/policies">${esc(t('refundPolicyPageTitle'))}</a> · <a class="link-green" href="#/policies/privacy">${esc(t('privacyPolicyTitle'))}</a> · <a class="link-green" href="#/policies/terms">${esc(t('termsOfUseTitle'))}</a></p></div>`,
  };

  // products for a city
  function productsFor(svc, country, city) {
    const list = [];
    const quote = (ctx, v) => PR.priceFor(ctx, { rules: PRICE_RULES, baseAud: v.price, baseOnsite: country.onsite, baseHours: 4 });
    const cheapest = (ctx) => {
      const xs = D.vehicles.map((v) => quote({ ...ctx, vehicle: v.id }, v).aud).filter((a) => a > 0);
      return xs.length ? Math.min(...xs) : 0;
    };
    const minPrice = Math.min(...D.vehicles.map((v) => v.price));
    if (svc !== 'tour') {
      country.airports.filter((a) => a.city === city).forEach(({ code, name }) => list.push({
        id: `at-${code.toLowerCase()}`, kind: 'airport', code, airportName: name, title: tpl('airportTransferTitleTpl', { name, code }),
        from: cheapest({ svc: 'airport', dir: 'pickup', country: country.id, airport: code }), img: cityImg(city, country),
      }));
    }
    if (svc !== 'airport') list.push({ id: 'tour', kind: 'tour', title: tpl('cityTourTitleTpl', { city: tCity(city) }), from: cheapest({ svc: 'tour', country: country.id, city, hours: TOUR_HOURS[0] }), img: cityImg(city, country) });
    return list;
  }

  function productPage(p, trail, country, city) {
    const isAT = p.kind === 'airport';
    return `<div class="wrap">${crumbs(trail)}
      <div class="prod">
        <div class="prod-gallery"><img src="${esc(p.img)}" alt="${esc(p.title)}"></div>
        <div class="prod-info">
          <h1>${esc(p.title)}</h1>
          <p class="prod-price">${esc(t('fromPriceLabel'))} <b>${fmtAUD(p.from)}</b> ${esc(t('payNowLabel'))}${approx(p.from)}<br>${esc(tpl('payOnsiteOnDayTpl', { amt: fmt(PR.priceFor({ svc: isAT ? 'airport' : 'tour', dir: isAT ? 'pickup' : null, country: country.id, airport: isAT ? p.code : null, city: isAT ? null : city, hours: isAT ? null : TOUR_HOURS[0] }, { rules: PRICE_RULES, baseAud: 0, baseOnsite: country.onsite, baseHours: 4 }).onsite, country.cur) }))}</p>
          <button class="btn btn-green btn-block" id="bookProd">${esc(t('bookNow'))}</button>
          <div class="info-list">
            ${isAT ? `<div class="info-item"><h4 aria-level="2">${icon('i-pin')} ${esc(t('howToMeetTitle'))}</h4><p>${esc(t('howToMeetText'))}</p></div>
            <div class="info-item"><h4 aria-level="2">${icon('i-clock')} ${esc(t('waitingTimeTitle'))}</h4><p>${esc(tpl('waitingTimeTextTpl', { code: p.code }))}</p></div>`
            : `<div class="info-item"><h4 aria-level="2">${icon('i-map')} ${esc(t('dayYourWayTitle'))}</h4><p>${esc(tpl('dayYourWayTextTpl', { city: tCity(city) }))}</p></div>
            <div class="info-item"><h4 aria-level="2">${icon('i-clock')} ${esc(t('hoursInfoTitle'))}</h4><p>${esc(tpl('hoursRangeTextTpl', { min: TOUR_HOURS[0], max: TOUR_HOURS[TOUR_HOURS.length - 1] }))}</p></div>`}
            <div class="info-item"><h4 aria-level="2">${icon('i-luggage')} ${esc(t('luggageTitle'))}</h4><p>${esc(t('luggageText'))}</p></div>
            <div class="info-item"><h4 aria-level="2">${icon('i-shield')} ${esc(t('refundPolicyTitle'))}</h4><ul>${D.refund.map((_, i) => `<li>${esc(t(`refund_${i}_cond`))}: ${esc(t(`refund_${i}_text`))}</li>`).join('')}</ul></div>
          </div>
        </div>
      </div></div>`;
  }
  PAGES.explore.bind = ([, , countryId, citySlug, prodId]) => {
    const btn = $('#bookProd');
    if (!btn) return;
    const country = countryById(countryId);
    const cities = [...new Set([...country.airports.map((a) => a.city), ...(country.extraCities || [])])];
    const city = cities.find((c) => slug(c) === citySlug);
    btn.onclick = () => {
      if (prodId === 'tour') {
        goTab('tour');
        $('#fTour [name=city]').value = `${tCity(city)}, ${tCountry(country)}`;
        pickedCity = { city, country };
      } else {
        const code = prodId.slice(3).toUpperCase();
        const a = AIRPORTS.find((x) => x.code === code);
        goTab('airport');
        setDir('pickup');
        $('#fAirport [name=airport]').value = `${a.name} (${a.code}) – ${tCity(a.city)}`;
        setAirport(a);
      }
    };
  };
  PAGES.search.bind = () => {
    $('#searchPageForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = String(new FormData(e.target).get('q') || '').trim();
      if (q) location.hash = `#/search/${encodeURIComponent(q)}`;
    });
  };
  PAGES.thanks.bind = ([, id]) => {
    if (!id) return;
    // the payment provider confirms by webhook a moment after the redirect — poll briefly for the booking number
    let tries = 0;
    const poll = async () => {
      if (!location.hash.includes(id) || ++tries > 15) return;
      const bk = await BE.getBooking(id);
      const el = $('#thanksRef');
      if (bk && bk.no && el) {
        el.innerHTML = `${tpl('bookingRefTpl', { no: `<b>${esc(bk.no)}</b>` })} · <span class="status ${statusClass(bk.status)}">${esc(statusLabel(bk.status))}</span>`;
        updateBadge();
      } else setTimeout(poll, 2000);
    };
    if ($('#thanksRef') && !$('#thanksRef b')) setTimeout(poll, 1500);
  };

  PAGES.login.bind = () => {
    let mode = 'login';
    const form = $('#authForm');
    $$('.seg-tabs button').forEach((b) => b.onclick = () => {
      mode = b.dataset.mode;
      $$('.seg-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      $('#nameRow').hidden = mode !== 'signup';
      $('#authSubmit').textContent = mode === 'signup' ? t('createAccountBtn') : t('logInBtn');
      $('#aPw').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    });
    $('#pwEye').onclick = () => { const p = $('#aPw'); p.type = p.type === 'password' ? 'text' : 'password'; };
    $('#forgot').onclick = async () => {
      const email = $('#aEmail').value.trim().toLowerCase();
      if (!validEmail(email)) { toast(t('msgEnterEmailForReset')); $('#aEmail').focus(); return; }
      const r = await BE.auth.resetPassword(email);
      toast(t(r.ok ? 'msgResetSent' : r.error));
    };
    $('#googleBtn').onclick = async () => {
      // until Google sign-in is switched on in Supabase, explain instead of opening Supabase's error page
      const providers = await BE.auth.providers();
      if (!providers.google) { toast(t('msgGoogleNotReady')); return; }
      BE.auth.setRemember(form.querySelector('[name=remember]').checked);
      if (!store.get('lv_after_login', null, sessionStorage) && navDepth > 0) store.set('lv_after_login', '#/account', sessionStorage);
      const r = await BE.auth.signInGoogle();
      if (!r.ok) toast(t(r.error));
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const email = String(f.get('email')).trim().toLowerCase(), pw = String(f.get('pw')), name = String(f.get('name') || '').trim();
      if (!validEmail(email)) return toast(t('msgValidEmail'));
      if (pw.length < 6) return toast(t('msgPwMinLength'));
      if (mode === 'signup' && name.length < 2) return toast(t('msgFullName'));
      BE.auth.setRemember(!!f.get('remember'));
      const btn = $('#authSubmit');
      btn.disabled = true;
      const r = mode === 'signup' ? await BE.auth.signUp(name, email, pw, S.lang) : await BE.auth.signIn(email, pw);
      btn.disabled = false;
      if (!r.ok) return toast(t(r.error));
      if (r.needsConfirm) {
        store.set('lv_pending_email', email, sessionStorage);
        $$('.auth .notice').forEach((n) => n.remove());
        form.insertAdjacentHTML('beforebegin', `<div class="notice"><p>${esc(tpl('msgCheckEmailConfirmTpl', { email }))}</p>
          <button type="button" class="link-green" id="resendBtn" style="margin-top:6px;font-weight:700">${esc(t('resendConfirm'))}</button></div>`);
        $('#resendBtn').onclick = async () => { const rr = await BE.auth.resendConfirmation(email); toast(t(rr.ok ? 'msgResent' : rr.error)); };
        form.reset();
        return;
      }
      S.user = BE.auth.user();
      updateAuthUI();
      updateBadge();
      toast(tpl('msgWelcomeTpl', { name: S.user.name }));
      afterLogin();
    });
  };
  function afterLogin() {
    const next = store.get('lv_after_login', null, sessionStorage);
    store.del('lv_after_login', sessionStorage);
    if (next === '#/resume' || readDraft()) { location.hash = '#/resume'; return; }
    if (next) { location.hash = next; return; }
    if (navDepth > 0) history.back(); else location.hash = '#/account';
  }
  PAGES.confirmed.bind = () => {
    const b = $('#resendBtn2');
    if (b) b.onclick = async () => { const r = await BE.auth.resendConfirmation(store.get('lv_pending_email', '', sessionStorage)); toast(t(r.ok ? 'msgResent' : r.error)); };
  };
  PAGES['reset-password'].bind = () => {
    $('#pwForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = $('#nPw').value;
      if (pw.length < 6) return toast(t('msgPwMinLength'));
      const r = await BE.auth.updatePassword(pw);
      if (!r.ok) return toast(t(r.error));
      toast(t('msgPasswordUpdated'));
      location.hash = '#/account';
    });
  };
  PAGES.account.bind = () => {
    $('#logout').onclick = async () => { await BE.auth.signOut(); S.user = null; updateAuthUI(); updateBadge(); toast(t('msgLoggedOut')); location.hash = ''; };
  };
  // contact / partner forms: stored for the team (instant admin alert); e-mail app only as a fallback
  const mailForm = (id, kind, subject, fields) => {
    const f = $(id);
    if (!f) return;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const missing = $$('[required]', f).find((el) => !el.value.trim());
      if (missing) { toast(t('msgFillRequired')); missing.focus(); return; }
      const em = $('[type=email]', f);
      if (em && !validEmail(em.value.trim())) { toast(t('msgValidEmail')); em.focus(); return; }
      const d = Object.fromEntries(new FormData(f).entries());
      const body = fields.map(([k, label]) => `${label}: ${d[k] || '-'}`).join('\n');
      const btn = $('button[type=submit]', f);
      btn.disabled = true;
      const ok = await BE.sendInquiry(kind, { name: d.name, email: d.email, message: d.msg || '', lang: S.lang, details: Object.fromEntries(fields.map(([k]) => [k, d[k] || ''])) });
      btn.disabled = false;
      if (ok) { f.reset(); toast(t('msgMessageSent')); return; }
      location.href = `mailto:${D.company.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      toast(t('msgOpeningEmailApp'));
    });
  };
  PAGES.contact.bind = () => mailForm('#contactPage', 'contact', 'Website enquiry', [['name', 'Name'], ['email', 'Email'], ['msg', 'Message']]);
  PAGES.partner.bind = () => mailForm('#partnerForm', 'partner', 'Partner With Us application', [['name', 'Name/Company'], ['type', 'Type'], ['city', 'Location'], ['fleet', 'Vehicles'], ['email', 'Email'], ['phone', 'Phone/messenger'], ['msg', 'About']]);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-chat]')) { e.preventDefault(); openChat(); } });
  // Tabs / filters inside a page ([data-replace]) swap the view without adding a history step,
  // so "‹ Back" always returns to the previous *page*, not the previous tab.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-replace]');
    if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    history.replaceState(history.state, '', a.getAttribute('href'));
    route();
  });

  /* =======================================================================
     ADMIN BRAND OVERRIDES
     ======================================================================= */
  function applyBrandOverrides() {
    const logo = String(ADMIN_CFG.BRAND_LOGO || '').trim();
    if (logo) $$('.logo img, .drawer-logo, .ftr-logo').forEach((img) => { img.src = logo; });
    const company = String(ADMIN_CFG.BRAND_COMPANY || '').trim();
    if (company) document.title = document.title.replace('Sample Tours', company);
  }
  function applyFontOverride() {
    const key = ADMIN_CFG.FONT;
    if (key && FONT_STACKS[key]) document.documentElement.style.setProperty('--sans', FONT_STACKS[key]);
  }
  /* ---------- site notices: a pop-up box (admin → Notice), "don't show again today" ---------- */
  const NOTICE_UI = {
    en: ['Notice', "Don't show again today"], ko: ['공지사항', '오늘 하루 보지 않기'], vi: ['Thông báo', 'Không hiển thị lại hôm nay'],
    ja: ['お知らせ', '今日は表示しない'], zh: ['公告', '今天不再显示'], yue: ['公告', '今日唔再顯示'], th: ['ประกาศ', 'ไม่ต้องแสดงอีกในวันนี้'],
    id: ['Pengumuman', 'Jangan tampilkan lagi hari ini'], ms: ['Notis', 'Jangan tunjukkan lagi hari ini'], pt: ['Aviso', 'Não mostrar novamente hoje'],
    es: ['Aviso', 'No volver a mostrar hoy'], fr: ['Avis', "Ne plus afficher aujourd'hui"], de: ['Hinweis', 'Heute nicht mehr anzeigen'], ar: ['إشعار', 'لا تعرض مرة أخرى اليوم'],
  };
  function activeNotices() {
    const legacy = ADMIN_CFG.ADMIN_NOTICE && ADMIN_CFG.ADMIN_NOTICE.text
      ? [{ id: ADMIN_CFG.ADMIN_NOTICE.setAt, title: ADMIN_CFG.ADMIN_NOTICE.text, body: '', setAt: ADMIN_CFG.ADMIN_NOTICE.setAt, expiresAt: ADMIN_CFG.ADMIN_NOTICE.expiresAt }] : [];
    const list = Array.isArray(ADMIN_CFG.SITE_NOTICES) ? ADMIN_CFG.SITE_NOTICES : legacy;
    return list.filter((n) => n && n.id && String(n.title || '').trim() && !(n.expiresAt && Date.now() >= Date.parse(n.expiresAt)));
  }
  const linkify = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  function renderAdminNotice() {
    $('#noticePop')?.remove();
    const list = activeNotices();
    if (!list.length) return;
    const sig = list.map((n) => `${n.id}:${n.setAt}`).join('|');
    if (PV ? !ADMIN_CFG.__pvNotice : (store.get('lv_notice_hide', {}).sig === sig && store.get('lv_notice_hide', {}).until > Date.now())) return;
    const ui = NOTICE_UI[S.lang] || NOTICE_UI.en;
    // visitor's language → English → the language it was written in
    const tr = (n, f) => ((n.i18n || {})[S.lang] || {})[f] || ((n.i18n || {}).en || {})[f] || n[f] || '';
    const fresh = (n) => n.setAt && Date.now() - Date.parse(n.setAt) < 3 * 86400e3;
    const pop = document.createElement('div');
    pop.id = 'noticePop';
    pop.innerHTML = `<div class="np-box" role="dialog" aria-modal="true" aria-labelledby="npTitle">
        <div class="np-head"><h2 id="npTitle">${esc(tx('noticeTitle', ui[0]))}</h2><button class="np-x" type="button" aria-label="${esc(t('ariaClose'))}">&times;</button></div>
        <div class="np-list">${list.map((n, i) => `<section class="np-item${i === 0 || PV ? ' open' : ''}" data-notice-id="${esc(n.id)}">
          <button class="np-q" type="button" aria-expanded="${i === 0 || PV ? 'true' : 'false'}"><span>${esc(tr(n, 'title'))}${fresh(n) ? ' <i class="np-new">N</i>' : ''}</span><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
          ${tr(n, 'body') ? `<div class="np-a">${linkify(tr(n, 'body'))}</div>` : ''}</section>`).join('')}</div>
        <label class="np-foot"><input type="checkbox" id="npHide"> ${esc(tx('noticeHideToday', ui[1]))}</label>
      </div>`;
    const close = () => {
      if ($('#npHide', pop).checked && !PV) { const end = new Date(); end.setHours(23, 59, 59, 999); store.set('lv_notice_hide', { sig, until: end.getTime() }); }
      pop.remove(); document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    pop.addEventListener('click', (e) => {
      if (e.target === pop || e.target.closest('.np-x')) return close();
      const q = e.target.closest('.np-q');
      if (q) { const it = q.parentElement; it.classList.toggle('open'); q.setAttribute('aria-expanded', it.classList.contains('open')); }
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(pop);
  }

  /* =======================================================================
     ADMIN LIVE PREVIEW – only inside the admin page's preview pane.
     admin.js sends { cfg (saved config + unsaved edits), sig, scene, marks, focus, spot } and
     'lv-preview-go' { scene, focus } / 'lv-preview-spot' { spot }. This frame shows the draft on the
     screen for the admin's tab, numbers every change (1, 2, 3…), tells the admin which screen each
     change is on, and highlights the item the admin clicked.
     ======================================================================= */
  function pvOriginOk(o) {
    if (o === location.origin) return true;
    try {
      const h = new URL(o).hostname, here = location.hostname;
      const local = (x) => x === 'localhost' || x === '127.0.0.1';
      if (local(h) && local(here)) return true;
      const m = h.match(/^admin\.(.+)$/); // admin.<site domain> (functions/_middleware.js)
      return !!m && (here === m[1] || here.endsWith('.' + m[1]));
    } catch { return false; }
  }
  function pvMsg(e, type) { return e.source === window.parent && pvOriginOk(e.origin) && e.data && e.data.type === type; }
  function previewHandshake() {
    return new Promise((resolve) => {
      const done = (v) => { removeEventListener('message', on); resolve(v); };
      const on = (e) => { if (pvMsg(e, 'lv-preview')) { pvOrigin = e.origin; done(e.data); } };
      addEventListener('message', on);
      window.parent.postMessage({ type: 'lv-preview-ready' }, '*');
      setTimeout(() => done(null), 2500);
    });
  }
  // survives this frame's reloads: the screen shown + scroll position
  function pvState() { try { return window.name.startsWith('lvpv:') ? JSON.parse(window.name.slice(5)) : {}; } catch { return {}; } }
  function pvSaveState(patch) { window.name = 'lvpv:' + JSON.stringify({ ...pvState(), ...patch }); }
  /* Screens ("scenes") the admin can open: '' home · '#anchor' home section · '#/page…' sub page ·
     'flow:vehicles|contact|payment' booking steps 2–4 with a sample booking · 'tab:tour' booking box on the tour tab ·
     'sheet:cur' currency picker */
  function pvIsUrlScene(sc) { return !sc || sc.startsWith('#'); }
  function pvPrepare() {
    const st = pvState();
    // same admin choice as before this reload → keep the screen this frame was on (it may have found one itself)
    pvScene = PV.sceneSeq === st.seq && typeof st.scene === 'string' ? st.scene : (PV.scene || '');
    if (st.scene !== pvScene || st.seq !== PV.sceneSeq) pvSaveState({ scene: pvScene, seq: PV.sceneSeq, y: st.scene === pvScene ? st.y : 0 });
    history.replaceState(null, '', location.pathname + location.search + (pvIsUrlScene(pvScene) ? pvScene : ''));
  }
  const PV_STEP = { vehicles: 2, contact: 3, payment: 4 };
  function pvSample(s) {
    const a = AIRPORTS[0];
    const v = D.vehicles.find((x) => x.pax >= 2 && x.bags >= 2) || D.vehicles[0];
    return { svc: 'airport', dir: 'pickup', country: a.country, airport: a, dest: `${a.city} City Centre`, date: iso(addDays(14)), time: '10:00', pax: 2, bags: 2, extras: {},
      vehicle: s >= 3 ? v : null, pay: null,
      contact: s >= 4 ? { name: 'Sample Customer', email: 'sample@example.com', messenger: ['WhatsApp'], phone: '+61 400 000 000', hotel: 'Sample Hotel, City Centre', info: '' } : null };
  }
  function pvProduct(kind) {
    const a = AIRPORTS[0];
    const city = `#/explore/all/${a.country.region}/${a.country.id}/${slug(a.city)}`;
    return kind === 'tour' ? `${city}/tour` : `${city}/at-${a.code.toLowerCase()}`;
  }
  function pvApplyScene(sc) {
    pvScene = sc || '';
    pvSaveState({ scene: pvScene, seq: PV.sceneSeq, y: 0 });
    if (!$('#flow').hidden) { $('#flow').hidden = true; $('#fab').classList.remove('hide'); document.body.style.overflow = ''; }
    closeSheet();
    history.replaceState(null, '', location.pathname + location.search + (pvIsUrlScene(pvScene) ? pvScene : ''));
    route();
    if (pvScene.startsWith('flow:')) { const s = PV_STEP[pvScene.slice(5)] || 2; startFlow(pvSample(s), s); return; }
    if (pvScene === 'tab:tour') { goTab('tour'); return; }
    if (pvScene === 'sheet:cur') { $('#curBtn').click(); return; }
    if (!pvScene) window.scrollTo({ top: 0, behavior: 'instant' });
  }
  /* "which screen shows this text?" – every screen is rendered off-page from the same templates */
  const PV_SCENES = () => ['', '#/about', '#/contact', '#/partner', '#/services', '#/destinations', '#/policies', pvProduct(), pvProduct('tour'), 'flow:vehicles', 'flow:contact', 'flow:payment'];
  const pvTextCache = new Map();
  const pvTextOf = (root) => `${root.textContent} ${[...root.querySelectorAll('[placeholder]')].map((e) => e.getAttribute('placeholder')).join(' ')}`.replace(/\s+/g, ' ');
  function pvSceneText(sc) {
    if (pvTextCache.has(sc)) return pvTextCache.get(sc);
    let text = '';
    try {
      if (!sc) text = $$('#hdr, #home, footer').map(pvTextOf).join(' ');
      else {
        let html = '';
        if (sc.startsWith('flow:')) {
          const keep = B; const s = PV_STEP[sc.slice(5)] || 2;
          B = pvSample(s);
          html = s === 2 ? stepVehicles() : s === 3 ? stepContact() : stepPayment();
          B = keep;
        } else if (sc.startsWith('#/')) {
          const parts = sc.slice(2).split('/');
          const h = PAGES[parts[0]];
          const out = h ? h(parts.slice(1)) : '';
          html = typeof out === 'string' ? out : '';
        }
        const tp = document.createElement('template');
        tp.innerHTML = html;
        text = pvTextOf(tp.content);
      }
    } catch { text = ''; }
    pvTextCache.set(sc, text);
    return text;
  }
  const pvNeedle = (m) => String((m && m.text) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  function pvWhere(m) {
    if (m.scene !== undefined && m.scene !== null) return m.scene;
    const n = pvNeedle(m);
    if (n.length < 2) return null;
    return PV_SCENES().find((sc) => pvSceneText(sc).includes(n)) ?? null;
  }
  let pvLayer, pvHits = [], pvObs, pvT, pvSpot = null;
  function pvFind(m) {
    const out = [];
    const ok = (el) => el && out.length < 4 && !out.includes(el) && el.getClientRects().length && !el.closest('#lvpvLayer');
    if (m.img) $$('img, video').forEach((el) => { if ((el.getAttribute('src') === m.img || el.getAttribute('poster') === m.img) && ok(el)) out.push(el); });
    const needle = pvNeedle(m);
    if (!out.length && needle.length > 1) {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement;
        if (el && !/^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) && n.nodeValue.replace(/\s+/g, ' ').includes(needle) && ok(el)) out.push(el);
      }
      $$('[placeholder]').forEach((el) => { if (el.placeholder.includes(needle) && ok(el)) out.push(el); });
    }
    if (!out.length && m.sel) { try { $$(m.sel).forEach((el) => { if (ok(el)) out.push(el); }); } catch { /* bad selector */ } }
    return out;
  }
  function pvPlace() {
    if (!pvLayer) return;
    [...pvLayer.children].forEach((b) => {
      const r = b._el.getBoundingClientRect();
      b.hidden = !b._el.isConnected || r.bottom < 0 || r.top > innerHeight;
      b.style.left = Math.max(2, r.left - 9) + 'px';
      b.style.top = Math.max(2, r.top - 9) + 'px';
    });
  }
  function pvMark(focus) {
    pvObs.disconnect();
    $$('.lvpv-on, .lvpv-spot').forEach((el) => el.classList.remove('lvpv-on', 'lvpv-spot'));
    pvLayer.innerHTML = '';
    pvHits = (PV.marks || []).map((m) => pvFind(m));
    pvHits.forEach((els, i) => els.forEach((el) => {
      el.classList.add('lvpv-on');
      const b = document.createElement('span');
      b.className = 'lvpv-n'; b.textContent = i + 1; b._el = el;
      pvLayer.appendChild(b);
    }));
    if (pvSpot) pvFind(pvSpot).forEach((el) => el.classList.add('lvpv-spot'));
    pvPlace();
    window.parent.postMessage({
      type: 'lv-preview-marks', scene: pvScene,
      found: pvHits.map((els) => els.length > 0),
      where: (PV.marks || []).map((m, i) => (pvHits[i].length ? pvScene : pvWhere(m))),
    }, pvOrigin);
    if (focus) pvFocus(focus);
    pvObs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function pvShow(el) {
    const item = el.closest('.np-item');
    if (item && !item.classList.contains('open')) item.classList.add('open');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('lvpv-flash'); void el.offsetWidth; el.classList.add('lvpv-flash');
  }
  function pvFocus(n) { const el = (pvHits[n - 1] || [])[0]; if (el) pvShow(el); }
  /** open a screen (if it isn't the one shown) and re-mark; `then` runs once the screen has rendered */
  function pvGo(sc, then) {
    if (sc !== null && sc !== undefined && sc !== pvScene) pvApplyScene(sc);
    setTimeout(() => { pvMark(); if (then) then(); }, 250);
  }
  function pvSpotOn(spot) {
    pvSpot = spot && (spot.text || spot.sel || spot.img) ? spot : null;
    if (!pvSpot) return pvMark();
    const sc = pvSpot.scene !== undefined && pvSpot.scene !== null ? pvSpot.scene : (pvFind(pvSpot).length ? pvScene : pvWhere(pvSpot));
    pvGo(sc, () => { const el = pvFind(pvSpot)[0]; if (el) pvShow(el); });
  }
  function pvInit() {
    pvLayer = document.createElement('div');
    pvLayer.id = 'lvpvLayer';
    document.body.appendChild(pvLayer);
    pvObs = new MutationObserver(() => { clearTimeout(pvT); pvT = setTimeout(() => pvMark(), 300); });
    let raf = 0;
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; pvPlace(); pvSaveState({ y: Math.round(scrollY) }); }); }, true);
    addEventListener('resize', pvPlace);
    addEventListener('message', (e) => {
      if (pvMsg(e, 'lv-preview-go')) { pvSpot = null; PV.sceneSeq = e.data.sceneSeq; pvGo(e.data.scene, () => { if (e.data.focus) pvFocus(e.data.focus); }); return; }
      if (pvMsg(e, 'lv-preview-spot')) { PV.sceneSeq = e.data.sceneSeq; pvSaveState({ seq: PV.sceneSeq }); pvSpotOn(e.data.spot); return; }
      if (!pvMsg(e, 'lv-preview')) return;
      const picked = e.data.sceneSeq !== PV.sceneSeq; // the admin chose a screen since the last message
      if (e.data.sig !== PV.sig) { // draft changed → reload to show it
        if (picked) pvSaveState({ scene: e.data.scene || '', seq: e.data.sceneSeq, y: 0 });
        location.reload();
        return;
      }
      Object.assign(PV, e.data);
      pvSpot = PV.spot || null;
      pvGo(picked ? (PV.scene || '') : null, () => { if (PV.focus) pvFocus(PV.focus); });
    });
    const st = pvState();
    if (!pvIsUrlScene(pvScene)) pvApplyScene(pvScene);
    pvSpot = PV.spot || null;
    setTimeout(() => {
      if (!PV.focus && st.scene === pvScene && pvIsUrlScene(pvScene)) window.scrollTo({ top: st.y || 0, behavior: 'instant' });
      pvMark(PV.focus);
      if (pvSpot && !PV.focus) { const el = pvFind(pvSpot)[0]; if (el) pvShow(el); }
    }, 350);
  }

  /* =======================================================================
     INIT
     ======================================================================= */
  renderMessengers();
  applyBrandOverrides();
  applyFontOverride();
  renderAdminNotice();
  applyLang();
  applyCur();
  renderHome();
  buildHero();
  updateBadge();
  updMore();
  // admin preview pane: live draft from the admin page; reload when someone saves (when opened on its own)
  if (PV) pvInit();
  else if (PREVIEW) {
    let tm;
    BE.onConfigChange(() => { clearTimeout(tm); tm = setTimeout(() => location.reload(), 300); });
    // loaded before the admin page was ready: reload once it sends the draft
    if (window.parent !== window) addEventListener('message', (e) => { if (pvMsg(e, 'lv-preview')) location.reload(); });
  }
  // links in our e-mails: ?token_hash=…&type=email (confirm sign-up) | recovery (reset password)
  async function handleEmailLink() {
    let result = null;
    const th = QS.get('token_hash');
    const type = QS.get('type');
    if (th && ['email', 'signup', 'recovery'].includes(type)) {
      // custom e-mail templates (once SMTP is configured): ?token_hash=…&type=…
      const r = await BE.auth.verifyEmailLink(th, type === 'signup' ? 'email' : type);
      result = r.ok ? { kind: type === 'recovery' ? 'reset' : 'confirm', signedIn: !!BE.auth.user() } : { kind: 'invalid' };
    } else if (BE.urlEvent) {
      result = BE.urlEvent; // default Supabase e-mails: ?auth=confirm|reset (+ ?code=…)
    }
    if (!result) return false;
    S.user = BE.auth.user();
    updateAuthUI(); updateBadge();
    store.set('lv_confirm_result', result, sessionStorage);
    const go = result.kind === 'reset' && result.signedIn ? '#/reset-password' : '#/confirmed';
    history.replaceState(null, '', location.pathname + go);
    route();
    return true;
  }
  // back from Google sign-in / e-mail confirmation: continue where the visitor left off
  if (await handleEmailLink()) { /* routed */ }
  else if (S.user && store.get('lv_after_login', null, sessionStorage)) afterLogin();
  else route();
  onScroll();
})();
