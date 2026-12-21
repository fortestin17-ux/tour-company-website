/* =========================================================================
   SAMPLE TOURS – Admin page

   Everything here reads/writes the config blob through js/config-api.js (a
   mock, Promise-based read/write pair — see that file for the exact shape
   and the Phase-2 swap plan). admin.js itself never touches localStorage
   directly any more; it only calls getConfig()/saveConfig() and keeps a
   local CONFIG object in sync for the dirty-guard/skill closures below to
   read from.
   ========================================================================= */
import { createLanguageOverrides } from './vendor-skills/setting-language-overrides.js';
import { createDirtyGuard } from './vendor-skills/platform-dirty-guard.js';
import { createBrand } from './vendor-skills/setting-brand.js';
import { createBackup } from './vendor-skills/data-backup-restore.js';
import { createFontSetting } from './vendor-skills/setting-font.js';
import { adminGate, createImagesTab, createSocialTab, createBookingTab, createPaymentsTab, createEmailsTab, createBookingsTab, createFxPanel, createPricesTab, createStripePanel, createVehiclesTab, createStaffTab, createNotifications, createNoticesTab } from './admin-extra.js';
import { createSoundAlerts } from './vendor-skills/notify-sound-alerts.js';

(async () => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const BE = window.SiteBackend;

  /* ---------- sign-in gate (live mode: admin role required; demo: open preview) ---------- */
  $('#verTag').textContent = window.SITE_VERSION || '';
  const session = await adminGate({ BE, $, esc });
  const ROLE = session.role;
  $('#modeBadge').textContent = `${BE.demo ? 'DEMO' : 'LIVE'} · ${session.user.email} · ${ROLE.toUpperCase()}`;
  $('#signOutBtn').onclick = async () => { await BE.auth.signOut(); location.reload(); };

  /* ---------- customer homepage: "Home Page" button + live preview pane ---------- */
  const envSite = await fetch('/__site.json').then((r) => (r.ok ? r.json() : {})).then((j) => j.siteUrl || '').catch(() => '');
  const SITE = (envSite || BE.siteUrl
    || (/^admin[.-]/.test(location.hostname) ? `${location.protocol}//${location.host.replace(/^admin[.-]/, '')}` : location.origin + location.pathname.replace(/admin(\.html)?$/, ''))
  ).replace(/\/$/, '');
  $('#homeBtn').href = `${SITE}/`;
  let previewLang = 'en';
  const DEVICES = {
    mobile: [['iPhone 15 Pro', 393, 852], ['iPhone 15 Pro Max', 430, 932], ['iPhone SE', 375, 667], ['Galaxy S24', 360, 780], ['Galaxy S24 Ultra', 384, 824], ['Pixel 8', 412, 915]],
    tablet: [['iPad (10.9")', 820, 1180], ['iPad Pro 11"', 834, 1194], ['iPad Mini', 744, 1133], ['Galaxy Tab S9', 800, 1280], ['Galaxy Tab S9 Ultra', 960, 1536]],
    desktop: [['MacBook Air 13"', 1280, 800], ['MacBook Pro 16"', 1536, 960], ['Windows laptop', 1366, 768], ['Full HD 1920', 1920, 1080]],
  };
  let previewKind = 'mobile';
  let previewModel = 0;
  const previewSrc = () => `${SITE}/?preview=1&lang=${previewLang}&t=${Date.now()}`;
  function refreshPreview() { const f = $('#previewFrame'); if (f && !$('#preview').hidden) f.src = previewSrc(); }
  let previewTimer;
  const schedulePreview = () => { clearTimeout(previewTimer); previewTimer = setTimeout(pushPreview, 500); };
  // the preview frame asks for the draft as soon as it loads (see LIVE PREVIEW below and js/app.js)
  let frameOrigin = null;
  let pvReady = false;
  addEventListener('message', (e) => {
    const f = $('#previewFrame');
    if (!f || e.source !== f.contentWindow || !e.data) return;
    if (e.data.type === 'lv-preview-ready') { frameOrigin = e.origin; if (pvReady) pushPreview(); }
    else if (e.data.type === 'lv-preview-marks') paintMarkFound(e.data);
  });
  function setPreviewOpen(open) {
    $('#preview').hidden = !open;
    document.body.classList.toggle('with-preview', open);
    $('#previewToggle').textContent = open ? 'Hide preview' : 'Show preview';
    try { localStorage.setItem('lv_admin_preview', open ? '1' : '0'); } catch { /* noop */ }
    if (open) { renderDevicePicker(); refreshPreview(); }
  }
  $('#previewToggle').onclick = () => setPreviewOpen($('#preview').hidden);
  $('#previewReload').onclick = refreshPreview;
  function fitPreview() {
    const [name, w, h] = DEVICES[previewKind][previewModel];
    const stage = $('#pvStage');
    const pad = 20;
    const scale = Math.min(1, (stage.clientWidth - pad) / w, (stage.clientHeight - pad) / h);
    const f = $('#previewFrame');
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    f.style.transform = `scale(${scale})`;
    const box = $('#pvBox');
    box.style.width = Math.round(w * scale) + 'px';
    box.style.height = Math.round(h * scale) + 'px';
    $('#pvSize').textContent = `${name} · ${w}×${h} · ${Math.round(scale * 100)}%`;
  }
  function renderDevicePicker() {
    $$('#preview [data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === previewKind));
    $('#pvModel').innerHTML = DEVICES[previewKind].map(([n], i) => `<option value="${i}"${i === previewModel ? ' selected' : ''}>${n}</option>`).join('');
    fitPreview();
  }
  $$('#preview [data-kind]').forEach((b) => b.onclick = () => { previewKind = b.dataset.kind; previewModel = 0; renderDevicePicker(); });
  $('#pvModel').onchange = (e) => { previewModel = +e.target.value; fitPreview(); };
  window.addEventListener('resize', () => { if (!$('#preview').hidden) fitPreview(); });
  const wantPreview = (() => { try { return localStorage.getItem('lv_admin_preview') !== '0'; } catch { return true; } })();
  setPreviewOpen(wantPreview && window.innerWidth >= 1100);

  /* ---------- CONFIG STORE (Supabase tour_site_config, real-time) ---------- */
  const CONFIG = await window.ConfigAPI.getConfig();
  async function saveConfig(patch) {
    Object.assign(CONFIG, patch);
    await window.ConfigAPI.saveConfig(patch);
    schedulePreview();
  }

  /* ---------- shipped dictionary (read-only; the homepage's seed) ---------- */
  const SHIPPED = window.I18N || {};
  const LANGS = (window.LANGS || Object.keys(SHIPPED).map((c) => [c, c])).filter(([c]) => SHIPPED[c]);
  const ALL_KEYS = Object.keys(SHIPPED.en || {});
  const SITE_DATA = window.SITE_DATA || {};

  /* ---------- generic dot-path helpers (for the Settings tab) ---------- */
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);
  function setPath(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!o[keys[i]] || typeof o[keys[i]] !== 'object') o[keys[i]] = {};
      o = o[keys[i]];
    }
    const last = keys[keys.length - 1];
    if (value === '' || value === undefined || value === null) delete o[last];
    else o[last] = value;
  }

  /* ---------- Settings tab schema (declared here, before dirty-guard registration below
     reads it via baselineSettings()) ---------- */
  const SETTINGS_TABS = [
    { id: 'contact', label: 'Contact' },
    { id: 'links', label: 'Links' },
    { id: 'affiliates', label: 'Affiliates' },
    { id: 'homestats', label: 'Homepage stats' },
    { id: 'currencies', label: 'Currencies' },
  ];
  const SETTINGS_FIELDS = [
    { tab: 'contact', group: 'Contact & company', id: 'company.email', label: 'Admin email', shipped: () => SITE_DATA.company?.email },
    { tab: 'contact', group: 'Contact & company', id: 'company.staffEmail', label: 'Staff email', shipped: () => SITE_DATA.company?.staffEmail },
    { tab: 'contact', group: 'Contact & company', id: 'company.hours', label: 'Business hours', shipped: () => SITE_DATA.company?.hours },
    { tab: 'contact', group: 'Contact & company', id: 'company.copyright', label: 'Copyright line', shipped: () => SITE_DATA.company?.copyright },

    { tab: 'links', group: 'Messenger links', id: 'messengers.whatsapp.url', label: 'WhatsApp URL', shipped: () => SITE_DATA.messengers?.whatsapp?.url },
    { tab: 'links', group: 'Messenger links', id: 'messengers.kakao.url', label: 'KakaoTalk URL', shipped: () => SITE_DATA.messengers?.kakao?.url },
    { tab: 'links', group: 'Messenger links', id: 'messengers.zalo.url', label: 'Zalo URL', shipped: () => SITE_DATA.messengers?.zalo?.url },
    { tab: 'links', group: 'Messenger links', id: 'messengers.line.url', label: 'LINE URL', shipped: () => SITE_DATA.messengers?.line?.url },


    { tab: 'affiliates', group: 'Affiliate IDs', id: 'affiliate.skyscanner.associateId', label: 'Skyscanner associate ID', shipped: () => SITE_DATA.affiliate?.skyscanner?.associateId },
    { tab: 'affiliates', group: 'Affiliate IDs', id: 'affiliate.tripadvisor.partnerId', label: 'TripAdvisor partner ID', shipped: () => SITE_DATA.affiliate?.tripadvisor?.partnerId },
    { tab: 'affiliates', group: 'Affiliate IDs', id: 'affiliate.klook.aid', label: 'Klook AID', shipped: () => SITE_DATA.affiliate?.klook?.aid },

    { tab: 'homestats', group: '"Booked yesterday" banner', id: 'guests.mode', label: 'Mode', type: 'select', options: ['random', 'fixed', 'off'], shipped: () => SITE_DATA.guests?.mode },
    { tab: 'homestats', group: '"Booked yesterday" banner', id: 'guests.min', label: 'Random min', type: 'number', shipped: () => SITE_DATA.guests?.min },
    { tab: 'homestats', group: '"Booked yesterday" banner', id: 'guests.max', label: 'Random max', type: 'number', shipped: () => SITE_DATA.guests?.max },
    { tab: 'homestats', group: '"Booked yesterday" banner', id: 'guests.value', label: 'Fixed value', type: 'number', shipped: () => SITE_DATA.guests?.value },

    { tab: 'homestats', group: 'Stats bar', id: 'stats.check.value', label: 'Completed bookings', type: 'number', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'check')?.value },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.check.suffix', label: 'Completed bookings — suffix', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'check')?.suffix },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.users.value', label: 'Active users', type: 'number', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'users')?.value },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.users.suffix', label: 'Active users — suffix', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'users')?.suffix },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.star.value', label: 'Average rating', type: 'number', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'star')?.value },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.globe.value', label: 'Languages supported', type: 'number', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'globe')?.value },
    { tab: 'homestats', group: 'Stats bar', id: 'stats.globe.suffix', label: 'Languages supported — suffix', shipped: () => SITE_DATA.stats?.find((s) => s.icon === 'globe')?.suffix },
  ];
  /* Currencies (flat rate table) are built from the shipped data itself rather than hand-listed,
     so this schema never drifts from js/data.js's currency list. Vehicles have their own tab. */
  Object.keys(SITE_DATA.currencies || {}).forEach((code) => {
    SETTINGS_FIELDS.push({ tab: 'currencies', group: 'Rate per 1 AUD', id: `currencies.${code}`, label: code, type: 'number', shipped: () => SITE_DATA.currencies[code] });
  });
  const coerce = (f, v) => (f.type === 'number' ? (v === '' || v === undefined || v === null ? '' : Number(v)) : (v === undefined || v === null ? '' : String(v)));
  const settingsOverrides = () => CONFIG.SETTINGS_OVERRIDES || {};

  /* ---------- toast ---------- */
  function toast(msg, kind) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.className = 'toast'; }, 3200);
  }

  /* ---------- skills ---------- */
  const ov = createLanguageOverrides({
    config: () => CONFIG,
    shipped: (lang, key) => SHIPPED[lang] && SHIPPED[lang][key],
    languages: () => LANGS.map(([c]) => c),
    keys: () => ALL_KEYS,
    save: saveConfig,
    canEdit: () => true,
  });

  const brand = createBrand({
    config: () => CONFIG,
    workspaceName: () => 'Sample Tours',
    t: (k) => ({ 'brand.name': 'Sample Tours', 'login.tag': 'LUV the Way You Travel' }[k] || k),
    save: saveConfig,
    canEdit: () => true,
  });

  const font = createFontSetting({
    config: () => CONFIG,
    cssVar: '--sans',
    root: document.documentElement,
    save: saveConfig,
    canEdit: () => true,
  });

  const backup = createBackup({
    modules: [],
    read: () => [],
    config: () => CONFIG,
    members: () => [],
    meta: () => ({ company: brand.company(), app: 'tour-site', version: 1 }),
    saveConfig,
    resetRecords: async () => 0,
    canExport: () => true,
    canImport: () => true,
  });

  const dirty = createDirtyGuard({ onChange: paintDirtyBanner });
  /* Content edits: any language you edit is translated into every other language on save
     (unless you also edited that key in that language yourself). */
  const contentEdited = new Set(); // "lang|key"
  async function translateContentEdits() {
    if (!contentEdited.size || !$('#contentAutoTr').checked) return;
    const bySrc = {};
    contentEdited.forEach((k) => { const [lang, key] = k.split('|'); (bySrc[lang] = bySrc[lang] || []).push(key); });
    for (const [src, keys] of Object.entries(bySrc)) {
      const items = keys.map((key) => ({ key, text: ov.effective(src, key) })).filter((it) => it.text);
      const targets = LANG_CODES.filter((c) => c !== src);
      const tr = await autoTranslate(src, targets, items);
      targets.forEach((lang) => items.forEach(({ key }) => {
        if (contentEdited.has(`${lang}|${key}`)) return;
        const text = tr[lang] && tr[lang][key];
        if (text) ov.set(lang, key, text);
      }));
    }
  }
  dirty.register('content', {
    read: () => ov.draft,
    baseline: ov.baseline(),
    save: async () => { await translateContentEdits(); await ov.commit(); contentEdited.clear(); return ov.draft; },
    label: 'Content',
  });
  dirty.register('brand', {
    read: () => brand.readDraft(currentBrandFields()),
    baseline: brand.baseline(),
    save: async () => { const r = await brand.apply(currentBrandFields()); return brand.readDraft(); },
    label: 'Brand',
  });
  dirty.register('font', {
    read: () => font.readDraft(),
    baseline: font.baseline(),
    save: async () => { await font.commit(); return font.readDraft(); },
    label: 'Font',
  });
  dirty.register('settings', {
    read: () => readSettingsDraft(),
    baseline: baselineSettings(),
    save: async () => { await applySettings(readSettingsDraft()); return baselineSettings(); },
    label: 'Settings',
  });

  function currentBrandFields() {
    return {
      company: $('#bCompany') ? $('#bCompany').value : '',
      system: $('#bSystem') ? $('#bSystem').value : '',
      tagline: $('#bTagline') ? $('#bTagline').value : '',
    };
  }

  function paintDirtyBanner(state) {
    schedulePreview();
    const el = $('#dirtyBanner');
    if (!el) return;
    if (!state.count) { el.hidden = true; return; }
    el.hidden = false;
    el.querySelector('.msg').textContent = dirty.message({ one: 'You have unsaved changes.', many: '{{n}} sections have unsaved changes.' });
  }
  $('#saveAllBtn').addEventListener('click', async () => {
    const btn = $('#saveAllBtn');
    btn.disabled = true; btn.textContent = 'Saving…';
    const r = await dirty.saveAll();
    btn.disabled = false; btn.textContent = 'Save all';
    const bad = r.filter((x) => x.status === 'failed');
    bad.forEach((x) => console.error(x.id, x.error));
    if (bad.length) toast(`${bad.map((x) => x.id).join(', ')}: ${bad[0].error && bad[0].error.message ? bad[0].error.message : 'failed to save'}`, 'bad');
    else toast('Saved.', 'ok');
    renderContentTab();
    paintBrandView();
    paintFontView();
    renderAllSettingsTabs();
    Object.values(NEW_TABS).forEach((tab) => tab.render());
  });
  dirty.bindUnload();

  /* ---------- new tabs (admin-extra.js) ---------- */
  const SECTIONS = {};
  const onDirty = () => paintDirtyBanner(dirty.state);
  const LANG_CODES = LANGS.map(([c]) => c);
  /** Translate items from one language into others via the `translate` Edge Function → { lang: { key: text } } */
  async function autoTranslate(from, to, items) {
    if (!to.length || !items.length) return {};
    const res = await BE.translate({ from, to, items });
    return res.translations || {};
  }
  /** Names typed in English (extras, surcharges, vehicles) → every site language, when auto-translate is set up. */
  async function translateNames(items, field) {
    const todo = items.filter((x) => x[field] && x[field].en && Object.keys(x[field]).length <= 1);
    if (!todo.length) return;
    try {
      const tr = await autoTranslate('en', LANG_CODES.filter((c) => c !== 'en'), todo.map((x, i) => ({ key: String(i), text: x[field].en })));
      todo.forEach((x, i) => { Object.entries(tr).forEach(([lang, map]) => { if (map[String(i)]) x[field][lang] = map[String(i)]; }); });
    } catch (err) {
      toast('Saved in English only – auto-translate needs the Anthropic key (Payments tab).', 'bad');
    }
  }
  const ctx = {
    $, $$, esc, CONFIG, saveConfig, toast, BE, SITE_DATA, LANGS, ROLE, onDirty, autoTranslate, translateNames,
    dirty: {
      async saveOne(id) {
        const v = await SECTIONS[id].save();
        dirty.commit(id, v);
        paintDirtyBanner(dirty.state);
      },
    },
  };
  const NEW_TABS = {
    images: createImagesTab(ctx),
    social: createSocialTab(ctx),
    booking: createBookingTab(ctx),
    payments: createPaymentsTab(ctx),
    emails: createEmailsTab(ctx),
    fx: createFxPanel(ctx),
    prices: createPricesTab(ctx),
    vehicles: createVehiclesTab(ctx),
    notifications: createNotifications(ctx, createSoundAlerts),
    notices: createNoticesTab(ctx),
  };
  /* every admin tab (id → label); admin → Staff decides which ones staff / managers see */
  const TAB_LABELS = {
    content: 'Content', bookings: 'Bookings', prices: 'Prices', images: 'Images', brand: 'Brand', font: 'Font', notice: 'Notice',
    emails: 'Emails', payments: 'Payments', booking: 'Tour hours', contact: 'Contact', links: 'Links', affiliates: 'Affiliates',
    homestats: 'Homepage stats', vehicles: 'Vehicles', currencies: 'Currencies', notifications: 'Notifications', staff: 'Staff', backup: 'Backup',
  };
  if (ROLE === 'admin') NEW_TABS.staff = createStaffTab(ctx, TAB_LABELS);
  const LABELS = { images: 'Images', social: 'Social links', booking: 'Tour hours', payments: 'Payments', emails: 'Emails', fx: 'Exchange rates', prices: 'Prices', vehicles: 'Vehicles', staff: 'Staff permissions', notifications: 'Alert settings', notices: 'Notices' };
  const stripePanel = createStripePanel(ctx);
  Object.entries(NEW_TABS).forEach(([id, tab]) => {
    SECTIONS[id] = tab;
    dirty.register(id, { read: tab.read, baseline: tab.baseline(), save: tab.save, label: LABELS[id] });
  });
  const bookings = createBookingsTab(ctx);

  /* ---------- tabs ---------- */
  const ALL_TABS = ['content', 'bookings', 'prices', 'images', 'brand', 'font', 'notice', 'emails', 'payments', 'booking', ...SETTINGS_TABS.map((t) => t.id), 'vehicles', 'notifications', 'staff', 'backup'];
  // what this person may see: admins everything; staff / managers what admin → Staff allows
  const allowed = ROLE === 'admin' ? ALL_TABS : ALL_TABS.filter((t) => ((CONFIG.ROLE_TABS || {})[ROLE] || []).includes(t) && t !== 'staff' && t !== 'backup');
  ALL_TABS.forEach((t) => { if (!allowed.includes(t)) { $(`#navTab-${t}`).hidden = true; } });
  const TABS = ALL_TABS;
  /* two-level menu: a group row (Bookings & Operations, Pricing & Finance, …) and that group's tabs */
  const groupOf = (t) => $(`#navTab-${t}`).dataset.group;
  const lastInGroup = {};
  $$('#navGroups [data-group]').forEach((g) => { g.hidden = !allowed.some((t) => groupOf(t) === g.dataset.group); });
  $$('#navGroups [data-group]').forEach((g) => g.addEventListener('click', () => {
    const grp = g.dataset.group;
    showTab(lastInGroup[grp] || allowed.find((t) => groupOf(t) === grp));
  }));
  let currentTab = null;
  function showTab(name) {
    if (!allowed.includes(name)) name = allowed[0];
    if (!name) { $('main').innerHTML = '<section class="tab"><h2>No tabs yet</h2><p class="hint">An admin has not given your role any tabs yet (Admin → Staff).</p></section>'; return; }
    const grp = groupOf(name);
    lastInGroup[grp] = name;
    $$('#navGroups [data-group]').forEach((g) => g.classList.toggle('active', g.dataset.group === grp));
    TABS.forEach((n) => {
      $(`#tab-${n}`).hidden = n !== name;
      $(`#navTab-${n}`).classList.toggle('active', n === name);
      $(`#navTab-${n}`).classList.toggle('off', groupOf(n) !== grp);
    });
    currentTab = name;
    previewNav();
    if (name === 'bookings') bookings.load();
    if (name === 'payments') stripePanel.render();
  }
  $$('#navSub [data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  ctx.showTab = showTab;

  /* =======================================================================
     CONTENT TAB — setting-language-overrides
     ======================================================================= */
  let contentLang = LANGS[0] ? LANGS[0][0] : 'en';
  function renderContentTab() {
    const sel = $('#langSelect');
    if (!sel.options.length) {
      sel.innerHTML = LANGS.map(([code, label]) => `<option value="${esc(code)}">${esc(label)} (${esc(code)})</option>`).join('');
    }
    sel.value = contentLang;
    const query = $('#contentSearch').value;
    const onlyOverridden = $('#onlyOverridden').checked;
    const rows = ov.rows(contentLang, { query, onlyOverridden });
    $('#contentCount').textContent = `${rows.length} key(s) · ${ov.count(contentLang)} overridden in ${contentLang}`;
    $('#contentRows').innerHTML = rows.map((r) => `
      <div class="ov-row${r.overridden ? ' is-overridden' : ''}${r.custom ? ' is-custom' : ''}">
        <div class="ov-key">${esc(r.key)}${r.custom ? ' <span class="chip">custom</span>' : ''}</div>
        <div class="ov-shipped" title="Shipped value">${esc(r.shipped) || '<em>—</em>'}</div>
        <textarea class="ov-value" data-key="${esc(r.key)}" aria-label="Override value for ${esc(r.key)}" rows="1">${esc(r.value)}</textarea>
        <button class="ov-reset" data-key="${esc(r.key)}" title="Restore shipped value" ${r.overridden ? '' : 'disabled'}>↺</button>
      </div>`).join('') || '<p class="muted">No matching keys.</p>';
  }
  $('#langSelect').addEventListener('change', (e) => { contentLang = e.target.value; renderContentTab(); previewLang = contentLang; refreshPreview(); });
  $('#contentSearch').addEventListener('input', renderContentTab);
  $('#onlyOverridden').addEventListener('change', renderContentTab);
  $('#contentRows').addEventListener('input', (e) => {
    const el = e.target.closest('.ov-value');
    if (!el) return;
    ov.set(contentLang, el.dataset.key, el.value);
    contentEdited.add(`${contentLang}|${el.dataset.key}`);
    paintDirtyBanner(dirty.state);
  });
  $('#contentRows').addEventListener('click', (e) => {
    const btn = e.target.closest('.ov-reset');
    if (!btn) return;
    ov.remove(contentLang, btn.dataset.key);
    renderContentTab();
    paintDirtyBanner(dirty.state);
  });
  $('#addKeyBtn').addEventListener('click', () => {
    const key = prompt('New key (dot.case, e.g. tour_meetDriver):');
    if (!key) return;
    const value = prompt(`Value for "${key}" in ${contentLang}:`, '') || '';
    const r = ov.add(contentLang, key.trim(), value);
    if (!r.ok) { toast('Could not add key.', 'bad'); return; }
    renderContentTab();
    paintDirtyBanner(dirty.state);
  });

  /* =======================================================================
     BRAND TAB — setting-brand
     ======================================================================= */
  function paintBrandView() {
    const v = brand.view();
    $('#bCompany').value = CONFIG.BRAND_COMPANY || '';
    $('#bSystem').value = CONFIG.BRAND_SYSTEM || '';
    $('#bTagline').value = CONFIG.BRAND_TAGLINE || '';
    $('#bLogoPreview').src = v.logo;
    $('#bLogoName').textContent = v.isDraft ? '(unsaved upload)' : (brand.hasCustomLogo() ? 'Custom logo' : 'Default logo');
  }
  ['bCompany', 'bSystem', 'bTagline'].forEach((id) => $(`#${id}`).addEventListener('input', () => paintDirtyBanner(dirty.state)));
  $('#bLogoFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const v = brand.validateLogoFile(file);
    if (!v.ok) { toast(v.message || 'Invalid logo file.', 'bad'); return; }
    const dataUrl = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
    brand.setDraftLogo(dataUrl);
    paintBrandView();
    paintDirtyBanner(dirty.state);
  });
  $('#bLogoRemove').addEventListener('click', () => { brand.removeLogo(); paintBrandView(); paintDirtyBanner(dirty.state); });
  $('#bReset').addEventListener('click', async () => {
    if (!confirm('Reset brand (logo, company name, system name, tagline) to defaults?')) return;
    await brand.reset();
    dirty.commit('brand');
    paintBrandView();
    paintDirtyBanner(dirty.state);
    toast('Brand reset to defaults.', 'ok');
  });

  /* =======================================================================
     FONT TAB — setting-font
     ======================================================================= */
  function renderFontTab() {
    const opts = font.options();
    $('#fontOptions').innerHTML = opts.map((o) => `
      <label class="font-opt${o.id === font.current() ? ' on' : ''}">
        <input type="radio" name="font" value="${esc(o.id)}" ${o.id === font.current() ? 'checked' : ''}>
        <span class="font-opt-label">${esc(o.label)}</span>
        <span class="font-opt-sample" style="font-family:${esc(o.stack)}">${esc(o.sample)}</span>
      </label>`).join('');
  }
  $('#fontOptions').addEventListener('change', (e) => {
    const input = e.target.closest('input[name="font"]');
    if (!input) return;
    font.preview(input.value);
    renderFontTab();
    paintDirtyBanner(dirty.state);
  });
  function paintFontView() { renderFontTab(); }

  /* =======================================================================
     SETTINGS TABS — Contact / Links / Affiliates / Homepage stats / Vehicles /
     Currencies. Six specific tabs instead of one catch-all "Settings" tab, so
     the nav says what's actually in each one. Plain localStorage overrides on
     top of js/data.js, same pattern as Brand — no vendor skill, the shape is
     page-specific and small enough not to need one. Schema
     (SETTINGS_TABS/SETTINGS_FIELDS/coerce/settingsOverrides) is above.
     ======================================================================= */
  function fieldsFor(tabId) { return SETTINGS_FIELDS.filter((f) => f.tab === tabId); }
  function renderSettingsFieldHTML(f) {
    const current = getPath(settingsOverrides(), f.id);
    const value = current === undefined ? '' : String(current);
    const shipped = esc(String(f.shipped ? (f.shipped() ?? '') : ''));
    if (f.type === 'select') {
      return `<label for="set_${esc(f.id)}">${esc(f.label)}</label>
        <select id="set_${esc(f.id)}" data-setting="${esc(f.id)}">
          <option value="">(shipped: ${shipped || 'default'})</option>
          ${f.options.map((o) => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        </select>`;
    }
    return `<label for="set_${esc(f.id)}">${esc(f.label)}</label>
      <input type="${f.type === 'number' ? 'number' : 'text'}" id="set_${esc(f.id)}" data-setting="${esc(f.id)}" value="${esc(value)}" placeholder="${shipped}">`;
  }
  function renderSettingsTab(tabId) {
    const el = $(`#settingsForm-${tabId}`);
    if (!el) return;
    const groups = [];
    fieldsFor(tabId).forEach((f) => {
      let g = groups.find((x) => x.name === f.group);
      if (!g) groups.push(g = { name: f.group, fields: [] });
      g.fields.push(f);
    });
    el.innerHTML = groups.map((g) => `
      <fieldset class="settings-group"><legend>${esc(g.name)}</legend><div class="settings-grid">
        ${g.fields.map(renderSettingsFieldHTML).join('')}
      </div></fieldset>`).join('');
  }
  function renderAllSettingsTabs() { SETTINGS_TABS.forEach((t) => renderSettingsTab(t.id)); }
  function readSettingsDraft() {
    const out = {};
    SETTINGS_FIELDS.forEach((f) => { const el = $(`[data-setting="${f.id}"]`); out[f.id] = coerce(f, el ? el.value : ''); });
    return out;
  }
  function baselineSettings() {
    const out = {};
    SETTINGS_FIELDS.forEach((f) => { out[f.id] = coerce(f, getPath(settingsOverrides(), f.id)); });
    return out;
  }
  async function applySettings(fields) {
    const patch = CONFIG.SETTINGS_OVERRIDES || {};
    Object.entries(fields).forEach(([id, value]) => setPath(patch, id, value === '' ? '' : value));
    await saveConfig({ SETTINGS_OVERRIDES: patch });
  }
  $('main').addEventListener('input', (e) => { if (e.target.closest('[data-setting]')) paintDirtyBanner(dirty.state); });
  $('main').addEventListener('change', (e) => { if (e.target.closest('[data-setting]')) paintDirtyBanner(dirty.state); });
  $('main').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-settings-reset]');
    if (!btn) return;
    const tabId = btn.dataset.settingsReset;
    const tab = SETTINGS_TABS.find((t) => t.id === tabId);
    if (!confirm(`Reset "${tab ? tab.label : tabId}" fields to shipped defaults?`)) return;
    const patch = CONFIG.SETTINGS_OVERRIDES || {};
    fieldsFor(tabId).forEach((f) => setPath(patch, f.id, ''));
    await saveConfig({ SETTINGS_OVERRIDES: patch });
    dirty.commit('settings', baselineSettings());
    renderSettingsTab(tabId);
    paintDirtyBanner(dirty.state);
    toast(`${tab ? tab.label : tabId} reset to defaults.`, 'ok');
  });

  /* =======================================================================
     BACKUP TAB — data-backup-restore
     ======================================================================= */
  $('#exportBtn').addEventListener('click', () => {
    const r = backup.export();
    if (!r.ok) { toast('Export failed.', 'bad'); return; }
    const blob = new Blob([r.text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = r.fileName;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Exported.', 'ok');
  });
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const plan = backup.plan(text, { mode: 'merge' });
    if (!plan.ok) { toast(`Import refused: ${plan.reason}`, 'bad'); return; }
    const summary = `This will write ${plan.rows} row(s)${plan.config ? ' + settings' : ''}.`
      + (plan.warnings.length ? `\nWarnings: ${plan.warnings.join(', ')}` : '');
    if (!confirm(`${summary}\n\nProceed?`)) return;
    const r = await backup.restore(text, { mode: 'merge', confirmed: true });
    if (!r.ok) { toast('Restore had failures — check console.', 'bad'); console.warn(r); return; }
    toast('Imported. Reloading…', 'ok');
    setTimeout(() => location.reload(), 900);
  });

  /* =======================================================================
     LIVE PREVIEW — the right-hand pane shows the screen(s) where the tab's items
     appear on the website (Screens 1, 2, 3… in priority order), your unsaved edits
     as you type, every change numbered 1, 2, 3… on both sides, and the item you
     click on the left. Message protocol: js/app.js → ADMIN LIVE PREVIEW.
     ======================================================================= */
  const slugify = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const SAMPLE = (() => {
    const c = SITE_DATA.countries && SITE_DATA.countries[0];
    const a = c && c.airports[0];
    if (!a) return { product: '', tour: '' };
    const [code, , city] = Array.isArray(a) ? a : [a.code, a.name, a.city];
    const base = `#/explore/all/${c.region}/${c.id}/${slugify(city)}`;
    return { product: `${base}/at-${code.toLowerCase()}`, tour: `${base}/tour` };
  })();
  const SCENE_LABEL = {
    '': 'Home page', '#/about': 'About Us page', '#/contact': 'Contact page', '#/partner': 'Partner With Us page', '#/services': 'Our Services page',
    '#/destinations': 'Destinations page', '#/policies': 'Policies page', [SAMPLE.product]: 'Airport transfer page', [SAMPLE.tour]: 'City tour page',
    'flow:vehicles': 'Booking – choose vehicle', 'flow:contact': 'Booking – details & extras', 'flow:payment': 'Booking – payment & summary',
    'tab:tour': 'Booking box – tour hours', 'sheet:cur': 'Currency picker', '#plan': 'Booking box', '#stats': 'Stats bar',
    '#socials': 'Footer – social links', '#chat': 'Chat with us – messengers', '#newsletter': 'Newsletter sign-up', '#ftrEmail': 'Footer – e-mail & hours',
  };
  // where each tab's items appear, most important first ([scene] or [scene, label])
  const SCREENS = {
    content: ['', '#/about', '#/contact', '#/services', 'flow:vehicles', 'flow:contact', 'flow:payment'],
    bookings: ['flow:payment', '#plan'],
    booking: ['tab:tour', SAMPLE.tour],
    vehicles: ['flow:vehicles', 'flow:payment'],
    prices: ['flow:vehicles', SAMPLE.product, 'flow:contact', 'flow:payment'],
    payments: ['flow:payment'],
    currencies: ['sheet:cur', 'flow:vehicles'],
    images: ['', '#/about', SAMPLE.product, 'flow:vehicles'],
    brand: [''], font: ['', '#/about'],
    links: ['#socials', '#chat'],
    notice: [['', 'Notice pop-up (home page)']],
    emails: [['', 'Home page (e-mails are sent, not shown on the site)']],
    notifications: ['#chat', '#/contact', '#/partner', '#newsletter'],
    contact: ['#/contact', '#ftrEmail'],
    homestats: ['#stats', ['#plan', 'Booking box – "booked yesterday" line']],
    affiliates: [['#plan', 'Booking box – Flight / Hotel / Tickets']],
    staff: [''], backup: [''],
  };
  const screensOf = (tab) => (SCREENS[tab] || ['']).map((x) => (Array.isArray(x) ? { scene: x[0], label: x[1] } : { scene: x, label: SCENE_LABEL[x] || x || 'Home page' }));
  const SETTING_SEL = (id) => (id === 'company.email' ? '#ftrEmail' : id === 'company.hours' ? '#ftrHours' : id === 'company.copyright' ? '#ftrCopy'
    : id.startsWith('messengers.') ? '#chat' : id.startsWith('guests.') ? '#guestsLine' : id.startsWith('currencies.') ? '.approx, .veh-price'
      : id.startsWith('affiliate.') ? '#planTabs' : id.startsWith('stats.') ? `#statsGrid .stat:has(.stat-ic.${id.split('.')[1]})` : '');
  const SETTING_SCENE = (id) => (id.startsWith('company.') ? '#ftrEmail' : id.startsWith('messengers.') ? '#chat' : id.startsWith('guests.') || id.startsWith('affiliate.') ? '#plan'
    : id.startsWith('stats.') ? '#stats' : id.startsWith('currencies.') ? 'flow:vehicles' : undefined);
  const IMAGE_SEL = (k) => {
    const [kind, id] = k.split('.');
    return kind === 'hero' ? '#hero' : kind === 'region' ? `#regions a[href$="/${id}"] img` : kind === 'service' ? `#serviceCards a[href$="/${id}"] img`
      : kind === 'country' ? `#destGrid a[href$="/${id}"] img` : kind === 'city' ? '#destGrid' : kind === 'page' ? '.page-hero img, .prose img' : kind === 'vehicle' ? '.veh-img img' : '';
  };
  const IMAGE_SCENE = (k) => (k.startsWith('page.about') ? '#/about' : k.startsWith('vehicle.') ? 'flow:vehicles' : '');
  const literal = (s) => (String(s || '').split(/\{\w+\}/).sort((x, y) => y.length - x.length)[0] || '').trim();
  const vName = (v) => (v && v.name && (v.name[previewLang] || v.name.en)) || '';
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const DRAFT_KEYS = { images: 'IMAGE_OVERRIDES', social: 'SOCIAL_LINKS', booking: 'TOUR_HOURS', fx: 'FX_MODE', prices: 'PRICES', vehicles: 'VEHICLES', notices: 'SITE_NOTICES' };
  function previewDraftConfig() {
    const cfg = JSON.parse(JSON.stringify(CONFIG));
    cfg.I18N_OVERRIDES = ov.draft;
    const b = brand.readDraft(currentBrandFields());
    Object.assign(cfg, { BRAND_LOGO: b.logo, BRAND_COMPANY: b.company, BRAND_SYSTEM: b.system, BRAND_TAGLINE: b.tagline });
    cfg.FONT = font.current();
    const so = cfg.SETTINGS_OVERRIDES || {};
    Object.entries(readSettingsDraft()).forEach(([id, v]) => setPath(so, id, v));
    cfg.SETTINGS_OVERRIDES = so;
    Object.entries(DRAFT_KEYS).forEach(([id, k]) => { if (dirty.isDirty(id)) cfg[k] = NEW_TABS[id].read(); });
    if (dirty.isDirty('payments')) cfg.PAYMENTS = { ...(cfg.PAYMENTS || {}), methods: NEW_TABS.payments.read() };
    if (dirty.isDirty('notices')) cfg.ADMIN_NOTICE = null;
    cfg.__pvNotice = currentTab === 'notice';
    return cfg;
  }
  /** What changed on this tab (vs. saved): [{ label, text?, img?, sel?, scene?, left? }].
      The frame finds text → image → selector; with no `scene` it works out which screen the text is on. */
  function previewMarks(tab) {
    const out = [];
    if (tab === 'content') {
      const now = ov.draft[contentLang] || {};
      const was = (CONFIG.I18N_OVERRIDES || {})[contentLang] || {};
      new Set([...Object.keys(now), ...Object.keys(was)]).forEach((key) => {
        if ((now[key] || '') === (was[key] || '')) return;
        out.push({ label: key, text: literal(ov.effective(contentLang, key)), left: $(`.ov-value[data-key="${CSS.escape(key)}"]`)?.closest('.ov-row') });
      });
    } else if (tab === 'brand') {
      const b = brand.readDraft(currentBrandFields());
      const base = brand.baseline();
      if (b.logo !== base.logo) out.push({ label: 'Logo', sel: '.logo img', scene: '', left: $('.logo-row') });
      if (b.company !== base.company) out.push({ label: 'Company name', text: b.company, left: $('label[for=bCompany]') });
      if (b.tagline !== base.tagline) out.push({ label: 'Tagline', text: b.tagline, left: $('label[for=bTagline]') });
    } else if (tab === 'images') {
      const now = NEW_TABS.images.read();
      const was = CONFIG.IMAGE_OVERRIDES || {};
      new Set([...Object.keys(now), ...Object.keys(was)]).forEach((k) => {
        if (now[k] !== was[k]) out.push({ label: k, img: now[k] || '', sel: IMAGE_SEL(k), scene: IMAGE_SCENE(k), left: $(`.img-row[data-key="${CSS.escape(k)}"]`) });
      });
    } else if (tab === 'booking' && dirty.isDirty('booking')) {
      out.push({ label: 'Tour hours', sel: '#hoursSeg', scene: 'tab:tour', left: $('#hoursChoices') });
    } else if (tab === 'prices' && dirty.isDirty('prices')) {
      out.push({ label: 'Prices', sel: '.veh-price', scene: 'flow:vehicles', left: $('#priceTable') });
    } else if (tab === 'payments' && dirty.isDirty('payments')) {
      out.push({ label: 'Payment methods', sel: '.pay-grid', scene: 'flow:payment', left: $('#payMethods') });
    } else if (tab === 'vehicles') {
      const was = NEW_TABS.vehicles.baseline();
      NEW_TABS.vehicles.read().forEach((v, i) => {
        if (!same(v, was.find((x) => x.id === v.id))) out.push({ label: vName(v) || 'New vehicle', text: vName(v), sel: '.veh', scene: 'flow:vehicles', left: $(`.veh-card[data-i="${i}"]`) });
      });
    } else if (tab === 'notice') {
      const was = NEW_TABS.notices.baseline();
      NEW_TABS.notices.read().forEach((n) => {
        if (!same(n, was.find((x) => x.id === n.id))) out.push({ label: n.title || 'New notice', sel: `[data-notice-id="${CSS.escape(n.id)}"]`, scene: '', left: $(`.nt-card[data-id="${CSS.escape(n.id)}"]`) });
      });
    }
    if (SETTINGS_TABS.some((t) => t.id === tab)) {
      const now = readSettingsDraft();
      const was = baselineSettings();
      fieldsFor(tab).filter((f) => now[f.id] !== was[f.id]).forEach((f) => {
        const v = String(now[f.id] === '' ? (f.shipped() ?? '') : now[f.id]);
        out.push({ label: f.label, text: f.type === 'number' || /^https?:/.test(v) ? '' : v, sel: SETTING_SEL(f.id), scene: SETTING_SCENE(f.id), left: $(`label[for="set_${CSS.escape(f.id)}"]`) });
      });
      if (tab === 'links' && dirty.isDirty('social')) out.push({ label: 'Social links', sel: '#socials', scene: '#socials', left: $('#socialList') });
    }
    return out;
  }
  /** The item you clicked on the left → { scene?, text?, img?, sel? } to open and highlight on the right. */
  function spotFor(tab, el) {
    if (tab === 'content') {
      const ta = el.closest('.ov-row')?.querySelector('.ov-value');
      return ta && { text: literal(ov.effective(contentLang, ta.dataset.key)) };
    }
    if (tab === 'vehicles') {
      const c = el.closest('.veh-card');
      const v = c && NEW_TABS.vehicles.read()[+c.dataset.i];
      return v && { scene: 'flow:vehicles', text: vName(v), sel: '.veh' };
    }
    if (tab === 'images') {
      const r = el.closest('.img-row');
      return r && { scene: IMAGE_SCENE(r.dataset.key), img: NEW_TABS.images.read()[r.dataset.key] || '', sel: IMAGE_SEL(r.dataset.key) };
    }
    if (tab === 'notice') { const c = el.closest('.nt-card'); return c && { scene: '', sel: `[data-notice-id="${CSS.escape(c.dataset.id)}"]` }; }
    if (tab === 'payments') return el.closest('#payMethods') && { scene: 'flow:payment', sel: '.pay-grid' };
    if (tab === 'prices') {
      if (el.closest('#extrasList')) return { scene: 'flow:contact', sel: '.extras' };
      if (el.closest('#surchargeList')) return { scene: 'flow:vehicles', sel: '.surch, .veh-price' };
      return el.closest('#priceTable, #priceScope, #priceList') && { scene: 'flow:vehicles', sel: '.veh-price' };
    }
    if (tab === 'booking') return el.closest('#hoursChoices') && { scene: 'tab:tour', sel: '#hoursSeg' };
    if (tab === 'brand') return el.closest('.logo-row') && { scene: '', sel: '.logo img' };
    if (tab === 'links' && el.closest('#socialList')) return { scene: '#socials', sel: '#socials' };
    if (SETTINGS_TABS.some((t) => t.id === tab)) {
      const inp = el.closest('[data-setting]') || (el.tagName === 'LABEL' && el.htmlFor.startsWith('set_') ? $(`#${CSS.escape(el.htmlFor)}`) : null);
      if (!inp) return null;
      const id = inp.dataset.setting;
      const f = SETTINGS_FIELDS.find((x) => x.id === id);
      const v = String(inp.value || (f && f.shipped && f.shipped()) || '');
      return { scene: SETTING_SCENE(id), sel: SETTING_SEL(id), text: !f || f.type === 'number' || /^https?:/.test(v) ? '' : v };
    }
    return null;
  }
  const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return `${(h >>> 0).toString(36)}.${str.length}`; };
  let navTab = null;
  let curScene = '';
  let sceneSeq = 0; // bumped only when the admin picks a screen; the frame keeps screens it opened itself
  const setScene = (sc) => { curScene = sc; sceneSeq++; };
  let curSpot = null;
  let lastEdit = null;
  let pendingFocus = 0;
  let marksNow = [];
  let markInfo = { found: [], where: [] };
  const post = (msg) => { const f = $('#previewFrame'); if (frameOrigin && f.contentWindow) f.contentWindow.postMessage(msg, frameOrigin); };
  function pushPreview() {
    const f = $('#previewFrame');
    if (!pvReady || !frameOrigin || $('#preview').hidden || !f.contentWindow) return;
    if (currentTab !== navTab) { navTab = currentTab; setScene(screensOf(currentTab)[0].scene); curSpot = null; lastEdit = null; markInfo = { found: [], where: [] }; }
    const cfg = previewDraftConfig();
    marksNow = previewMarks(currentTab);
    const focus = lastEdit ? marksNow.findIndex((m) => m.left && m.left.contains(lastEdit)) + 1 : 0;
    lastEdit = null;
    // you are typing in an item that lives on another screen → show that screen
    if (focus && marksNow[focus - 1].scene !== undefined && marksNow[focus - 1].scene !== curScene) setScene(marksNow[focus - 1].scene);
    pendingFocus = focus;
    paintPreviewBar();
    post({
      type: 'lv-preview', cfg, sig: hash(JSON.stringify(cfg)), scene: curScene, sceneSeq, focus, spot: curSpot,
      marks: marksNow.map(({ label, text, img, sel, scene }) => ({ label, text, img, sel, scene })),
    });
  }
  function previewNav() { pushPreview(); }
  function goScene(scene, focus = 0) { setScene(scene); curSpot = null; paintPreviewBar(); post({ type: 'lv-preview-go', scene, sceneSeq, focus }); }
  /** Screens for this tab: the ones holding changes first (in change order), then the rest. */
  function orderedScreens() {
    const list = screensOf(currentTab);
    markInfo.where.forEach((w) => { if (w !== null && w !== undefined && !list.some((s) => s.scene === w)) list.push({ scene: w, label: SCENE_LABEL[w] || w }); });
    const first = (sc) => { const i = markInfo.where.indexOf(sc); return i < 0 ? 1e9 : i; };
    return list.map((s, i) => ({ ...s, i })).sort((a, b) => first(a.scene) - first(b.scene) || a.i - b.i);
  }
  function paintPreviewBar() {
    $$('[data-pv-n]').forEach((el) => el.removeAttribute('data-pv-n'));
    marksNow.forEach((m, i) => { if (m.left) m.left.setAttribute('data-pv-n', i + 1); });
    const screens = orderedScreens();
    const count = (sc) => markInfo.where.filter((w) => w === sc).length;
    $('#pvScreens').innerHTML = `<b>Screens:</b>${screens.map((s, i) => `<button class="pv-scr${s.scene === curScene ? ' on' : ''}" type="button" data-scene="${esc(s.scene)}" title="${esc(s.label)}">
        <b>${i + 1}</b><span>${esc(s.label)}</span>${count(s.scene) ? `<i>${count(s.scene)}</i>` : ''}</button>`).join('')}`;
    const box = $('#pvMarks');
    box.hidden = !marksNow.length;
    box.innerHTML = marksNow.length ? `<b>Unsaved changes:</b>${marksNow.map((m, i) => {
      const w = markInfo.where[i];
      const miss = markInfo.found.length && !markInfo.found[i];
      const where = w === null ? 'not shown on the website' : w !== undefined ? (SCENE_LABEL[w] || w) : '';
      return `<button class="pv-chip${miss ? ' miss' : ''}" type="button" data-n="${i + 1}" title="${esc(m.label)}${where ? ` – ${esc(where)}` : ''}"><b>${i + 1}</b><span>${esc(m.label)}${where && miss ? ` · ${esc(where)}` : ''}</span></button>`;
    }).join('')}` : '';
  }
  function paintMarkFound(d) {
    if (typeof d.scene === 'string') curScene = d.scene;
    markInfo = { found: d.found || [], where: d.where || [] };
    paintPreviewBar();
    // the change you are typing is on another screen (found by its text) → open it
    const n = pendingFocus;
    if (n && !markInfo.found[n - 1] && markInfo.where[n - 1] !== null && markInfo.where[n - 1] !== undefined && markInfo.where[n - 1] !== curScene) {
      pendingFocus = 0;
      goScene(markInfo.where[n - 1], n);
    } else if (n && markInfo.found[n - 1]) pendingFocus = 0;
  }
  function showChange(n) {
    const w = markInfo.where[n - 1];
    goScene(w !== null && w !== undefined ? w : curScene, n);
  }
  $('#pvScreens').addEventListener('click', (e) => { const c = e.target.closest('[data-scene]'); if (c) goScene(c.dataset.scene); });
  $('#pvMarks').addEventListener('click', (e) => { const c = e.target.closest('[data-n]'); if (c) showChange(+c.dataset.n); });
  $('main').addEventListener('input', (e) => { lastEdit = e.target; schedulePreview(); });
  // text boxes already reported on input; their 'change' (on leaving the box) must not pull the preview back
  $('main').addEventListener('change', (e) => { if (e.target.matches('textarea, input:not([type]), input[type=text], input[type=url], input[type=email], input[type=number], input[type=search]')) return; lastEdit = e.target; schedulePreview(); });
  // click an item on the left → its screen opens on the right with the item outlined
  $('main').addEventListener('click', (e) => {
    if ($('#preview').hidden || e.target.closest('button.btn, [data-tab-save], .toolbar')) return;
    const n = e.target.closest('[data-pv-n]');
    if (n) { showChange(+n.dataset.pvN); return; }
    const spot = spotFor(currentTab, e.target);
    if (!spot) return;
    curSpot = spot;
    if (spot.scene !== undefined && spot.scene !== null) setScene(spot.scene);
    paintPreviewBar();
    post({ type: 'lv-preview-spot', spot, sceneSeq });
  });

  /* ---------- "Save" on every tab (green confirmation) ---------- */
  const SAVE_FOR = { content: 'content', brand: 'brand', font: 'font', ...Object.fromEntries(SETTINGS_TABS.map((t) => [t.id, 'settings'])) };
  Object.entries(SAVE_FOR).forEach(([tab, section]) => {
    const host = $(`#tab-${tab}`);
    if (!host || host.querySelector('[data-tab-save]')) return;
    const p = document.createElement('p');
    p.className = 'tab-save';
    p.innerHTML = `<button class="btn primary" type="button" data-tab-save="${section}">Save</button>`;
    host.appendChild(p);
  });
  $('main').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tab-save]');
    if (!b) return;
    const id = b.dataset.tabSave;
    b.disabled = true; b.textContent = 'Saving…';
    try {
      if (dirty.isDirty(id)) {
        const r = (await dirty.saveAll()).find((x) => x.id === id);
        if (r && r.status === 'failed') throw r.error || new Error('Save failed');
      }
      toast('✓ Saved', 'ok');
      renderContentTab(); paintBrandView(); paintFontView(); renderAllSettingsTabs();
    } catch (err) { toast(err.message || 'Save failed', 'bad'); }
    b.disabled = false; b.textContent = 'Save';
  });

  /* ---------- init ---------- */
  font.apply();
  showTab('content');
  renderContentTab();
  paintBrandView();
  paintFontView();
  renderAllSettingsTabs();
  Object.values(NEW_TABS).forEach((tab) => tab.render());
  NEW_TABS.notifications.start();   // live customer-activity feed + sounds
  pvReady = true;
  paintDirtyBanner(dirty.state);
})();
