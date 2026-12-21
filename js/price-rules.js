/* =========================================================================
   SAMPLE TOURS – price rules (shared by the website and the payment server)

   A price is set per combination of:
     1. service   airport pickup / airport drop-off / private driver tour / cab
     2. place     pick-up airport (airport transfer) or city (tour, cab)
     3. detail    destination area (airport transfer) or hours (tour)
     4. vehicle
   …and every price has two parts:
     aud     – "Pay now" in AUD (what Stripe charges)
     onsite  – paid to the driver on the day, in the country's own currency

   Rules are stored in the admin config under PRICES.rules. A rule only needs
   the fields it applies to, so one rule can cover a whole country and a more
   detailed rule can override it for one airport, destination or vehicle:
   the rule matching the most fields wins (ties → the newest rule).

   build-catalog.js copies this file next to the Edge Functions, so the price
   the customer sees and the price Stripe charges always come from one place.
   ========================================================================= */
(function (g) {
  'use strict';

  /** More specific beats less specific. */
  const WEIGHT = { vehicle: 32, dest: 16, hours: 16, airport: 8, city: 8, dir: 4, country: 2, svc: 1 };
  const KEYS = Object.keys(WEIGHT);

  const norm = (v) => (v === undefined || v === null || v === '' ? null : String(v));

  /** Does `rule` apply to `ctx`? A field the rule leaves empty matches anything. */
  function score(rule, ctx) {
    let s = 0;
    for (const k of KEYS) {
      const want = norm(rule[k]);
      if (want === null) continue;
      if (want !== norm(ctx[k])) return -1;
      s += WEIGHT[k];
    }
    return s;
  }

  /** Best rule that actually sets `field` ('aud' or 'onsite'). */
  function best(rules, ctx, field) {
    let hit = null, hitScore = -1;
    (rules || []).forEach((rule) => {
      const v = rule[field];
      if (v === undefined || v === null || v === '') return;
      const s = score(rule, ctx);
      if (s >= hitScore && s >= 0) { hit = rule; hitScore = s; }
    });
    return hit;
  }

  /**
   * @param {object} ctx     { svc, dir, country, airport, city, dest, hours, vehicle }
   * @param {object} cfg     { rules, baseAud, baseOnsite, baseHours }
   *        baseAud/baseOnsite = shipped fallback for this vehicle/country,
   *        baseHours = hours the fallback price covers (tours are scaled from it).
   * @returns {{aud:number, onsite:number, audRule:object|null, onsiteRule:object|null}}
   */
  function priceFor(ctx, cfg) {
    const hours = Number(ctx.hours) || 0;
    const baseHours = Number(cfg.baseHours) || 4;
    // A tour rule that does not name a specific number of hours is a 4-hour rate, scaled.
    const scale = (value, rule) => {
      if (ctx.svc !== 'tour' || !hours) return value;
      if (rule && norm(rule.hours) !== null) return value;
      return Math.round(value * hours / baseHours);
    };
    const audRule = best(cfg.rules, ctx, 'aud');
    const onsiteRule = best(cfg.rules, ctx, 'onsite');
    return {
      aud: scale(audRule ? Number(audRule.aud) : Number(cfg.baseAud) || 0, audRule),
      onsite: scale(onsiteRule ? Number(onsiteRule.onsite) : Number(cfg.baseOnsite) || 0, onsiteRule),
      audRule,
      onsiteRule,
    };
  }

  /** The rule stored for exactly this combination (used by the admin editor). */
  function exactRule(rules, ctx) {
    return (rules || []).find((r) => KEYS.every((k) => norm(r[k]) === norm(ctx[k]))) || null;
  }

  /** Add/update/remove one exact rule; returns a new array. */
  function setRule(rules, ctx, values) {
    const out = (rules || []).filter((r) => !KEYS.every((k) => norm(r[k]) === norm(ctx[k])));
    const aud = values.aud === '' || values.aud === null || values.aud === undefined ? null : Number(values.aud);
    const onsite = values.onsite === '' || values.onsite === null || values.onsite === undefined ? null : Number(values.onsite);
    if (aud === null && onsite === null) return out;
    const rule = {};
    KEYS.forEach((k) => { if (norm(ctx[k]) !== null) rule[k] = ctx[k]; });
    if (aud !== null) rule.aud = aud;
    if (onsite !== null) rule.onsite = onsite;
    out.push(rule);
    return out;
  }

  /* ---------- extras & surcharges ----------
     extra     { id, name:{en,ko…}, aud, max, svcs:[…], active }           – customer adds (qty), AUD per unit
     surcharge { id, name:{…}, svcs:[…], country, dateFrom, dateTo,           – added automatically when the
                 timeFrom, timeTo, percent | aud, active }                       booking falls in its window
     An empty svcs/country/date/time means "always". A time window may cross midnight (22:00–06:00). */
  const nameOf = (item, lang) => (item.name && (item.name[lang] || item.name.en)) || item.id;
  const svcOk = (item, svc) => !Array.isArray(item.svcs) || !item.svcs.length || item.svcs.includes(svc);
  const mins = (hhmm) => { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; };
  function inWindow(item, ctx) {
    if (item.country && item.country !== ctx.country) return false;
    if (item.dateFrom && (!ctx.date || ctx.date < item.dateFrom)) return false;
    if (item.dateTo && (!ctx.date || ctx.date > item.dateTo)) return false;
    const a = mins(item.timeFrom), b = mins(item.timeTo), t = mins(ctx.time);
    if (a !== null && b !== null) {
      if (t === null) return false;
      if (a <= b ? (t < a || t >= b) : (t < a && t >= b)) return false;
    }
    return true;
  }
  /** Extras the customer may pick for this booking. */
  function availableExtras(extras, ctx) {
    return (extras || []).filter((x) => x.active !== false && svcOk(x, ctx.svc) && Number(x.aud) >= 0);
  }
  /**
   * @param base     { aud, onsite } from priceFor()
   * @param ctx      booking context incl. date 'YYYY-MM-DD', time 'HH:MM'
   * @param cfg      { extras, surcharges, selected: { id: qty }, lang }
   * @returns { aud, onsite, lines:[{ type, id, name, qty, aud, onsite }] }
   */
  function withExtras(base, ctx, cfg) {
    let aud = Number(base.aud) || 0;
    let onsite = Number(base.onsite) || 0;
    const lines = [];
    (cfg.surcharges || []).forEach((sc) => {
      if (sc.active === false || !svcOk(sc, ctx.svc) || !inWindow(sc, ctx)) return;
      const pct = Number(sc.percent) || 0;
      const addAud = Math.round(base.aud * pct / 100) + (Number(sc.aud) || 0);
      const addOn = Math.round(base.onsite * pct / 100);
      if (!addAud && !addOn) return;
      aud += addAud; onsite += addOn;
      lines.push({ type: 'surcharge', id: sc.id, name: nameOf(sc, cfg.lang), qty: 1, aud: addAud, onsite: addOn, percent: pct || null });
    });
    const sel = cfg.selected || {};
    availableExtras(cfg.extras, ctx).forEach((x) => {
      const qty = Math.max(0, Math.min(Number(x.max) || 4, Math.floor(Number(sel[x.id]) || 0)));
      if (!qty) return;
      const add = qty * (Number(x.aud) || 0);
      aud += add;
      lines.push({ type: 'extra', id: x.id, name: nameOf(x, cfg.lang), qty, aud: add, onsite: 0 });
    });
    return { aud: Math.round(aud * 100) / 100, onsite: Math.round(onsite), lines };
  }

  const API = { priceFor, exactRule, setRule, score, KEYS, withExtras, availableExtras, nameOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  g.PriceRules = API;
})(typeof globalThis !== 'undefined' ? globalThis : self);
