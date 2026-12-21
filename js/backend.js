/* =========================================================================
   SAMPLE TOURS – backend adapter (Supabase, real-time)

   One surface for auth, site config, bookings, payments and uploads.
   Every database object of this site is prefixed `tour_` so it can live in
   its own Supabase project or safely next to other apps' tables
   (supabase/migrations/0001_schema.sql).
   If js/backend-config.js is empty the site runs in demo mode: accounts, bookings
   and admin edits are kept in this browser's localStorage (see the DEMO MODE block).
   ========================================================================= */
window.SiteBackend = (function () {
  'use strict';
  const CFG = window.SITE_BACKEND || {};
  const enabled = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const T = { profiles: 'tour_profiles', config: 'tour_site_config', bookings: 'tour_bookings' };
  const BUCKET = 'tour-site-assets';
  const STATUS = { pending: 'Confirmation Pending', confirmed: 'Confirmed', cancelled: 'Cancelled', refunded: 'Refunded' };

  const remember = () => { try { return localStorage.getItem('lv_remember') !== 'false'; } catch { return true; } };
  let sb = null;
  let user = null;
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn(user); } catch (e) { console.error(e); } });
  const unavailable = () => { throw new Error('backendRequired'); };

  /* =======================================================================
     DEMO MODE – no Supabase configured.
     Everything is kept in this browser's localStorage (key `site_demo_v1`):
     accounts, the admin-edited site config, bookings, inquiries and staff.
     Payments are simulated (a booking is marked paid immediately); nothing is
     sent to a server. Demo sign-ins:
        admin@example.com    / admin1234    (admin)
        manager@example.com  / manager1234  (manager)
        staff@example.com    / staff1234    (staff)
        customer@example.com / demo1234     (customer)
     ======================================================================= */
  const demo = !enabled;
  const DEMO_KEY = 'site_demo_v1';
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
  function demoLoad() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch { /* reset */ }
    if (d && d.users) return d;
    const now = new Date().toISOString();
    const u = (email, name, pw) => ({ id: uid(), email, name, pw });
    d = {
      users: [u('admin@example.com', 'Demo Admin', 'admin1234'), u('manager@example.com', 'Demo Manager', 'manager1234'),
        u('staff@example.com', 'Demo Staff', 'staff1234'), u('customer@example.com', 'Demo Customer', 'demo1234')],
      staff: [{ email: 'admin@example.com', role: 'admin', created_at: now }, { email: 'manager@example.com', role: 'manager', created_at: now },
        { email: 'staff@example.com', role: 'staff', created_at: now }],
      config: { ROLE_TABS: { manager: ['bookings', 'prices', 'vehicles', 'booking', 'payments'], staff: ['bookings'] } },
      bookings: [], inquiries: [], seq: 10280001, session: null,
    };
    demoSave(d);
    return d;
  }
  function demoSave(d) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(d)); } catch (e) { console.warn('[demo] storage full or blocked', e); } }
  let DB = demo ? demoLoad() : null;
  const demoSession = () => { if (!DB) return null; const u = DB.users.find((x) => x.id === DB.session); return u ? { id: u.id, email: u.email, name: u.name } : null; };
  const demoRole = (email) => { const s = DB.staff.find((x) => x.email === String(email).toLowerCase()); return s ? s.role : 'customer'; };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /** Same checks and prices as supabase/functions/_shared/pricing.ts, from the shipped data + admin overrides. */
  function demoQuote(body) {
    const D = window.SITE_DATA, PR = window.PriceRules, cfg = DB.config || {};
    const bad = () => { throw new Error('invalid_booking'); };
    if (!body || !['airport', 'tour', 'cab'].includes(body.svc)) bad();
    const svc = body.svc, dir = svc === 'airport' ? (body.dir === 'dropoff' ? 'dropoff' : 'pickup') : null;
    const ov = (cfg.SETTINGS_OVERRIDES && cfg.SETTINGS_OVERRIDES.vehicles) || {};
    let veh = D.vehicles.find((v) => v.id === body.vehicle);
    if (Array.isArray(cfg.VEHICLES) && cfg.VEHICLES.length) { const cv = cfg.VEHICLES.find((v) => v && v.id === body.vehicle); if (cv) veh = { ...(veh || {}), ...cv, name: (cv.name && (cv.name.en || Object.values(cv.name)[0])) || body.vehicle }; }
    if (!veh) bad();
    const o = ov[veh.id] || {};
    const num = (v, d) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
    veh = { ...veh, price: num(o.price, veh.price), pax: num(o.pax, veh.pax), bags: num(o.bags, veh.bags) };
    const pax = Number(body.pax), bags = Number(body.bags);
    if (!(pax >= 1) || veh.pax < pax || veh.bags < bags) bad();
    let country = null, airport = null;
    if (svc === 'airport') {
      for (const c of D.countries) for (const a of c.airports) { const code = Array.isArray(a) ? a[0] : a.code; if (code === body.airport) { country = c; airport = Array.isArray(a) ? { code: a[0], name: a[1], city: a[2] } : a; } }
    } else country = D.countries.find((c) => c.id === body.country);
    if (!country) bad();
    const details = { country: country.name, onsiteCur: country.cur, pay: String(body.pay) };
    let hours = 0;
    if (svc === 'airport') {
      const air = `${airport.name} (${airport.code})`;
      Object.assign(details, dir === 'dropoff' ? { from: body.dest, to: air, dir } : { from: air, to: body.dest, dir });
    } else {
      details.city = body.city;
      if (svc === 'tour') { hours = Number(body.hours); details.hours = hours; } else Object.assign(details, { from: body.pickup, to: body.dropoff, pickup: body.pickup, dropoff: body.dropoff });
    }
    details.contact = body.contact || {};
    const ctx = { svc, dir, country: country.id, airport: airport ? airport.code : null, city: details.city || null, dest: null, hours: hours || null, vehicle: veh.id };
    const rules = (cfg.PRICES && Array.isArray(cfg.PRICES.rules)) ? cfg.PRICES.rules : [];
    const base = PR.priceFor({ ...ctx, dest: svc === 'airport' ? body.dest : null }, { rules, baseAud: veh.price, baseOnsite: country.onsite, baseHours: 4 });
    const selected = {};
    if (body.extras && typeof body.extras === 'object') for (const [k, v] of Object.entries(body.extras)) selected[k] = Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
    const total = PR.withExtras(base, { ...ctx, date: body.date, time: body.time }, {
      extras: (cfg.PRICES && cfg.PRICES.extras) || [], surcharges: (cfg.PRICES && cfg.PRICES.surcharges) || [], selected, lang: 'en' });
    if (total.lines && total.lines.length) details.extras = total.lines;
    const aud = Math.round(total.aud * 100) / 100;
    const onsite = `${country.cur} ${Math.max(0, Math.round(total.onsite)).toLocaleString('en-US')}`;
    const pts = D.points || { rate: 0, displayMultiplier: 1 };
    return { svc, aud, onsite, points: Math.round(aud * pts.rate * pts.displayMultiplier), veh, details };
  }
  const demoRow = (r) => ({ ...r, details: r.details || {} });
  /** Minimal stand-in for the Supabase client used by the admin screen (payment keys, activity feed). */
  const demoClient = (() => {
    const query = (rows) => {
      let list = rows.slice();
      const q = { select: () => q, gte: (f, v) => { list = list.filter((r) => String(r[f] || '') >= String(v)); return q; }, not: () => q,
        order: (f, o) => { const dir = o && o.ascending ? 1 : -1; list.sort((a, b) => (String(a[f]) < String(b[f]) ? -dir : dir)); return q; },
        limit: (n) => { list = list.slice(0, n); return q; }, then: (res) => res({ data: clone(list), error: null }) };
      return q;
    };
    const chan = { on: () => chan, subscribe: () => chan };
    return {
      rpc: async (name) => (name === 'tour_secret_status' ? { data: [], error: null } : { data: 'saved', error: null }),
      from: (t) => query(t === 'tour_inquiries' ? DB.inquiries : DB.bookings.filter((b) => b.paid_at)),
      channel: () => chan, removeChannel: () => {},
    };
  })();

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  // "Remember me" off → the session lives in sessionStorage and ends with the browser tab
  const authStorage = {
    getItem(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
    setItem(k, v) {
      try {
        const [keep, drop] = remember() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
        keep.setItem(k, v); drop.removeItem(k);
      } catch { /* noop */ }
    },
    removeItem(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* noop */ } },
  };
  const toUser = (u) => (u ? { id: u.id, email: u.email, name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || u.email.split('@')[0] } : null);

  /* What the visitor arrives back from (set before supabase-js consumes the URL):
     ?auth=confirm  – the link in the sign-up confirmation e-mail
     ?auth=reset    – the link in the password-reset e-mail
     error_description in the query or hash – an expired / already-used link */
  let urlEvent = null;
  async function init() {
    if (demo) { user = demoSession(); console.info('[backend] demo mode – data is kept in this browser (see README)'); return; }
    const qs = new URLSearchParams(location.search);
    const hp = new URLSearchParams(location.hash.replace(/^#\/?/, ''));
    const mark = qs.get('auth');
    const linkError = qs.get('error_description') || hp.get('error_description');
    if (!window.supabase) await loadScript(SUPABASE_JS);
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
    });
    sb.auth.onAuthStateChange((_ev, session) => { user = toUser(session && session.user); emit(); });
    const { data } = await sb.auth.getSession();
    user = toUser(data.session && data.session.user);
    if (linkError) urlEvent = { kind: 'invalid', mark };
    // The e-mail is confirmed by Supabase *before* it redirects here, so even when this browser
    // cannot finish the sign-in (link opened in another browser/app) the account is ready to use.
    else if (mark === 'confirm' || mark === 'reset') urlEvent = { kind: mark, signedIn: !!user };
    // Clean the address bar: drop ?code= / ?auth= / error parameters once handled.
    if (/[?&](code|auth|error|error_description)=/.test(location.search) || linkError) {
      const keep = new URLSearchParams(location.search);
      ['code', 'auth', 'error', 'error_code', 'error_description'].forEach((k) => keep.delete(k));
      const q = keep.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + (hp.get('error_description') ? '' : location.hash));
    }
  }
  async function fn(name, body) {
    if (!sb) unavailable();
    const { data, error } = await sb.functions.invoke(name, { body });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.error || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    return data;
  }
  const rowToBooking = (r) => ({
    id: r.id, no: r.booking_no, svc: r.svc, status: STATUS[r.status] || r.status, rawStatus: r.status,
    created: r.created_at, date: r.service_date, time: (r.service_time || '').slice(0, 5), pax: r.pax, bags: r.bags,
    vehicle: r.vehicle_name, vehicleId: r.vehicle_id, pay: r.pay_method, aud: Number(r.amount_aud), onsite: r.onsite_text,
    points: r.points || 0, lang: r.lang, email: r.email, emailSentAt: r.email_sent_at, ...(r.details || {}),
  });
  const fail = (key) => ({ ok: false, error: key });
  const cfgListeners = new Set();

  const ready = init().catch((e) => { console.error('[backend]', e); sb = null; });

  return {
    get enabled() { return !!sb || demo; },
    demo,
    /** { kind: 'confirm'|'reset'|'invalid', signedIn } when the visitor arrived from an e-mail link */
    get urlEvent() { return urlEvent; },
    configured: enabled,
    ready,
    STATUS,
    siteUrl: CFG.siteUrl || '',
    get client() { return demo ? demoClient : sb; },

    auth: {
      user: () => user,
      onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
      setRemember(v) { try { localStorage.setItem('lv_remember', String(!!v)); } catch { /* noop */ } },

      /** @returns {{ok:boolean, error?:string, needsConfirm?:boolean}} error = i18n key */
      async signIn(email, pw) {
        if (demo) {
          const u = DB.users.find((x) => x.email === String(email).trim().toLowerCase() && x.pw === pw);
          if (!u) return fail('msgEmailPwIncorrect');
          DB.session = u.id; demoSave(DB); user = demoSession(); emit(); return { ok: true };
        }
        if (!sb) return fail('msgServiceUnavailable');
        const { error } = await sb.auth.signInWithPassword({ email, password: pw });
        if (error) return fail(/confirm/i.test(error.message) ? 'msgConfirmEmailFirst' : 'msgEmailPwIncorrect');
        return { ok: true };
      },
      /** lang = the site language now: the confirmation e-mail is written in it. */
      async signUp(name, email, pw, lang) {
        if (demo) {
          const e = String(email).trim().toLowerCase();
          if (DB.users.some((x) => x.email === e)) return fail('msgEmailRegistered');
          const u = { id: uid(), email: e, name: name || e.split('@')[0], pw };
          DB.users.push(u); DB.session = u.id; demoSave(DB); user = demoSession(); emit();
          return { ok: true, needsConfirm: false };
        }
        if (!sb) return fail('msgServiceUnavailable');
        const { data, error } = await sb.auth.signUp({
          email, password: pw,
          options: { data: { full_name: name, lang: lang || 'en' }, emailRedirectTo: location.origin + location.pathname + '?auth=confirm' },
        });
        if (error) return fail(/registered|exists/i.test(error.message) ? 'msgEmailRegistered' : 'msgSignupFailed');
        // Supabase returns a user with no identities when the email is already registered
        if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) return fail('msgEmailRegistered');
        return { ok: true, needsConfirm: !data.session };
      },
      async signInGoogle() {
        if (demo) return fail('msgServiceUnavailable');
        if (!sb) return fail('msgServiceUnavailable');
        const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
        return error ? fail('msgLoginFailed') : { ok: true };
      },
      async resetPassword(email) {
        if (demo) return { ok: true };
        if (!sb) return fail('msgServiceUnavailable');
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '?auth=reset' });
        return error ? fail('msgLoginFailed') : { ok: true };
      },
      /** Link in the confirmation / reset e-mail: ?token_hash=…&type=email|recovery (works in any browser). */
      async verifyEmailLink(tokenHash, type) {
        if (!sb) return fail('msgServiceUnavailable');
        const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error) return fail(/expired|invalid/i.test(error.message) ? 'confirmLinkInvalid' : 'msgLoginFailed');
        user = toUser(data.user || (data.session && data.session.user));
        emit();
        return { ok: true, email: data.user && data.user.email };
      },
      async resendConfirmation(email) {
        if (demo) return { ok: true };
        if (!sb) return fail('msgServiceUnavailable');
        const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + location.pathname + '?auth=confirm' } });
        return error ? fail('msgLoginFailed') : { ok: true };
      },
      /** Which sign-in methods the project has switched on (e.g. hide Google until it is configured). */
      async providers() {
        if (demo) return {};
        try {
          const r = await fetch(`${CFG.supabaseUrl}/auth/v1/settings`, { headers: { apikey: CFG.supabaseAnonKey } });
          const j = await r.json();
          return j.external || {};
        } catch { return {}; }
      },
      async updatePassword(pw) {
        if (demo) { const u = DB.users.find((x) => x.id === DB.session); if (!u) return fail('msgLoginFailed'); u.pw = pw; demoSave(DB); return { ok: true }; }
        if (!sb) return fail('msgServiceUnavailable');
        const { error } = await sb.auth.updateUser({ password: pw });
        return error ? fail('msgLoginFailed') : { ok: true };
      },
      async signOut() { if (demo) { DB.session = null; demoSave(DB); user = null; emit(); return; } if (sb) await sb.auth.signOut(); },
      async isAdmin() {
        if (demo) return !!user && demoRole(user.email) === 'admin';
        if (!sb || !user) return false;
        const { data, error } = await sb.rpc('tour_is_admin');
        return !error && data === true;
      },
      /** 'admin' | 'manager' | 'staff' | 'customer' (admin → Staff decides) */
      async role() {
        if (demo) return user ? demoRole(user.email) : 'customer';
        if (!sb || !user) return 'customer';
        const { data, error } = await sb.rpc('tour_role');
        return error ? 'customer' : data;
      },
    },

    /* ---------- site config (admin-editable blob) ---------- */
    async getConfig() {
      if (demo) return clone(DB.config || {});
      if (!sb) return {};
      const { data, error } = await sb.from(T.config).select('data').eq('id', 1).maybeSingle();
      if (error) { console.error('[config]', error); return {}; }
      return (data && data.data) || {};
    },
    async saveConfig(patch) {
      if (demo) { DB.config = { ...(DB.config || {}), ...clone(patch || {}) }; demoSave(DB); cfgListeners.forEach((f) => f()); return clone(DB.config); }
      if (!sb) unavailable();
      const { data, error } = await sb.rpc('tour_merge_site_config', { patch });
      if (error) throw new Error(error.message);
      return data;
    },
    /** Calls cb() whenever an admin saves the site config (Supabase Realtime). */
    onConfigChange(cb) {
      if (demo) { cfgListeners.add(cb); return () => cfgListeners.delete(cb); }
      if (!sb) return () => {};
      const ch = sb.channel('tour-site-config')
        .on('postgres_changes', { event: '*', schema: 'public', table: T.config }, () => cb())
        .subscribe();
      return () => sb.removeChannel(ch);
    },

    /* ---------- uploads (admin) ---------- */
    async upload(file, folder) {
      if (demo) {
        if (file.size > 3 * 1024 * 1024) throw new Error('Demo mode keeps uploads in the browser: use a file under 3 MB.');
        return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the file')); r.readAsDataURL(file); });
      }
      if (!sb) unavailable();
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
      if (error) throw new Error(error.message);
      return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    },

    /* ---------- bookings ---------- */
    async myBookings() {
      if (demo) return user ? DB.bookings.filter((b) => b.user_id === user.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map(rowToBooking) : [];
      if (!sb || !user) return [];
      const { data, error } = await sb.from(T.bookings).select('*').not('status', 'in', '(awaiting_payment,payment_failed)').order('created_at', { ascending: false });
      if (error) { console.error('[bookings]', error); return []; }
      return data.map(rowToBooking);
    },
    async getBooking(id) {
      if (demo) { const b = DB.bookings.find((x) => x.id === id); return b ? rowToBooking(b) : null; }
      if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { data, error } = await sb.from(T.bookings).select('*').eq('id', id).maybeSingle();
      if (error || !data) return null;
      return rowToBooking(data);
    },

    /* ---------- customer contact events (alert the admin) ---------- */
    async sendInquiry(kind, { name = null, email = null, message = null, details = {}, lang = null } = {}) {
      if (demo) { DB.inquiries.push({ id: uid(), kind, name, email, message, details, lang, created_at: new Date().toISOString() }); demoSave(DB); return true; }
      if (!sb) return false;
      const { error } = await sb.from('tour_inquiries').insert({ kind, name, email, message, details, lang });
      if (error) console.error('[inquiry]', error.message);
      return !error;
    },

    /* ---------- payments ---------- */
    /** @returns {Promise<{url:string, bookingId:string}>} hosted payment page to redirect to */
    async createCheckout(payload) {
      if (!demo) return fn('create-checkout', payload);
      if (!user) throw new Error('login_required');
      const q = demoQuote(payload);
      const c = payload.contact || {};
      const id = uid(), no = '#' + (DB.seq++) + (q.svc === 'airport' ? 'A' : q.svc === 'tour' ? 'P' : 'C'), now = new Date().toISOString();
      DB.bookings.push({
        id, booking_no: no, svc: q.svc, status: 'pending', user_id: user.id, email: String(c.email || user.email).toLowerCase(), lang: payload.lang || 'en',
        service_date: payload.date, service_time: payload.time, pax: Number(payload.pax), bags: Number(payload.bags), vehicle_id: q.veh.id, vehicle_name: q.veh.name,
        pay_method: String(payload.pay), amount_aud: q.aud, onsite_text: q.onsite, points: q.points, details: q.details, created_at: now, paid_at: now, email_sent_at: null });
      demoSave(DB);
      return { url: '#/thanks/b/' + id, bookingId: id };
    },

    /* ---------- admin ---------- */
    async adminListBookings({ status } = {}) {
      if (demo) return DB.bookings.filter((b) => b.booking_no && (!status || b.status === status)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map(rowToBooking);
      if (!sb) unavailable();
      let q = sb.from(T.bookings).select('*').order('created_at', { ascending: false }).limit(300);
      if (status) q = q.eq('status', status);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data.map(rowToBooking);
    },
    async adminBookingAction(id, action) {
      if (!demo) return fn('admin-bookings', { id, action });
      const b = DB.bookings.find((x) => x.id === id);
      if (!b) throw new Error('not_found');
      if (action === 'confirm') { if (b.status !== 'pending') throw new Error('not_pending'); b.status = 'confirmed'; b.email_sent_at = new Date().toISOString(); }
      else if (action === 'resend') b.email_sent_at = new Date().toISOString();
      else if (action === 'cancel') b.status = 'cancelled';
      demoSave(DB);
      return { ok: true };
    },
    async adminPaymentsStatus() {
      if (!demo) return fn('admin-payments', { action: 'status' });
      return { stripe: { keySet: true, ok: true, account: 'Demo (payments are simulated)', country: 'au', live: false, chargesEnabled: true, webhookSet: true }, email: { keySet: true }, translate: { keySet: true } };
    },
    async staffList() {
      if (demo) return DB.staff.map((s) => ({ ...s, has_account: DB.users.some((u) => u.email === s.email), last_sign_in: null }));
      const { data, error } = await sb.rpc('tour_staff_list');
      if (error) throw new Error(error.message);
      return data || [];
    },
    async staffSet(email, role) {
      if (demo) {
        const e = String(email || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Enter a valid e-mail address.');
        const cur = DB.staff.find((s) => s.email === e);
        if (role !== 'admin' && cur && cur.role === 'admin' && DB.staff.filter((s) => s.role === 'admin').length <= 1) throw new Error('At least one admin must remain.');
        DB.staff = DB.staff.filter((s) => s.email !== e);
        if (role) DB.staff.push({ email: e, role, created_at: new Date().toISOString() });
        demoSave(DB);
        return 'ok';
      }
      const { data, error } = await sb.rpc('tour_staff_set', { p_email: email, p_role: role || '' });
      if (error) throw new Error(/last admin/.test(error.message) ? 'At least one admin must remain.' : /invalid email/.test(error.message) ? 'Enter a valid e-mail address.' : error.message);
      return data;
    },
    async translate(payload) {
      if (!demo) return fn('translate', payload);
      // no translation service in demo mode: nothing is translated, the English text is kept
      return { translations: {} };
    },
  };
})();
