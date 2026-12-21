/* =========================================================================
   SAMPLE TOURS – Admin tabs: Images · Social links · Booking options ·
   Payments · Emails · Bookings, plus the admin sign-in gate.

   Every tab edits one top-level config key through ctx.saveConfig(patch):
     IMAGE_OVERRIDES  { "<slot key>": url }        empty slot = shipped image
     SOCIAL_LINKS     [{ platform, url, label? }]
     TOUR_HOURS       [4, 6, 8, …]                  any of 4–14
     PAYMENTS         { methods: [...] }
     EMAIL_TEMPLATES  { auto: 'pending'|'confirmation', pending: {<lang>: {subject, body}}, confirmation: {…} }
   ========================================================================= */

const clone = (o) => JSON.parse(JSON.stringify(o ?? null));

/* ======================================================================= */
/* Sign-in gate – admin role required (Supabase, real-time)                 */
/* ======================================================================= */
export async function adminGate({ BE, $, esc }) {
  await BE.ready;
  const gate = $('#gate');
  if (!BE.enabled) {
    gate.hidden = false;
    gate.innerHTML = `<div class="gate-card"><img src="assets/img/logo-admin.png" alt=""><h2>Database not connected</h2>
      <p>${BE.configured ? 'Supabase could not be reached. Check your connection and reload.' : 'Fill in <code>js/backend-config.js</code> (Supabase URL + anon key) or run <code>node scripts/supabase-setup.mjs</code>.'}</p>
      <button class="btn" onclick="location.reload()">Reload</button></div>`;
    return new Promise(() => {}); // stay on the gate
  }
  // arrived from a password-reset e-mail: choose the new password first
  if (BE.urlEvent && BE.urlEvent.kind === 'reset' && BE.auth.user()) {
    gate.hidden = false;
    gate.innerHTML = `<div class="gate-card"><img src="assets/img/logo-admin.png" alt=""><h2>Choose a new password</h2>
      <form id="gReset"><input type="password" name="pw" placeholder="New password (min. 6 characters)" minlength="6" required autocomplete="new-password">
      <button class="btn primary" type="submit">Save password</button></form><p id="gMsg" class="muted"></p></div>`;
    await new Promise((resolve) => {
      $('#gReset').onsubmit = async (e) => {
        e.preventDefault();
        const r = await BE.auth.updatePassword(String(new FormData(e.target).get('pw')));
        if (r.ok) resolve(); else $('#gMsg').textContent = 'Could not save - the link may have expired. Request a new one.';
      };
    });
  }
  for (;;) {
    const u = BE.auth.user();
    const role = u ? await BE.auth.role() : 'customer';
    if (u && ['admin', 'manager', 'staff'].includes(role)) { gate.hidden = true; return { mode: 'live', user: u, role }; }
    gate.hidden = false;
    gate.innerHTML = u
      ? `<div class="gate-card"><img src="assets/img/logo-admin.png" alt=""><h2>No admin access</h2><p>${esc(u.email)} is signed in but is not registered as staff.</p>
          <p class="muted" style="font-size:12px">An admin can add this e-mail in <b>Admin → Staff</b>.</p>
          <button class="btn" id="gSignOut">Sign out</button></div>`
      : `<div class="gate-card"><img src="assets/img/logo-admin.png" alt=""><h2 id="gTitle">Admin sign-in</h2>
          <button class="btn gbtn" id="gGoogle" type="button">Continue with Google</button>
          <form id="gForm"><input name="name" placeholder="Your name" autocomplete="name" hidden>
          <input type="email" name="email" placeholder="Email" required autocomplete="username">
          <input type="password" name="pw" placeholder="Password (min. 6 characters)" required minlength="6" autocomplete="current-password">
          <button class="btn primary" type="submit" id="gSubmit">Sign in</button></form>
          <button class="gtoggle" id="gMode" type="button">First time? Create your password</button><br>
          <button class="gtoggle" id="gForgot" type="button">Forgot password?</button>
          <p id="gMsg" class="muted"></p></div>`;
    await new Promise((resolve) => {
      const off = BE.auth.onChange(() => { off(); resolve(); });
      if (u) { $('#gSignOut').onclick = () => BE.auth.signOut(); return; }
      $('#gGoogle').onclick = async () => {
        if (!(await BE.auth.providers()).google) { $('#gMsg').textContent = 'Google sign-in is not switched on yet – use e-mail and password.'; return; }
        BE.auth.signInGoogle();
      };
      let signup = false;
      $('#gMode').onclick = () => {
        signup = !signup;
        $('#gForm [name=name]').hidden = !signup;
        $('#gTitle').textContent = signup ? 'Create your staff password' : 'Admin sign-in';
        $('#gSubmit').textContent = signup ? 'Create account' : 'Sign in';
        $('#gMode').textContent = signup ? 'I already have a password' : 'First time? Create your password';
      };
      $('#gForgot').onclick = async () => {
        const email = String($('#gForm [name=email]').value).trim().toLowerCase();
        if (!email) { $('#gMsg').textContent = 'Type your e-mail first.'; return; }
        const r = await BE.auth.resetPassword(email);
        $('#gMsg').textContent = r.ok ? 'Password reset link sent – check your e-mail.' : 'Could not send the link – try again later.';
      };
      $('#gForm').onsubmit = async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const email = String(f.get('email')).trim().toLowerCase();
        const pw = String(f.get('pw'));
        if (signup) {
          const r = await BE.auth.signUp(String(f.get('name') || '').trim() || email.split('@')[0], email, pw, 'en');
          $('#gMsg').textContent = !r.ok ? (r.error === 'msgEmailRegistered' ? 'This e-mail already has an account – sign in instead.' : 'Could not create the account.')
            : r.needsConfirm ? 'Check your e-mail and click the confirmation link, then sign in here.' : '';
          return;
        }
        const r = await BE.auth.signIn(email, pw);
        if (!r.ok) $('#gMsg').textContent = r.error === 'msgConfirmEmailFirst' ? 'Please confirm your email first (check your inbox).' : 'Email or password is incorrect.';
      };
    });
  }
}

/* ======================================================================= */
/* Images – every photo on the site (and hero videos)                       */
/* ======================================================================= */
export function createImagesTab(ctx) {
  const { $, esc, CONFIG, saveConfig, toast, BE, SITE_DATA, onDirty } = ctx;
  const L = SITE_DATA;
  const airports = (c) => c.airports.map((a) => (Array.isArray(a) ? { code: a[0], name: a[1], city: a[2] } : a));
  const SLOTS = [];
  const add = (group, key, label, def, kind = 'image') => SLOTS.push({ group, key, label, def, kind });
  L.hero.slides.forEach((s, i) => {
    add('Hero (top of homepage)', `hero.${i}.poster`, `Slide ${i + 1} – photo`, s.poster);
    add('Hero (top of homepage)', `hero.${i}.video`, `Slide ${i + 1} – video (MP4, muted, < 50 MB)`, s.video, 'video');
  });
  L.regions.forEach((r) => add('Explore Worldwide (regions)', `region.${r.id}`, r.name, r.img));
  L.services.forEach((s) => add('Our Services', `service.${s.id}`, s.title, s.img));
  add('Banners & pages', 'banner.ticket', 'Search banner background (Our Services)', 'https://images.unsplash.com/photo-1519046904884-53103b34b206?auto=format&fit=crop&w=1600&q=70');
  add('Banners & pages', 'page.about', 'About Us page header', 'assets/img/service-private-tour.png');
  L.countries.forEach((c) => add('Countries', `country.${c.id}`, `${c.flag} ${c.name}`, c.img));
  const cities = [];
  L.countries.forEach((c) => [...new Set([...airports(c).map((a) => a.city), ...(c.extraCities || [])])].forEach((city) => cities.push({ city, c })));
  cities.forEach(({ city, c }) => add('Cities', `city.${city}`, `${city} (${c.name})`, L.cityImg[city] || c.img));

  let draft = clone(CONFIG.IMAGE_OVERRIDES || {});
  let filter = '';
  const effective = (s) => draft[s.key] || s.def;

  function thumb(s) {
    const src = esc(effective(s));
    return s.kind === 'video'
      ? `<video src="${src}" muted playsinline preload="metadata" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'img-none',textContent:'no video yet'}))"></video>`
      : `<img src="${src}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'img-none',textContent:'missing'}))">`;
  }
  function render() {
    const q = filter.trim().toLowerCase();
    const groups = [];
    SLOTS.filter((s) => !q || s.label.toLowerCase().includes(q) || s.key.toLowerCase().includes(q) || s.group.toLowerCase().includes(q)).forEach((s) => {
      let g = groups.find((x) => x.name === s.group);
      if (!g) groups.push(g = { name: s.group, slots: [] });
      g.slots.push(s);
    });
    $('#imagesList').innerHTML = groups.map((g) => `<details class="settings-group img-group" ${q || g.name.startsWith('Hero') || g.name.startsWith('Explore') ? 'open' : ''}>
      <summary>${esc(g.name)} <span class="muted">(${g.slots.length}${g.slots.some((s) => draft[s.key]) ? ` · ${g.slots.filter((s) => draft[s.key]).length} changed` : ''})</span></summary>
      ${g.slots.map((s) => `<div class="img-row${draft[s.key] ? ' changed' : ''}" data-key="${esc(s.key)}">
        <div class="img-thumb">${thumb(s)}</div>
        <div class="img-meta"><b>${esc(s.label)}</b>
          <input class="img-url" type="url" value="${esc(draft[s.key] && !draft[s.key].startsWith('data:') ? draft[s.key] : '')}" placeholder="${draft[s.key] && draft[s.key].startsWith('data:') ? '(uploaded file)' : 'Default: ' + esc(s.def)}" aria-label="Image URL for ${esc(s.label)}"></div>
        <div class="img-actions"><label class="btn">Upload<input type="file" accept="${s.kind === 'video' ? 'video/mp4,video/webm' : 'image/*'}" hidden></label>
          <button class="btn" data-reset ${draft[s.key] ? '' : 'disabled'}>Reset</button></div>
      </div>`).join('')}</details>`).join('') || '<p class="muted">No matching image.</p>';
  }
  function setSlot(key, url) {
    if (url) draft[key] = url; else delete draft[key];
    const s = SLOTS.find((x) => x.key === key);
    const row = $(`.img-row[data-key="${CSS.escape(key)}"]`);
    if (row && s) {
      row.classList.toggle('changed', !!url);
      row.querySelector('.img-thumb').innerHTML = thumb(s);
      row.querySelector('[data-reset]').disabled = !url;
    }
    onDirty();
  }
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const type = cv.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise((r) => cv.toBlob(r, type, 0.84));
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + (type === 'image/webp' ? '.webp' : '.jpg'), { type });
  }

  $('#imagesSearch').addEventListener('input', (e) => { filter = e.target.value; render(); });
  $('#imagesList').addEventListener('change', async (e) => {
    const inp = e.target;
    const row = inp.closest('.img-row');
    if (!row) return;
    const key = row.dataset.key;
    if (inp.classList.contains('img-url')) {
      const v = inp.value.trim();
      if (v && !/^https?:\/\//i.test(v) && !v.startsWith('assets/')) { toast('Use a full https:// link (or upload a file).', 'bad'); return; }
      setSlot(key, v);
      return;
    }
    if (inp.type !== 'file' || !inp.files[0]) return;
    const file = inp.files[0];
    inp.value = '';
    const slot = SLOTS.find((s) => s.key === key);
    try {
      if (slot.kind === 'video') {
        if (file.size > 50 * 1024 * 1024) { toast('Video is larger than 50 MB.', 'bad'); return; }
        toast('Uploading video…');
        setSlot(key, await BE.upload(file, 'video'));
      } else {
        toast('Uploading…');
        setSlot(key, await BE.upload(await shrink(file), 'images'));
      }
      toast('Image ready – press Save to publish it.', 'ok');
    } catch (err) {
      console.error(err);
      toast(`Upload failed: ${err.message}`, 'bad');
    }
  });
  $('#imagesList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-reset]');
    if (!b) return;
    const row = b.closest('.img-row');
    row.querySelector('.img-url').value = '';
    setSlot(row.dataset.key, '');
  });
  async function save() {
    await saveConfig({ IMAGE_OVERRIDES: clone(draft) });
    return clone(draft);
  }
  $('#imagesSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('images'); toast('Images saved.', 'ok'); render(); } catch (err) { toast(err.message, 'bad'); } });
  return { read: () => clone(draft), baseline: () => clone(CONFIG.IMAGE_OVERRIDES || {}), save, render };
}

/* ======================================================================= */
/* Social links – list with + / − / Save                                    */
/* ======================================================================= */
export const SOCIAL_PLATFORMS = [
  ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X (Twitter)'],
  ['threads', 'Threads'], ['linkedin', 'LinkedIn'], ['pinterest', 'Pinterest'], ['wechat', 'WeChat'], ['whatsapp', 'WhatsApp'],
  ['kakao', 'KakaoTalk'], ['line', 'LINE'], ['zalo', 'Zalo'], ['other', 'Other (link icon)'],
];
export function createSocialTab(ctx) {
  const { $, $$, esc, CONFIG, saveConfig, toast, SITE_DATA, onDirty } = ctx;
  const shipped = () => {
    const merged = { ...(SITE_DATA.social || {}), ...((CONFIG.SETTINGS_OVERRIDES && CONFIG.SETTINGS_OVERRIDES.social) || {}) };
    return Object.entries(merged).filter(([, url]) => url).map(([platform, url]) => ({ platform, url }));
  };
  const stored = () => (Array.isArray(CONFIG.SOCIAL_LINKS) ? CONFIG.SOCIAL_LINKS : shipped());
  let list = clone(stored());

  function render() {
    $('#socialList').innerHTML = list.map((s, i) => `<div class="soc-row" data-i="${i}">
      <select data-f="platform" aria-label="Platform">${SOCIAL_PLATFORMS.map(([v, n]) => `<option value="${v}"${v === s.platform ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <input data-f="url" type="url" value="${esc(s.url)}" placeholder="https://…" aria-label="URL">
      <input data-f="label" value="${esc(s.label || '')}" placeholder="Label (optional)" aria-label="Label">
      <button class="btn" data-move="-1" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="btn danger" data-del title="Remove">−</button>
    </div>`).join('') || '<p class="muted">No social links – the footer icons are hidden.</p>';
  }
  $('#socialList').addEventListener('input', (e) => {
    const row = e.target.closest('.soc-row');
    if (!row) return;
    list[+row.dataset.i][e.target.dataset.f] = e.target.value;
    onDirty();
  });
  $('#socialList').addEventListener('click', (e) => {
    const row = e.target.closest('.soc-row');
    if (!row) return;
    const i = +row.dataset.i;
    if (e.target.closest('[data-del]')) list.splice(i, 1);
    else if (e.target.closest('[data-move]') && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    else return;
    render(); onDirty();
  });
  $('#socialAdd').addEventListener('click', () => { list.push({ platform: 'instagram', url: '' }); render(); onDirty(); $$('#socialList [data-f=url]').pop().focus(); });
  const clean = () => list.map((s) => ({ platform: s.platform, url: String(s.url || '').trim(), ...(s.label && s.label.trim() ? { label: s.label.trim() } : {}) }));
  async function save() {
    const out = clean();
    const bad = out.find((s) => !/^https?:\/\/\S+$/i.test(s.url));
    if (bad) throw new Error(`Social link needs a full https:// URL (${bad.platform}).`);
    await saveConfig({ SOCIAL_LINKS: out });
    list = clone(out);
    return clone(out);
  }
  $('#socialSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('social'); render(); toast('Social links saved.', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: () => clean(), baseline: () => clone(stored()), save, render };
}

/* ======================================================================= */
/* Booking options – Private Driver Tour hours (4–14h)                      */
/* ======================================================================= */
export function createBookingTab(ctx) {
  const { $, $$, CONFIG, saveConfig, toast, SITE_DATA, onDirty } = ctx;
  const stored = () => (Array.isArray(CONFIG.TOUR_HOURS) && CONFIG.TOUR_HOURS.length ? CONFIG.TOUR_HOURS : SITE_DATA.tourHours).map(Number);
  let hours = stored();
  const ALL = Array.from({ length: 11 }, (_, i) => i + 4);
  function render() {
    $('#hoursChoices').innerHTML = ALL.map((h) => `<label class="hour-chip${hours.includes(h) ? ' on' : ''}"><input type="checkbox" value="${h}"${hours.includes(h) ? ' checked' : ''}>${h}h</label>`).join('');
    const min = Math.min(...SITE_DATA.vehicles.map((v) => v.price));
    $('#hoursPreview').textContent = hours.length
      ? `Homepage shows: ${hours.map((h) => h + 'h').join(' · ')}. Price = vehicle price × hours ÷ 4 (e.g. ${hours[0]}h from AUD ${Math.round(min * hours[0] / 4)}).`
      : 'Select at least one option.';
  }
  $('#hoursChoices').addEventListener('change', () => {
    hours = $$('#hoursChoices input:checked').map((i) => +i.value).sort((a, b) => a - b);
    render(); onDirty();
  });
  async function save() {
    if (!hours.length) throw new Error('Choose at least one tour length.');
    await saveConfig({ TOUR_HOURS: hours.slice() });
    return hours.slice();
  }
  $('#hoursSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('booking'); toast('Tour hours saved.', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: () => hours.slice(), baseline: () => stored(), save, render };
}

/* ======================================================================= */
/* Payments – which methods customers can pick                              */
/* ======================================================================= */
export function createPaymentsTab(ctx) {
  const { $, $$, esc, CONFIG, saveConfig, toast, SITE_DATA, BE, onDirty } = ctx;
  const stored = () => ((CONFIG.PAYMENTS && Array.isArray(CONFIG.PAYMENTS.methods)) ? CONFIG.PAYMENTS.methods : SITE_DATA.paymentMethodsEnabled).slice();
  let methods = stored();
  const NOTE = {
    'Credit Card': 'Stripe Checkout – Visa, Mastercard, Amex.',
    'Apple Pay': 'Stripe Checkout – shown on Apple devices (enable in Stripe → Payment methods).',
    'Google Pay': 'Stripe Checkout – shown in Chrome/Android (enable in Stripe → Payment methods).',
    Alipay: 'Stripe Checkout – enable Alipay in Stripe → Payment methods.',
    'WeChat Pay': 'Stripe Checkout – enable WeChat Pay in Stripe → Payment methods.',
    PayPal: 'Provider not connected yet – see supabase/functions/_shared/payments/paypal.ts. Customers get "not available" until it is.',
  };
  function render() {
    $('#payMode').innerHTML = '<b>LIVE</b> – checkout opens the real Stripe payment page. Stripe keys are server secrets (see README), never entered here.';
    $('#payMethods').innerHTML = SITE_DATA.payments.map((m) => `<label class="pay-row"><input type="checkbox" value="${esc(m)}"${methods.includes(m) ? ' checked' : ''}>
      <span><b>${esc(m)}</b><small>${esc(NOTE[m] || '')}</small></span></label>`).join('');
  }
  $('#payMethods').addEventListener('change', () => { methods = $$('#payMethods input:checked').map((i) => i.value); onDirty(); });
  async function save() {
    if (!methods.length) throw new Error('Enable at least one payment method.');
    await saveConfig({ PAYMENTS: { ...(CONFIG.PAYMENTS || {}), methods: methods.slice() } });
    return methods.slice();
  }
  $('#paySave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('payments'); toast('Payment methods saved.', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: () => methods.slice(), baseline: () => stored(), save, render };
}

/* ======================================================================= */
/* Emails – templates sent automatically after payment                      */
/* ======================================================================= */
export const EMAIL_PLACEHOLDERS = ['name', 'booking_no', 'service', 'date', 'time', 'from', 'to', 'vehicle', 'pax', 'bags', 'extras', 'amount', 'onsite', 'points', 'company_email', 'chat_url', 'site_url'];
export const DEFAULT_EMAILS = window.EMAIL_DEFAULTS;
export function createEmailsTab(ctx) {
  const { $, esc, CONFIG, saveConfig, toast, BE, LANGS, onDirty, autoTranslate } = ctx;
  const stored = () => {
    const s = clone(CONFIG.EMAIL_TEMPLATES || {});
    return { auto: s.auto || 'pending', pending: s.pending || {}, confirmation: s.confirmation || {} };
  };
  let draft = stored();
  let lang = 'en';
  const edited = new Set(); // "type|lang" edited since last save → source for auto-translate
  const get = (type, l) => draft[type][l] || DEFAULT_EMAILS[type][l] || DEFAULT_EMAILS[type].en;

  function render() {
    $('#emailAuto').innerHTML = ['pending', 'confirmation'].map((v) => `<label class="pay-row"><input type="radio" name="emailAuto" value="${v}"${draft.auto === v ? ' checked' : ''}>
      <span><b>${v === 'pending' ? '“Confirmation pending” email' : '“Booking confirmed” email'}</b><small>${v === 'pending' ? 'Booking stays “Confirmation Pending” until you press Confirm in the Bookings tab (which sends the confirmed email).' : 'Booking is marked “Confirmed” immediately after payment.'}</small></span></label>`).join('');
    const sel = $('#emailLang');
    if (!sel.options.length) sel.innerHTML = LANGS.map(([c, n]) => `<option value="${c}">${esc(n)} (${c})</option>`).join('');
    sel.value = lang;
    $('#emailEditors').innerHTML = ['pending', 'confirmation'].map((type) => {
      const tplv = get(type, lang);
      const custom = !!draft[type][lang];
      return `<fieldset class="settings-group"><legend>${type === 'pending' ? 'Confirmation pending' : 'Booking confirmed'} – ${esc(lang)}</legend>
        <p class="muted" style="font-size:12px;margin:0 0 8px">${custom ? 'Your edited text – customers who booked in this language receive it.' : 'Built-in text for this language (not edited). Customers who booked in this language receive it.'}</p>
        <input class="em-subject" data-type="${type}" value="${esc(tplv.subject)}" aria-label="Subject" style="width:100%;margin-bottom:8px">
        <textarea class="em-body" data-type="${type}" rows="14" aria-label="Body" style="width:100%">${esc(tplv.body)}</textarea>
        <p><button class="btn" data-preview="${type}" type="button">Preview</button></p></fieldset>`;
    }).join('');
    $('#emailVars').innerHTML = EMAIL_PLACEHOLDERS.map((p) => `<code>{{${p}}}</code>`).join(' ');
  }
  $('#emailAuto').addEventListener('change', (e) => { draft.auto = e.target.value; onDirty(); });
  $('#emailLang').addEventListener('change', (e) => { lang = e.target.value; render(); });
  $('#emailEditors').addEventListener('input', (e) => {
    const type = e.target.dataset.type;
    if (!type) return;
    const cur = { ...get(type, lang) };
    if (e.target.classList.contains('em-subject')) cur.subject = e.target.value; else cur.body = e.target.value;
    draft[type][lang] = cur;
    edited.add(`${type}|${lang}`);
    onDirty();
  });
  $('#emailEditors').addEventListener('click', (e) => {
    const type = e.target.dataset.preview;
    if (!type) return;
    const v = get(type, lang);
    const sample = { name: 'Minh Tran', booking_no: '#10280001A', service: 'Airport Transfer', date: '31 Oct 2026', time: '10:00', from: 'Haneda (HND)', to: 'Tokyo', vehicle: 'Minibus – 10', pax: '3', bags: '3', amount: 'AUD 95.00', onsite: 'JPY 3,000', points: '1,900 P', extras: 'Child car seat × 1: AUD 15', company_email: 'admin@example.com', chat_url: '#', site_url: '#' };
    const fill = (s) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => sample[k] ?? m);
    const w = window.open('', '_blank', 'width=640,height=760');
    if (!w) return;
    w.document.write(`<title>${esc(fill(v.subject))}</title><div style="font-family:system-ui;max-width:560px;margin:24px auto"><p style="color:#666;font-size:13px">Subject: <b>${esc(fill(v.subject))}</b></p><div style="white-space:pre-wrap;line-height:1.6;border:1px solid #ddd;border-radius:12px;padding:20px">${esc(fill(v.body))}</div></div>`);
  });
  async function save() {
    const out = clone(draft);
    if (edited.size && $('#emailAutoTr').checked) {
      for (const k of edited) {
        const [type, src] = k.split('|');
        const v = out[type][src];
        const targets = LANGS.map(([c]) => c).filter((c) => c !== src && !edited.has(`${type}|${c}`));
        const tr = await autoTranslate(src, targets, [{ key: 'subject', text: v.subject }, { key: 'body', text: v.body }]);
        targets.forEach((c) => { if (tr[c] && tr[c].subject && tr[c].body) out[type][c] = { subject: tr[c].subject, body: tr[c].body }; });
      }
    }
    await saveConfig({ EMAIL_TEMPLATES: out });
    draft = out;
    edited.clear();
    return clone(out);
  }
  $('#emailTranslateAll').addEventListener('click', async () => {
    if (!confirm('Translate both English templates into all other languages? Existing translations will be replaced.')) return;
    ['pending', 'confirmation'].forEach((type) => { draft[type].en = { ...(get(type, 'en')) }; edited.add(`${type}|en`); });
    $('#emailAutoTr').checked = true;
    $('#emailSave').click();
  });
  $('#emailSave').addEventListener('click', async () => {
    const btn = $('#emailSave'); btn.disabled = true; btn.textContent = 'Saving…';
    try { await ctx.dirty.saveOne('emails'); render(); toast('Email templates saved.', 'ok'); } catch (err) { toast(err.message, 'bad'); }
    btn.disabled = false; btn.textContent = 'Save emails';
  });
  return { read: () => clone(draft), baseline: () => stored(), save, render };
}

/* ======================================================================= */
/* Bookings – list, confirm (sends the confirmed email), resend, cancel     */
/* ======================================================================= */
export function createBookingsTab(ctx) {
  const { $, esc, toast, BE } = ctx;
  const SVC = { airport: 'Airport Transfer', tour: 'Private Driver Tour', cab: 'Book My Cab' };
  let rows = [];
  async function load() {
    $('#bkList').innerHTML = '<p class="muted">Loading…</p>';
    try { rows = await BE.adminListBookings({ status: $('#bkStatus').value || undefined }); }
    catch (err) { $('#bkList').innerHTML = `<p class="muted">Could not load bookings: ${esc(err.message)}</p>`; return; }
    render();
  }
  function render() {
    $('#bkList').innerHTML = rows.length ? `<div class="bk-table"><table><thead><tr><th>No.</th><th>Service</th><th>Date</th><th>Customer</th><th>Paid</th><th>Status</th><th></th></tr></thead><tbody>
      ${rows.map((b) => `<tr>
        <td><b>${esc(b.no || '—')}</b><br><small class="muted">${esc((b.created || '').slice(0, 16).replace('T', ' '))}</small></td>
        <td>${esc(SVC[b.svc] || b.svc)}<br><small class="muted">${esc(b.from || b.city || '')}${b.to ? ' → ' + esc(b.to) : ''}${b.hours ? ` · ${esc(b.hours)}h` : ''}</small></td>
        <td>${esc(b.date)} ${esc(b.time)}<br><small class="muted">${esc(b.vehicle)} · ${esc(b.pax)} pax</small></td>
        <td>${esc(b.contact ? b.contact.name : '')}<br><small class="muted">${esc(b.contact ? b.contact.email : b.email || '')}${b.contact && b.contact.phone ? ' · ' + esc(b.contact.phone) : ''}</small></td>
        <td>AUD ${esc(Number(b.aud || 0).toFixed(2))}<br><small class="muted">+ ${esc(b.onsite || '')}</small></td>
        <td><span class="st st-${esc(b.rawStatus)}">${esc(b.status)}</span>${b.emailSentAt ? '<br><small class="muted">email sent</small>' : ''}</td>
        <td class="bk-act">${b.rawStatus === 'pending' ? `<button class="btn primary" data-act="confirm" data-id="${esc(b.id)}">Confirm + email</button>` : ''}
          ${['pending', 'confirmed'].includes(b.rawStatus) ? `<button class="btn" data-act="resend" data-id="${esc(b.id)}">Resend email</button><button class="btn danger" data-act="cancel" data-id="${esc(b.id)}">Cancel</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>` : '<p class="muted">No bookings.</p>';
  }
  $('#bkStatus').addEventListener('change', load);
  $('#bkReload').addEventListener('click', load);
  $('#bkList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'cancel' && !confirm('Mark this booking as cancelled? (Refunds are made in the Stripe dashboard.)')) return;
    b.disabled = true;
    try {
      const r = await BE.adminBookingAction(b.dataset.id, act);
      toast(act === 'cancel' ? 'Booking cancelled.' : 'Done – email sent.', 'ok');
      load();
    } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
  });
  return { load };
}

/* ======================================================================= */
/* Currencies – live daily rate (default) or manual rates                    */
/* ======================================================================= */
export function createFxPanel(ctx) {
  const { $, esc, CONFIG, saveConfig, toast, SITE_DATA, onDirty } = ctx;
  const stored = () => (CONFIG.FX_MODE === 'manual' ? 'manual' : 'live');
  let mode = stored();
  let live = null;
  async function fetchLive() {
    try {
      const j = await (await fetch('https://open.er-api.com/v6/latest/AUD')).json();
      if (j.result === 'success') live = { rates: j.rates, at: j.time_last_update_utc };
    } catch { live = null; }
    render();
  }
  function render() {
    $('#fxPanel').innerHTML = `<label class="pay-row"><input type="radio" name="fxMode" value="live"${mode === 'live' ? ' checked' : ''}>
        <span><b>Live – today's exchange rate (automatic)</b><small>Updated daily from ExchangeRate-API. The fields below are only used if the live rate can't be loaded.</small></span></label>
      <label class="pay-row"><input type="radio" name="fxMode" value="manual"${mode === 'manual' ? ' checked' : ''}>
        <span><b>Manual</b><small>Always use the rates typed below.</small></span></label>
      <p class="muted" style="font-size:12px;margin:8px 0 0">${live ? `Today's rates (${esc(live.at)}): ${Object.keys(SITE_DATA.currencies).filter((c) => c !== 'AUD').map((c) => `${c} ${live.rates[c] ? (+live.rates[c]).toFixed(c === 'IDR' || c === 'VND' || c === 'KRW' ? 0 : 3) : '–'}`).join(' · ')}` : 'Loading today\'s rates…'}</p>`;
  }
  $('#fxPanel').addEventListener('change', (e) => { if (e.target.name === 'fxMode') { mode = e.target.value; onDirty(); } });
  async function save() { await saveConfig({ FX_MODE: mode }); return mode; }
  $('#fxSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('fx'); toast('Exchange-rate mode saved.', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  fetchLive();
  return { read: () => mode, baseline: () => stored(), save, render };
}

/* ======================================================================= */
/* Prices – per service · place · destination/hours · vehicle               */
/* ======================================================================= */
export function createPricesTab(ctx) {
  const { $, $$, esc, CONFIG, saveConfig, toast, SITE_DATA, onDirty } = ctx;
  const PR = window.PriceRules;
  const L = SITE_DATA;
  const airportsOf = (c) => c.airports.map((a) => (Array.isArray(a) ? { code: a[0], name: a[1], city: a[2] } : a));
  const citiesOf = (c) => [...new Set([...airportsOf(c).map((a) => a.city), ...(c.extraCities || [])])];
  const countryById = (id) => L.countries.find((c) => c.id === id);
  const airportByCode = (code) => L.countries.flatMap(airportsOf).find((a) => a.code === code);
  const hoursList = () => (Array.isArray(CONFIG.TOUR_HOURS) && CONFIG.TOUR_HOURS.length ? CONFIG.TOUR_HOURS : L.tourHours).map(Number);
  const destList = (code) => {
    const a = airportByCode(code);
    if (!a) return [];
    return L.airportDestinations[code] || [`${a.city} City Centre`, `${a.city} Hotels (city area)`];
  };

  const stored = () => ((CONFIG.PRICES && Array.isArray(CONFIG.PRICES.rules)) ? CONFIG.PRICES.rules : []);
  const storedList = (k) => ((CONFIG.PRICES && Array.isArray(CONFIG.PRICES[k])) ? CONFIG.PRICES[k] : []);
  let rules = JSON.parse(JSON.stringify(stored()));
  let extras = JSON.parse(JSON.stringify(storedList('extras')));
  let surcharges = JSON.parse(JSON.stringify(storedList('surcharges')));
  const newId = (p) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
  // "From" can't be a moment that has already passed everywhere on Earth (UTC−12); "To" can't be before "From"
  const earthNow = () => new Date(Date.now() - 12 * 3600e3).toISOString();
  const earliestDay = () => earthNow().slice(0, 10);
  function applyLimits(card, x) {
    const q = (k) => card.querySelector(`[data-k=${k}]`);
    q('dateFrom').min = earliestDay();
    q('dateTo').min = x.dateFrom || earliestDay();
    q('timeFrom').min = x.dateFrom && x.dateFrom === earliestDay() ? earthNow().slice(11, 16) : '';
    q('timeTo').min = x.dateFrom && x.dateTo && x.dateFrom === x.dateTo && x.timeFrom ? x.timeFrom : '';
  }
  function rangeError(x) {
    const label = (x.name && x.name.en) || 'surcharge';
    if (x.dateFrom && x.dateTo && x.dateTo < x.dateFrom) return `“${label}”: the end date is before the start date.`;
    if (x.dateFrom && x.dateTo && x.dateFrom === x.dateTo && x.timeFrom && x.timeTo && x.timeTo < x.timeFrom) return `“${label}”: on a single day the end time must be after the start time.`;
    if ((x.dateFrom || x.dateTo) && (!!x.timeFrom !== !!x.timeTo)) return `“${label}”: set both pick-up times or neither.`;
    if (x._touched && x.dateFrom && x.dateFrom < earliestDay()) return `“${label}”: the start date has already passed everywhere on Earth.`;
    return null;
  }
  const SVCS = [['airport', 'Airport'], ['tour', 'Tour'], ['cab', 'Cab']];
  const sel = { svc: 'airport', dir: 'pickup', country: '', airport: '', city: '', dest: '', hours: '', showAll: false };

  const scopeCtx = (vehicle) => ({
    svc: sel.svc,
    dir: sel.svc === 'airport' ? sel.dir : null,
    country: sel.country || null,
    airport: sel.svc === 'airport' ? (sel.airport || null) : null,
    city: sel.svc === 'airport' ? null : (sel.city || null),
    dest: sel.svc === 'airport' ? (sel.dest || null) : null,
    hours: sel.svc === 'tour' ? (sel.hours ? Number(sel.hours) : null) : null,
    vehicle: vehicle || null,
  });
  const currency = () => (sel.country && countryById(sel.country) ? countryById(sel.country).cur : 'local');
  const baseOnsite = () => (sel.country && countryById(sel.country) ? countryById(sel.country).onsite : 0);

  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(label)}</option>`;

  function renderScope() {
    const c = sel.country ? countryById(sel.country) : null;
    const svcBtns = [['airport|pickup', 'Airport pickup'], ['airport|dropoff', 'Airport drop-off'], ['tour|', 'Private Driver Tour'], ['cab|', 'Book My Cab']]
      .map(([v, n]) => { const [svc, dir] = v.split('|'); const on = sel.svc === svc && (svc !== 'airport' || sel.dir === dir); return `<button type="button" class="hour-chip${on ? ' on' : ''}" data-svc="${svc}" data-dir="${dir}">${esc(n)}</button>`; }).join('');
    const placeRow = sel.svc === 'airport'
      ? `<label for="pAirport">Pick-up airport</label><select id="pAirport" data-sel="airport"${sel.country ? '' : ' disabled'}>
           ${opt('', 'All airports in this country', sel.airport)}
           ${c ? airportsOf(c).map((a) => opt(a.code, `${a.name} (${a.code}) – ${a.city}`, sel.airport)).join('') : ''}</select>`
      : `<label for="pCity">City</label><select id="pCity" data-sel="city"${sel.country ? '' : ' disabled'}>
           ${opt('', 'All cities in this country', sel.city)}
           ${c ? citiesOf(c).map((x) => opt(x, x, sel.city)).join('') : ''}</select>`;
    const detailRow = sel.svc === 'airport'
      ? `<label for="pDest">Destination area</label><select id="pDest" data-sel="dest"${sel.airport ? '' : ' disabled'}>
           ${opt('', 'All destinations', sel.dest)}
           ${sel.airport ? destList(sel.airport).map((d) => opt(d, d, sel.dest)).join('') : ''}</select>`
      : sel.svc === 'tour'
        ? `<label for="pHours">Hours</label><select id="pHours" data-sel="hours">${opt('', 'All durations (price × hours ÷ 4)', sel.hours)}${hoursList().map((h) => opt(h, `${h} hours`, sel.hours)).join('')}</select>`
        : '<label></label><span class="muted">Taxi prices are set per city.</span>';
    $('#priceScope').innerHTML = `<div class="hour-chips">${svcBtns}</div>
      <div class="settings-grid" style="margin-top:12px">
        <label for="pCountry">Country</label>
        <select id="pCountry" data-sel="country">${opt('', 'All countries (default price)', sel.country)}${L.countries.map((x) => opt(x.id, `${x.flag} ${x.name}`, sel.country)).join('')}</select>
        ${placeRow}
        ${detailRow}
      </div>`;
  }

  function renderTable() {
    const cur = currency();
    const rows = L.vehicles.map((v) => {
      const c = scopeCtx(v.id);
      const exact = PR.exactRule(rules, c) || {};
      // what a customer would pay here today, if this row is left empty
      const inherited = PR.priceFor({ ...c, hours: c.hours || (sel.svc === 'tour' ? hoursList()[0] : null) },
        { rules: rules.filter((r) => r !== PR.exactRule(rules, c)), baseAud: v.price, baseOnsite: baseOnsite(), baseHours: 4 });
      return `<tr>
        <td><b>${esc(v.name)}</b><br><small class="muted">${v.pax} pax · ${v.bags} bags</small></td>
        <td><div class="price-cell"><span>AUD</span><input type="number" min="0" step="1" data-price="aud" data-veh="${esc(v.id)}" value="${exact.aud ?? ''}" placeholder="${inherited.aud}"></div></td>
        <td><div class="price-cell"><span>${esc(cur)}</span><input type="number" min="0" step="1" data-price="onsite" data-veh="${esc(v.id)}" value="${exact.onsite ?? ''}" placeholder="${inherited.onsite}"></div></td>
        <td>${exact.aud !== undefined || exact.onsite !== undefined ? '<button class="btn" data-clear-veh="' + esc(v.id) + '" type="button">Clear</button>' : '<span class="muted" style="font-size:12px">inherited</span>'}</td>
      </tr>`;
    }).join('');
    $('#priceTable').innerHTML = `<table class="price-table"><thead><tr>
        <th>Vehicle</th><th>(a) Pay now — card</th><th>(b) Pay driver on the day</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="muted" style="font-size:12px;margin-top:8px">Grey numbers are what applies now (inherited from a wider rule or the shipped default). Type a number to set this exact combination.${sel.svc === 'tour' && !sel.hours ? ' With “All durations”, the number you enter is the 4-hour rate and longer tours scale from it.' : ''}</p>`;
  }

  function renderList() {
    const label = (r) => [
      r.svc === 'airport' ? (r.dir === 'dropoff' ? 'Airport drop-off' : r.dir === 'pickup' ? 'Airport pickup' : 'Airport transfer') : r.svc === 'tour' ? 'Private Driver Tour' : r.svc === 'cab' ? 'Book My Cab' : 'Any service',
      r.country ? (countryById(r.country) || {}).name : null, r.airport, r.city, r.dest, r.hours ? `${r.hours}h` : null,
      r.vehicle ? (L.vehicles.find((v) => v.id === r.vehicle) || {}).name : null,
    ].filter(Boolean).join(' · ');
    $('#priceList').innerHTML = rules.length
      ? `<table class="price-table"><thead><tr><th>Applies to</th><th>Pay now</th><th>Pay driver</th><th></th></tr></thead><tbody>
          ${rules.map((r, i) => `<tr><td>${esc(label(r))}</td><td>${r.aud !== undefined ? 'AUD ' + r.aud : '–'}</td>
            <td>${r.onsite !== undefined ? esc((countryById(r.country) || {}).cur || '') + ' ' + r.onsite : '–'}</td>
            <td><button class="btn danger" data-del-rule="${i}" type="button">−</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">No price rules yet — the shipped prices apply everywhere.</p>';
  }

  /* ---------- extras (customer adds, e.g. child car seat) & surcharges (automatic, e.g. peak season) ---------- */
  const svcChecks = (item, list, i) => SVCS.map(([v, n]) => `<label class="chk"><input type="checkbox" data-list="${list}" data-i="${i}" data-svc="${v}"${!item.svcs || !item.svcs.length || item.svcs.includes(v) ? ' checked' : ''}>${n}</label>`).join('');
  const field = (list, i, k, val, type = 'text', attrs = '') => `<input type="${type}" data-list="${list}" data-i="${i}" data-k="${k}" value="${esc(val ?? '')}" ${attrs}>`;
  function renderExtras() {
    $('#extrasList').innerHTML = extras.length ? `<table class="price-table xs-table"><thead><tr><th>Name (English)</th><th>Pay now per item</th><th>Max qty</th><th>Services</th><th>On</th><th></th></tr></thead><tbody>
      ${extras.map((x, i) => `<tr>
        <td>${field('extras', i, 'name', x.name && x.name.en, 'text', 'placeholder="e.g. Child car seat"')}</td>
        <td><div class="price-cell"><span>AUD</span>${field('extras', i, 'aud', x.aud, 'number', 'min="0" step="1"')}</div></td>
        <td>${field('extras', i, 'max', x.max ?? 4, 'number', 'min="1" max="20" style="width:64px"')}</td>
        <td>${svcChecks(x, 'extras', i)}</td>
        <td><input type="checkbox" data-list="extras" data-i="${i}" data-k="active"${x.active === false ? '' : ' checked'}></td>
        <td><button class="btn danger" data-del="extras" data-i="${i}" type="button">−</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">No extras yet.</p>';
  }
  function renderSurcharges() {
    const countries = (cur) => `<option value="">All countries</option>${L.countries.map((c) => `<option value="${c.id}"${c.id === cur ? ' selected' : ''}>${esc(c.flag + ' ' + c.name)}</option>`).join('')}`;
    $('#surchargeList').innerHTML = surcharges.length ? surcharges.map((x, i) => `<div class="sc-card">
        <div class="sc-row"><label>Name (English)</label>${field('surcharges', i, 'name', x.name && x.name.en, 'text', 'placeholder="e.g. Peak season"')}
          <label class="chk"><input type="checkbox" data-list="surcharges" data-i="${i}" data-k="active"${x.active === false ? '' : ' checked'}> On</label>
          <button class="btn danger" data-del="surcharges" data-i="${i}" type="button">−</button></div>
        <div class="sc-row"><label>Adds</label><div class="price-cell"><span>+%</span>${field('surcharges', i, 'percent', x.percent, 'number', 'min="0" step="1" placeholder="e.g. 20"')}</div>
          <div class="price-cell"><span>+AUD</span>${field('surcharges', i, 'aud', x.aud, 'number', 'min="0" step="1" placeholder="fixed"')}</div></div>
        <div class="sc-row"><label>From → To</label>${field('surcharges', i, 'dateFrom', x.dateFrom, 'date')} – ${field('surcharges', i, 'dateTo', x.dateTo, 'date')}
          <label style="margin-left:12px">Pick-up time</label>${field('surcharges', i, 'timeFrom', x.timeFrom, 'time')} – ${field('surcharges', i, 'timeTo', x.timeTo, 'time')}
          <small class="muted" style="flex-basis:100%">Leave the dates empty for a daily window (e.g. every night 22:00–06:00, which may cross midnight).</small></div>
        <div class="sc-row"><label>Applies to</label>${svcChecks(x, 'surcharges', i)}
          <select data-list="surcharges" data-i="${i}" data-k="country">${countries(x.country)}</select></div>
      </div>`).join('') : '<p class="muted">No surcharges yet.</p>';
    [...document.querySelectorAll('#surchargeList .sc-card')].forEach((card, i) => applyLimits(card, surcharges[i]));
  }
  const listOf = (k) => (k === 'extras' ? extras : surcharges);
  ['extrasList', 'surchargeList'].forEach((id) => {
    $('#' + id).addEventListener('input', (e) => {
      const el = e.target; const list = el.dataset.list; if (!list) return;
      const item = listOf(list)[+el.dataset.i];
      if (el.dataset.svc) {
        const on = [...el.closest(list === 'extras' ? 'tr' : '.sc-card').querySelectorAll('[data-svc]')].filter((c) => c.checked).map((c) => c.dataset.svc);
        item.svcs = on.length === SVCS.length ? [] : on;
      } else if (el.dataset.k === 'active') item.active = el.checked;
      else if (el.dataset.k === 'name') item.name = { en: el.value };          // other languages are re-translated on save
      else if (['aud', 'percent', 'max'].includes(el.dataset.k)) item[el.dataset.k] = el.value === '' ? null : Number(el.value);
      else item[el.dataset.k] = el.value;
      if (list === 'surcharges' && /^(date|time)/.test(el.dataset.k || '')) {
        item._touched = true;
        // keep To ≥ From: moving From past To pulls To along
        if (item.dateFrom && item.dateTo && item.dateTo < item.dateFrom) { item.dateTo = item.dateFrom; el.closest('.sc-card').querySelector('[data-k=dateTo]').value = item.dateTo; }
        applyLimits(el.closest('.sc-card'), item);
      }
      onDirty();
    });
    $('#' + id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      listOf(b.dataset.del).splice(+b.dataset.i, 1);
      b.dataset.del === 'extras' ? renderExtras() : renderSurcharges(); onDirty();
    });
  });
  $('#extraAdd').addEventListener('click', () => { extras.push({ id: newId('x'), name: { en: '' }, aud: 10, max: 4, svcs: [], active: true }); renderExtras(); onDirty(); });
  $('#surchargeAdd').addEventListener('click', () => { surcharges.push({ id: newId('s'), name: { en: '' }, percent: 20, svcs: [], active: true }); renderSurcharges(); onDirty(); });

  function render() { renderScope(); renderTable(); renderList(); renderExtras(); renderSurcharges(); }

  $('#priceScope').addEventListener('click', (e) => {
    const b = e.target.closest('[data-svc]');
    if (!b) return;
    sel.svc = b.dataset.svc; sel.dir = b.dataset.dir || 'pickup';
    sel.dest = ''; sel.hours = '';
    render();
  });
  $('#priceScope').addEventListener('change', (e) => {
    const s = e.target.dataset.sel;
    if (!s) return;
    sel[s] = e.target.value;
    if (s === 'country') { sel.airport = ''; sel.city = ''; sel.dest = ''; }
    if (s === 'airport') sel.dest = '';
    render();
  });
  $('#priceTable').addEventListener('input', (e) => {
    const inp = e.target.closest('[data-price]');
    if (!inp) return;
    const c = scopeCtx(inp.dataset.veh);
    const row = inp.closest('tr');
    const vals = {
      aud: row.querySelector('[data-price=aud]').value,
      onsite: row.querySelector('[data-price=onsite]').value,
    };
    rules = PR.setRule(rules, c, vals);
    renderList();
    onDirty();
  });
  $('#priceTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-clear-veh]');
    if (!b) return;
    rules = PR.setRule(rules, scopeCtx(b.dataset.clearVeh), { aud: '', onsite: '' });
    render(); onDirty();
  });
  $('#priceList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del-rule]');
    if (!b) return;
    rules.splice(+b.dataset.delRule, 1);
    render(); onDirty();
  });
  const snapshot = () => JSON.parse(JSON.stringify({ rules, extras, surcharges }));
  async function save() {
    const bad = [...extras, ...surcharges].find((x) => !x.name || !String(x.name.en || '').trim());
    if (bad) throw new Error('Every extra and surcharge needs a name.');
    const rangeBad = surcharges.map(rangeError).find(Boolean);
    if (rangeBad) throw new Error(rangeBad);
    surcharges.forEach((x) => { delete x._touched; });
    // names shown to customers in their language: translate new / changed English names
    await ctx.translateNames([...extras, ...surcharges], 'name');
    await saveConfig({ PRICES: snapshot() });
    return snapshot();
  }
  $('#priceSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('prices'); render(); toast('✓ Prices saved', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: snapshot, baseline: () => JSON.parse(JSON.stringify({ rules: stored(), extras: storedList('extras'), surcharges: storedList('surcharges') })), save, render };
}

/* ======================================================================= */
/* Payment keys – connect the company Stripe account from the admin page    */
/* ======================================================================= */
export function createStripePanel(ctx) {
  const { $, esc, toast, BE } = ctx;
  const FIELDS = [
    ['stripe_secret_key', 'Stripe secret key', 'sk_live_… (Stripe → Developers → API keys)'],
    ['stripe_webhook_secret', 'Stripe webhook signing secret', 'whsec_… (Stripe → Developers → Webhooks → your endpoint)'],
    ['resend_api_key', 'Resend API key (customer emails)', 're_…'],
    ['email_from', 'Emails are sent from', 'Sample Tours <booking@example.com>'],
    ['anthropic_api_key', 'Anthropic API key (auto-translate)', 'sk-ant-…'],
  ];
  const webhookUrl = () => `${(window.SITE_BACKEND || {}).supabaseUrl || ''}/functions/v1/stripe-webhook`;

  async function statuses() {
    const { data, error } = await BE.client.rpc('tour_secret_status');
    if (error) return {};
    const out = {};
    (data || []).forEach((r) => { out[r.name] = r; });
    return out;
  }
  async function render() {
    const st = await statuses();
    $('#stripeFields').innerHTML = FIELDS.map(([name, label, ph]) => `
      <label for="sec_${name}">${esc(label)}</label>
      <div class="secret-row">
        <input type="${name === 'email_from' ? 'text' : 'password'}" id="sec_${name}" data-secret="${name}" placeholder="${esc(st[name] ? st[name].hint + ' (saved — type to replace)' : ph)}" autocomplete="off">
        <button class="btn" data-save-secret="${name}" type="button">Save</button>
        <button class="btn danger" data-clear-secret="${name}" type="button"${st[name] ? '' : ' disabled'}>Clear</button>
      </div>`).join('');
    $('#stripeHook').innerHTML = `Stripe webhook URL (paste into Stripe → Developers → Webhooks):<br><code>${esc(webhookUrl())}</code>
      <br>Events: <code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>, <code>checkout.session.async_payment_failed</code>, <code>checkout.session.expired</code>`;
    check();
  }
  async function check() {
    const box = $('#stripeStatus');
    box.className = 'conn-box';
    box.textContent = 'Checking…';
    try {
      const r = await BE.adminPaymentsStatus();
      const s = r.stripe || {};
      if (!s.keySet) { box.className = 'conn-box warn'; box.textContent = 'Stripe is not connected yet — customers cannot pay. Paste the secret key above.'; return; }
      if (s.ok === false) { box.className = 'conn-box bad'; box.textContent = `Stripe refused the key: ${s.error}`; return; }
      box.className = 'conn-box ok';
      box.innerHTML = `Connected to Stripe account <b>${esc(s.account || '')}</b> (${esc((s.country || '').toUpperCase())}) — ${s.live ? '<b>LIVE keys</b>' : 'test keys'}${s.chargesEnabled ? '' : ', <b>charges not enabled yet</b>'}.
        ${s.webhookSet ? '' : '<br>Webhook signing secret missing — bookings will not be confirmed after payment.'}
        ${r.email && r.email.keySet ? '' : '<br>Email key missing — customers will not receive confirmation emails.'}
        ${r.translate && r.translate.keySet ? '' : '<br>Anthropic key missing — auto-translate is off.'}`;
    } catch (err) {
      box.className = 'conn-box bad';
      box.textContent = `Could not check: ${err.message}`;
    }
  }
  $('#stripeFields').addEventListener('click', async (e) => {
    const save = e.target.closest('[data-save-secret]');
    const clear = e.target.closest('[data-clear-secret]');
    if (!save && !clear) return;
    const name = (save || clear).dataset.saveSecret || clear.dataset.clearSecret;
    const input = $(`[data-secret="${name}"]`);
    const value = clear ? '' : input.value.trim();
    if (save && !value) { toast('Nothing to save — paste the key first.', 'bad'); return; }
    if (clear && !confirm(`Remove the saved ${name.replace(/_/g, ' ')}?`)) return;
    const { data, error } = await BE.client.rpc('tour_set_secret', { p_name: name, p_value: value });
    if (error) { toast(error.message, 'bad'); return; }
    input.value = '';
    toast(data === 'cleared' ? 'Removed.' : 'Saved.', 'ok');
    render();
  });
  $('#stripeRecheck').addEventListener('click', check);
  return { render };
}

/* ======================================================================= */
/* Vehicles – add / remove / edit / photo                                   */
/* ======================================================================= */
export function createVehiclesTab(ctx) {
  const { $, esc, CONFIG, saveConfig, toast, BE, SITE_DATA, onDirty } = ctx;
  const seed = () => {
    if (Array.isArray(CONFIG.VEHICLES) && CONFIG.VEHICLES.length) return JSON.parse(JSON.stringify(CONFIG.VEHICLES));
    const ov = (CONFIG.SETTINGS_OVERRIDES && CONFIG.SETTINGS_OVERRIDES.vehicles) || {};
    const img = CONFIG.IMAGE_OVERRIDES || {};
    const I = window.I18N || {};
    return SITE_DATA.vehicles.map((v) => {
      const o = ov[v.id] || {};
      // keep the shipped translations of the original four
      const name = {}; const desc = {};
      Object.keys(I).forEach((l) => {
        if (I[l][`vehicle_${v.id}_name`]) name[l] = I[l][`vehicle_${v.id}_name`];
        if (I[l][`vehicle_${v.id}_desc`]) desc[l] = I[l][`vehicle_${v.id}_desc`];
      });
      name.en = name.en || v.name; desc.en = desc.en || v.desc;
      return { id: v.id, name, desc, pax: Number(o.pax) || v.pax, bags: Number(o.bags) || v.bags, models: o.models || v.models, img: img[`vehicle.${v.id}`] || o.img || v.img, price: v.price };
    });
  };
  let list = seed();
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 24) || 'vehicle';
  function render() {
    $('#vehList').innerHTML = list.map((v, i) => `<div class="veh-card" data-i="${i}">
      <div class="veh-photo"><img src="${esc(v.img || 'assets/img/vehicle-minivan.svg')}" alt="" onerror="this.src='assets/img/vehicle-minivan.svg'">
        <label class="btn">Photo<input type="file" accept="image/*" hidden data-photo></label></div>
      <div class="veh-fields">
        <div class="settings-grid">
          <label>Name (English)</label><input data-k="name" value="${esc(v.name && v.name.en)}" placeholder="e.g. Toyota Alphard">
          <label>Description (English)</label><input data-k="desc" value="${esc(v.desc && v.desc.en)}" placeholder="e.g. Premium minivan for families">
          <label>Example models</label><input data-k="models" value="${esc(v.models)}">
          <label>Passengers / bags</label><div style="display:flex;gap:8px"><input type="number" min="1" max="60" data-k="pax" value="${esc(v.pax)}" style="width:90px"><input type="number" min="0" max="60" data-k="bags" value="${esc(v.bags)}" style="width:90px"></div>
          <label>Photo URL</label><input data-k="img" value="${esc(v.img && !String(v.img).startsWith('data:') ? v.img : '')}" placeholder="https://… (or use the Photo button)">
        </div>
        <p class="muted" style="font-size:12px;margin:6px 0 0">ID <code>${esc(v.id)}</code> · price: set in the <b>Prices</b> tab${v.price ? ` (fallback AUD ${v.price})` : ' — needed before customers can book this vehicle'}</p>
      </div>
      <div class="veh-act"><button class="btn" data-move="${i}" type="button"${i ? '' : ' disabled'}>↑</button><button class="btn danger" data-del="${i}" type="button">−</button></div>
    </div>`).join('') || '<p class="muted">No vehicles – customers cannot book transfers or tours.</p>';
  }
  $('#vehList').addEventListener('input', (e) => {
    const card = e.target.closest('.veh-card'); const k = e.target.dataset.k;
    if (!card || !k) return;
    const v = list[+card.dataset.i];
    if (k === 'name' || k === 'desc') v[k] = { en: e.target.value };   // re-translated on save
    else if (k === 'pax' || k === 'bags') v[k] = Number(e.target.value) || 0;
    else v[k] = e.target.value.trim();
    if (k === 'img') card.querySelector('.veh-photo img').src = v.img || 'assets/img/vehicle-minivan.svg';
    onDirty();
  });
  $('#vehList').addEventListener('change', async (e) => {
    if (!e.target.matches('[data-photo]') || !e.target.files[0]) return;
    const card = e.target.closest('.veh-card'); const file = e.target.files[0]; e.target.value = '';
    try {
      toast('Uploading…');
      const url = await BE.upload(file, 'vehicles');
      list[+card.dataset.i].img = url;
      render(); onDirty(); toast('Photo ready – press Save vehicles.', 'ok');
    } catch (err) { toast(`Upload failed: ${err.message}`, 'bad'); }
  });
  $('#vehList').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]'); const mv = e.target.closest('[data-move]');
    if (del) { if (!confirm('Remove this vehicle? Customers will no longer see it.')) return; list.splice(+del.dataset.del, 1); }
    else if (mv) { const i = +mv.dataset.move; [list[i - 1], list[i]] = [list[i], list[i - 1]]; }
    else return;
    render(); onDirty();
  });
  $('#vehAdd').addEventListener('click', () => {
    list.push({ id: `${slug('vehicle')}-${Math.random().toString(36).slice(2, 6)}`, name: { en: '' }, desc: { en: '' }, pax: 4, bags: 3, models: '', img: '' });
    render(); onDirty();
    $('#vehList .veh-card:last-child [data-k=name]').focus();
  });
  const snapshot = () => JSON.parse(JSON.stringify(list));
  async function save() {
    const bad = list.find((v) => !String((v.name && v.name.en) || '').trim() || !(v.pax > 0));
    if (bad) throw new Error('Every vehicle needs a name and at least 1 passenger.');
    // new vehicles get a readable id from their name (ids are used by prices, so never change existing ones)
    list.forEach((v) => { if (/^vehicle-[a-z0-9]{4}$/.test(v.id)) { const base = slug(v.name.en); let id = base, n = 2; while (list.some((o) => o !== v && o.id === id)) id = `${base}-${n++}`; v.id = id; } });
    await ctx.translateNames(list, 'name');
    await ctx.translateNames(list, 'desc');
    await saveConfig({ VEHICLES: snapshot() });
    render();
    return snapshot();
  }
  $('#vehSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('vehicles'); toast('✓ Vehicles saved', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: snapshot, baseline: () => seed(), save, render };
}

/* ======================================================================= */
/* Staff – who may use the admin, and which tabs each role sees             */
/* ======================================================================= */
export function createStaffTab(ctx, TAB_LABELS) {
  const { $, esc, CONFIG, saveConfig, toast, BE, onDirty } = ctx;
  const ROLES = ['staff', 'manager', 'admin'];
  const ADMIN_ONLY = ['staff', 'backup'];
  const stored = () => JSON.parse(JSON.stringify(CONFIG.ROLE_TABS || { staff: ['bookings'], manager: ['bookings', 'prices', 'images', 'content', 'emails', 'notice'] }));
  let perms = stored();
  async function renderList() {
    let rows = [];
    try { rows = await BE.staffList(); } catch (err) { $('#staffList').innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
    $('#staffList').innerHTML = `<table class="price-table"><thead><tr><th>E-mail (sign-in or Google account)</th><th>Role</th><th>Account</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr data-email="${esc(r.email)}"><td><b>${esc(r.email)}</b></td>
        <td><select data-role>${ROLES.map((x) => `<option value="${x}"${x === r.role ? ' selected' : ''}>${x}</option>`).join('')}</select></td>
        <td><small class="muted">${r.has_account ? (r.last_sign_in ? 'last sign-in ' + esc(String(r.last_sign_in).slice(0, 10)) : 'account created') : 'not signed up yet'}</small></td>
        <td style="white-space:nowrap"><button class="btn primary" data-save type="button">Save</button> <button class="btn danger" data-remove type="button">−</button></td></tr>`).join('')}
      </tbody></table>`;
  }
  function renderPerms() {
    const tabs = Object.keys(TAB_LABELS).filter((t) => !ADMIN_ONLY.includes(t));
    $('#permMatrix').innerHTML = `<table class="price-table perm-table"><thead><tr><th>Tab</th><th>Staff</th><th>Manager</th><th>Admin</th></tr></thead><tbody>
      ${tabs.map((t) => `<tr><td>${esc(TAB_LABELS[t])}</td>
        ${['staff', 'manager'].map((r) => `<td><input type="checkbox" data-perm="${r}" data-tab="${t}"${(perms[r] || []).includes(t) ? ' checked' : ''}></td>`).join('')}
        <td><input type="checkbox" checked disabled></td></tr>`).join('')}
      <tr><td class="muted">Staff, Backup</td><td class="muted">—</td><td class="muted">—</td><td><input type="checkbox" checked disabled></td></tr></tbody></table>`;
  }
  $('#staffList').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-email]'); if (!tr) return;
    const email = tr.dataset.email;
    try {
      if (e.target.closest('[data-save]')) { await BE.staffSet(email, tr.querySelector('[data-role]').value); toast('✓ Role saved', 'ok'); }
      else if (e.target.closest('[data-remove]')) { if (!confirm(`Remove admin access for ${email}?`)) return; await BE.staffSet(email, ''); toast('✓ Removed', 'ok'); }
      else return;
      renderList();
    } catch (err) { toast(err.message, 'bad'); }
  });
  $('#staffAdd').addEventListener('click', async () => {
    const email = $('#staffEmail').value.trim();
    try { await BE.staffSet(email, $('#staffRole').value); $('#staffEmail').value = ''; toast('✓ Staff member saved', 'ok'); renderList(); }
    catch (err) { toast(err.message, 'bad'); }
  });
  $('#permMatrix').addEventListener('change', (e) => {
    const c = e.target.closest('[data-perm]'); if (!c) return;
    const set = new Set(perms[c.dataset.perm] || []);
    c.checked ? set.add(c.dataset.tab) : set.delete(c.dataset.tab);
    perms[c.dataset.perm] = [...set];
    onDirty();
  });
  async function save() { await saveConfig({ ROLE_TABS: JSON.parse(JSON.stringify(perms)) }); return JSON.parse(JSON.stringify(perms)); }
  $('#permSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('staff'); toast('✓ Permissions saved', 'ok'); } catch (err) { toast(err.message, 'bad'); } });
  return { read: () => JSON.parse(JSON.stringify(perms)), baseline: stored, save, render() { renderPerms(); renderList(); } };
}

/* ======================================================================= */
/* Notifications – live alerts for everything a customer needs a reply to   */
/* (sound engine: js/vendor-skills/notify-sound-alerts.js, your skill)      */
/* ======================================================================= */
export const ALERT_TRIGGERS = [
  // key, label, spoken phrase, voice on by default
  ['booking.paid', 'Customer paid – new booking', 'New booking', true],
  ['message.contact', 'Contact form message', 'New message', true],
  ['message.partner', 'Partner With Us application', 'Partner application', true],
  ['chat.open', 'Customer tapped a messenger chat button', 'Customer chat', false],
  ['newsletter.signup', 'Newsletter sign-up', 'Newsletter', false],
];
export function createNotifications(ctx, createSoundAlerts) {
  const { $, $$, esc, CONFIG, saveConfig, toast, BE, onDirty } = ctx;
  const stored = () => JSON.parse(JSON.stringify(CONFIG.SOUND_SETTINGS || {}));
  let draft = stored();
  // the voice is a property of this computer (installed voices differ), so it is kept per device
  const deviceVoice = () => { try { return localStorage.getItem('lv_tts_voice') || ''; } catch { return ''; } };
  const settings = () => ({ ...draft, TTS_VOICE: deviceVoice() || draft.TTS_VOICE });
  const engines = {};
  // admin / manager can rename each alert and change the words it says (empty = default)
  const canEdit = ['admin', 'manager'].includes(ctx.ROLE);
  const trig = (key) => ALERT_TRIGGERS.find((x) => x[0] === key) || ALERT_TRIGGERS[0];
  const labelOf = (key) => String((draft.ALERT_LABELS || {})[key] || '').trim() || trig(key)[1];
  const phraseOf = (key) => String((draft.TTS_PHRASES || {})[key] || '').trim() || trig(key)[2];
  const engine = (key) => {
    const p = phraseOf(key);
    if (!engines[p]) engines[p] = createSoundAlerts({ config: settings, phrase: p });
    return engines[p];
  };
  const voiceOn = (key) => {
    const v = (draft.TTS_TRIGGERS || {})[key];
    return v === undefined ? !!(ALERT_TRIGGERS.find((x) => x[0] === key) || [])[3] : v;
  };
  const unlockAll = () => ALERT_TRIGGERS.forEach(([k]) => engine(k).unlock());
  addEventListener('pointerdown', unlockAll, { once: true, capture: true });
  addEventListener('keydown', unlockAll, { once: true, capture: true });
  try { speechSynthesis.addEventListener('voiceschanged', () => { Object.values(engines).forEach((e) => e.refreshVoices()); renderSettings(); }); } catch { /* no speech */ }

  /* ---------- feed ---------- */
  let items = [];
  const seenKey = 'lv_admin_seen';
  const lastSeen = () => { try { return Number(localStorage.getItem(seenKey)) || 0; } catch { return 0; } };
  const ago = (iso) => {
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
  };
  const fromInquiry = (r) => {
    const key = r.kind === 'contact' ? 'message.contact' : r.kind === 'partner' ? 'message.partner' : r.kind === 'chat' ? 'chat.open' : 'newsletter.signup';
    const d = r.details || {};
    const custom = String((draft.ALERT_LABELS || {})[key] || '').trim();
    const title = key === 'chat.open' ? `${custom || 'Chat opened'} (${d.messenger || 'messenger'})`
      : custom || { 'message.contact': 'New message', 'message.partner': 'Partner application', 'newsletter.signup': 'Newsletter sign-up' }[key];
    return { id: `i${r.id}`, key, at: r.created_at, title, who: [r.name, r.email].filter(Boolean).join(' · ') || 'Visitor', text: r.message || (d.page ? `on ${d.page}` : ''), lang: r.lang };
  };
  const fromBooking = (b) => ({ id: `b${b.id}`, key: 'booking.paid', at: b.paid_at, title: `${String((draft.ALERT_LABELS || {})['booking.paid'] || '').trim() || 'New booking'} ${b.booking_no} – AUD ${Number(b.amount_aud).toFixed(2)}`,
    who: [(b.details && b.details.contact && b.details.contact.name), b.email].filter(Boolean).join(' · '), text: `${b.svc} · ${b.service_date} ${String(b.service_time).slice(0, 5)}`, lang: b.lang, booking: true });
  function paint() {
    const unread = items.filter((x) => Date.parse(x.at) > lastSeen()).length;
    $('#bellBadge').hidden = !unread; $('#bellBadge').textContent = unread > 99 ? '99+' : unread;
    document.title = (unread ? `(${unread}) ` : '') + 'Sample Tours – Admin';
    $('#notifList').innerHTML = items.length ? items.slice(0, 60).map((x) => `<div class="nf-item${Date.parse(x.at) > lastSeen() ? ' unread' : ''}" data-booking="${x.booking ? 1 : ''}">
        <div class="nf-ic nf-${x.key.split('.')[0]}"></div>
        <div><b>${esc(x.title)}</b><small>${esc(x.who)}${x.lang ? ' · ' + esc(x.lang) : ''} · ${esc(ago(x.at))}</small>${x.text ? `<p>${esc(x.text).slice(0, 300)}</p>` : ''}</div></div>`).join('')
      : '<p class="muted" style="padding:14px">No customer activity yet.</p>';
  }
  async function load() {
    const since = new Date(Date.now() - 7 * 86400e3).toISOString();
    const sb = BE.client;
    const [inq, bk] = await Promise.all([
      sb.from('tour_inquiries').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(100),
      sb.from('tour_bookings').select('id, booking_no, amount_aud, email, svc, service_date, service_time, lang, paid_at, details').not('paid_at', 'is', null).gte('paid_at', since).order('paid_at', { ascending: false }).limit(100),
    ]);
    items = [...(inq.data || []).map(fromInquiry), ...(bk.data || []).map(fromBooking)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    paint();
  }
  function arrive(item) {
    if (items.some((x) => x.id === item.id)) return;
    items.unshift(item);
    paint();
    engine(item.key).alert(item.key, { relevant: voiceOn(item.key) });
    toast(`🔔 ${item.title}`, 'ok');
    // when this tab is in the background, also show a system notification
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(item.title, { body: item.who, icon: 'assets/img/logo-admin.png', tag: item.id });
    } catch { /* unsupported */ }
  }
  function subscribe() {
    BE.client.channel('tour-admin-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tour_inquiries' }, (p) => arrive(fromInquiry(p.new)))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tour_bookings' }, (p) => {
        const b = p.new;
        if (b && b.booking_no && b.paid_at && Date.now() - Date.parse(b.paid_at) < 15 * 60000) arrive(fromBooking(b));
      })
      .subscribe();
  }
  $('#bellBtn').onclick = (e) => { e.stopPropagation(); $('#notifPanel').hidden = !$('#notifPanel').hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('#notifPanel')) $('#notifPanel').hidden = true; });
  $('#notifRead').onclick = () => { try { localStorage.setItem(seenKey, String(Date.now())); } catch { /* noop */ } paint(); };
  $('#notifList').addEventListener('click', (e) => { if (e.target.closest('[data-booking="1"]')) { $('#notifPanel').hidden = true; ctx.showTab('bookings'); } });

  /* ---------- settings tab ---------- */
  function renderSettings() {
    const sample = engine('booking.paid');
    const voices = sample.usableVoices();
    const presets = sample.presets();
    $('#soundSettings').innerHTML = `
      <div class="toolbar"><button class="btn primary" id="sndEnable" type="button">🔔 Enable alerts on this computer</button>
        <span class="muted" style="font-size:12px">Browsers stay silent until you click once on the page. This also allows desktop pop-ups when the admin tab is in the background.</span></div>
      <div class="settings-grid" style="margin:10px 0 14px">
        <label>Sounds</label><label class="chk"><input type="checkbox" id="sndOn"${draft.SOUND_ON === false ? '' : ' checked'}> Play a sound for new customer activity</label>
        <label>Spoken alerts</label><label class="chk"><input type="checkbox" id="ttsOn"${draft.TTS_ON === false ? '' : ' checked'}> Also say what happened (e.g. “New booking”)</label>
        <label>Voice (this computer)</label><div style="display:flex;gap:6px"><select id="ttsVoice"><option value="">Automatic</option>${voices.map((v) => `<option${v.name === deviceVoice() ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
          <button class="btn" id="ttsTest" type="button">▶ Test voice</button></div>
      </div>
      ${canEdit ? '<p class="muted" style="font-size:12px;margin:0 0 6px">Alert name and spoken words can be changed here (Admin / Manager). Leave a box empty to use the default.</p>' : ''}
      <table class="price-table"><thead><tr><th>Alert</th><th>Spoken words</th><th>On</th><th>Sound</th><th>Voice</th><th></th></tr></thead><tbody>
        ${ALERT_TRIGGERS.map(([k, label, phrase]) => `<tr data-k="${k}">
          <td>${canEdit ? `<input class="al-in" data-f="label" maxlength="60" value="${esc((draft.ALERT_LABELS || {})[k] || '')}" placeholder="${esc(label)}" aria-label="Alert name">` : esc(labelOf(k))}</td>
          <td>${canEdit ? `<input class="al-in" data-f="phrase" maxlength="40" value="${esc((draft.TTS_PHRASES || {})[k] || '')}" placeholder="${esc(phrase)}" aria-label="Spoken words">` : esc(phraseOf(k))}</td>
          <td><input type="checkbox" data-f="on"${(draft.SOUND_TRIGGERS || {})[k] === false ? '' : ' checked'}></td>
          <td><select data-f="preset">${presets.map((p) => `<option>${p}</option>`).join('')}</select></td>
          <td><input type="checkbox" data-f="voice"${voiceOn(k) ? ' checked' : ''}></td>
          <td><button class="btn" data-test="${k}" type="button">▶ Test</button></td></tr>`).join('')}</tbody></table>`;
    ALERT_TRIGGERS.forEach(([k]) => { const sel = $(`#soundSettings tr[data-k="${k}"] [data-f=preset]`); sel.value = (draft.SOUND_MAP || {})[k] || 'chime'; });
  }
  $('#soundSettings').addEventListener('input', (e) => {
    const el = e.target;
    const f = el.dataset.f === 'label' ? 'ALERT_LABELS' : el.dataset.f === 'phrase' ? 'TTS_PHRASES' : null;
    if (!f || !canEdit) return;
    const k = el.closest('tr[data-k]').dataset.k;
    draft[f] = { ...(draft[f] || {}) };
    if (el.value.trim()) draft[f][k] = el.value.trim(); else delete draft[f][k];
    onDirty();
  });
  $('#soundSettings').addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.f === 'label' || el.dataset.f === 'phrase') return;
    if (el.id === 'sndOn') draft.SOUND_ON = el.checked;
    else if (el.id === 'ttsOn') draft.TTS_ON = el.checked;
    else if (el.id === 'ttsVoice') { try { localStorage.setItem('lv_tts_voice', el.value); } catch { /* noop */ } Object.values(engines).forEach((x) => x.refreshVoices()); return; }
    else {
      const tr = el.closest('tr[data-k]'); if (!tr) return;
      const k = tr.dataset.k;
      // absent = ON / chime (skill rule): only store what differs
      if (el.dataset.f === 'on') { draft.SOUND_TRIGGERS = { ...(draft.SOUND_TRIGGERS || {}) }; if (el.checked) delete draft.SOUND_TRIGGERS[k]; else draft.SOUND_TRIGGERS[k] = false; }
      if (el.dataset.f === 'preset') { draft.SOUND_MAP = { ...(draft.SOUND_MAP || {}) }; if (el.value === 'chime') delete draft.SOUND_MAP[k]; else draft.SOUND_MAP[k] = el.value; }
      if (el.dataset.f === 'voice') { draft.TTS_TRIGGERS = { ...(draft.TTS_TRIGGERS || {}), [k]: el.checked }; }
    }
    onDirty();
  });
  $('#soundSettings').addEventListener('click', async (e) => {
    if (e.target.id === 'sndEnable') {
      unlockAll(); engine('booking.paid').test('booking.paid');
      try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch { /* unsupported */ }
      toast('✓ Alerts enabled on this computer', 'ok');
    } else if (e.target.id === 'ttsTest') { unlockAll(); engine('booking.paid').testVoice(); }
    else if (e.target.dataset.test) { const k = e.target.dataset.test; unlockAll(); engine(k).test(k); if (voiceOn(k)) setTimeout(() => engine(k).testVoice(), 900); }
  });
  async function save() { await saveConfig({ SOUND_SETTINGS: JSON.parse(JSON.stringify(draft)) }); return JSON.parse(JSON.stringify(draft)); }
  $('#soundSave').addEventListener('click', async () => { try { await ctx.dirty.saveOne('notifications'); toast('✓ Alert settings saved', 'ok'); } catch (err) { toast(err.message, 'bad'); } });

  return {
    read: () => JSON.parse(JSON.stringify(draft)), baseline: stored, save,
    render: renderSettings,
    start() { load().catch((err) => console.error('[alerts]', err)); subscribe(); setInterval(paint, 60000); },
  };
}

/* ======================================================================= */
/* Notice – pop-up notices on the website                                   */
/*   SITE_NOTICES [{ id, title, body, src, i18n: { <lang>: { title, body } }, setAt, updatedAt, expiresAt }] */
/*   (replaces the old one-line ADMIN_NOTICE, which becomes the first notice) */
/* ======================================================================= */
const NOTICE_MAX = 10;
const NOTICE_EXPIRE = [0, 1, 3, 6, 12, 24, 48, 72, 168, 336, 720];
export function createNoticesTab(ctx) {
  const { $, esc, CONFIG, saveConfig, toast, LANGS, onDirty } = ctx;
  const stored = () => {
    if (Array.isArray(CONFIG.SITE_NOTICES)) return clone(CONFIG.SITE_NOTICES);
    const n = CONFIG.ADMIN_NOTICE;
    return n && n.text ? [{ id: `n${Date.parse(n.setAt) || 0}`, title: n.text, body: '', setAt: n.setAt, expiresAt: n.expiresAt || null }] : [];
  };
  let list = stored();
  let lang = (list.find((n) => n.src) || {}).src || 'en'; // the language the notices were written in
  const when = (iso) => new Date(iso).toLocaleString();
  const expired = (n) => n.expiresAt && Date.now() >= Date.parse(n.expiresAt);
  const fresh = (n) => n.setAt && Date.now() - Date.parse(n.setAt) < 3 * 86400e3;
  const expLabel = (h) => (h === 0 ? 'No expiry' : h < 48 ? `Expire in ${h} h` : `Expire in ${h / 24} days`);
  const ALL = () => LANGS.map(([c]) => c);
  const langName = (c) => (LANGS.find(([x]) => x === c) || [c, c])[1];
  // languages a visitor would NOT see this notice in (they get English, or the original, instead)
  const missing = (n) => ALL().filter((c) => !(n.i18n && n.i18n[c] && n.i18n[c].title));
  const TR_ERR = { translate_unavailable: 'the Anthropic API key is not set (Payments tab → "Anthropic API key")', forbidden: 'your role may not use auto-translate', login_required: 'please sign in again' };
  const trStatus = (n, i) => {
    const m = missing(n);
    if (!n.setAt) return '';
    return `<div class="nt-tr${m.length ? ' warn' : ''}">🌐 ${m.length
      ? `Shown in ${ALL().length - m.length}/${ALL().length} languages – missing: ${esc(m.map(langName).join(', '))}. <button class="btn" type="button" data-tr="${i}">Translate now</button>`
      : `Translated into all ${ALL().length} languages – each visitor sees it in their own language.`}</div>`;
  };
  function render() {
    const sel = $('#noticeLang');
    if (!sel.options.length) sel.innerHTML = LANGS.map(([c, l]) => `<option value="${esc(c)}">${esc(l)}</option>`).join('');
    sel.value = lang;
    $('#noticeList').innerHTML = list.length ? list.map((n, i) => `<div class="nt-card${expired(n) ? ' expired' : ''}" data-i="${i}" data-id="${esc(n.id)}">
        <div class="nt-top"><b>#${i + 1}</b>${fresh(n) ? '<span class="nt-new">N</span>' : ''}
          <span>${n.setAt ? `published ${esc(when(n.setAt))}` : 'not published yet'}${n.expiresAt ? ` · ${expired(n) ? 'EXPIRED' : 'expires'} ${esc(when(n.expiresAt))}` : ' · no expiry'}</span>
          <span class="sp"><select data-f="exp" aria-label="Expiry"><option value="">Expiry: keep</option>${NOTICE_EXPIRE.map((h) => `<option value="${h}">${expLabel(h)}</option>`).join('')}</select>
            <button class="btn" data-mv="${i}" type="button" title="Move up"${i ? '' : ' disabled'}>↑</button>
            <button class="btn danger" data-del="${i}" type="button">Delete</button></span></div>
        <input data-f="title" maxlength="120" value="${esc(n.title)}" placeholder="Title (shown in the list)" aria-label="Notice title">
        <textarea data-f="body" maxlength="2000" placeholder="Details (optional). Line breaks and https:// links are kept." aria-label="Notice details">${esc(n.body || '')}</textarea>
        ${trStatus(n, i)}
      </div>`).join('') : '<p class="muted">No notices – visitors see no pop-up.</p>';
    $('#noticeAdd').disabled = list.length >= NOTICE_MAX;
  }
  $('#noticeList').addEventListener('input', (e) => {
    const card = e.target.closest('.nt-card');
    const f = e.target.dataset.f;
    if (!card || (f !== 'title' && f !== 'body')) return;
    list[+card.dataset.i][f] = e.target.value;
    onDirty();
  });
  $('#noticeList').addEventListener('change', (e) => {
    if (e.target.dataset.f !== 'exp' || e.target.value === '') return;
    const h = +e.target.value;
    list[+e.target.closest('.nt-card').dataset.i].expiresAt = h ? new Date(Date.now() + h * 3600e3).toISOString() : null;
    render(); onDirty();
  });
  $('#noticeList').addEventListener('click', async (e) => {
    const tr = e.target.closest('[data-tr]');
    if (tr) {
      $('#noticeAutoTr').checked = true;
      tr.disabled = true; tr.textContent = 'Translating…';
      try { await ctx.dirty.saveOne('notices'); toast('✓ Notice translated and published', 'ok'); } catch (err) { toast(err.message, 'bad'); render(); }
      return;
    }
    const del = e.target.closest('[data-del]');
    const mv = e.target.closest('[data-mv]');
    if (del) { if (!confirm('Delete this notice? Visitors will no longer see it.')) return; list.splice(+del.dataset.del, 1); }
    else if (mv) { const i = +mv.dataset.mv; [list[i - 1], list[i]] = [list[i], list[i - 1]]; }
    else return;
    render(); onDirty();
  });
  $('#noticeAdd').addEventListener('click', () => {
    list.unshift({ id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title: '', body: '', setAt: null, expiresAt: null });
    render(); onDirty();
    $('#noticeList [data-f=title]').focus();
  });
  $('#noticeLang').addEventListener('change', (e) => { lang = e.target.value; });
  async function save() {
    const base = stored();
    const out = list.map((n) => ({ ...n, title: String(n.title || '').trim(), body: String(n.body || '').trim() }));
    if (out.some((n) => !n.title)) throw new Error('Every notice needs a title.');
    const now = new Date().toISOString();
    // new notices get a fresh date (red "N", shown again to visitors who hid today's pop-up); edits keep theirs
    const changed = out.filter((n) => { const b = base.find((x) => x.id === n.id); return !b || b.title !== n.title || b.body !== n.body; });
    changed.forEach((n) => {
      if (!n.setAt) n.setAt = now; else n.updatedAt = now;
      n.src = lang;
      n.i18n = { [lang]: { title: n.title, body: n.body } };
    });
    // translate every notice that is new, edited, or still missing languages (one request per notice)
    const todo = $('#noticeAutoTr').checked ? out.filter((n) => missing(n).length) : [];
    let err = null;
    for (const n of todo) {
      const src = n.src || lang;
      const base = (n.i18n && n.i18n[src]) || { title: n.title, body: n.body };
      const targets = missing(n).filter((c) => c !== src);
      n.i18n = { ...(n.i18n || {}), [src]: base };
      if (!targets.length) continue;
      try {
        const tr = await ctx.autoTranslate(src, targets, [{ key: 't', text: base.title }, ...(base.body ? [{ key: 'b', text: base.body }] : [])]);
        targets.forEach((l) => { const m = tr[l] || {}; if (m.t) n.i18n[l] = { title: m.t, body: m.b || '' }; });
      } catch (e) { err = e; break; }
    }
    const gaps = [...new Set(todo.flatMap(missing))];
    if (err || gaps.length) {
      const why = err ? (TR_ERR[err.message] || err.message) : `no translation came back for ${gaps.map(langName).join(', ')}`;
      if (!confirm(`Auto-translate failed – ${why}.\n\nVisitors in those languages would see the notice in English (if translated) or in ${langName(lang)}.\n\nPublish anyway?`)) {
        throw new Error(`Not published – auto-translate failed: ${why}`);
      }
    }
    await saveConfig({ SITE_NOTICES: out, ADMIN_NOTICE: null });
    list = clone(out);
    render();
    return clone(out);
  }
  $('#noticeSave').addEventListener('click', async () => {
    const b = $('#noticeSave');
    b.disabled = true; b.textContent = $('#noticeAutoTr').checked ? 'Translating & publishing…' : 'Publishing…';
    try { await ctx.dirty.saveOne('notices'); toast('✓ Notices published', 'ok'); } catch (err) { toast(err.message, 'bad'); }
    b.disabled = false; b.textContent = 'Save & publish';
  });
  return { read: () => clone(list), baseline: () => stored(), save, render };
}
