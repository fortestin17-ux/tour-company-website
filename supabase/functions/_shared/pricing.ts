// Validates a booking request from the browser and computes the price on the server.
// Mirrors the pricing in js/app.js: airport/cab = vehicle price; tour = price × hours ÷ 4.
import catalog from './catalog.json' with { type: 'json' };
import './price-rules.js';
import { PublicError } from './http.ts';
import type { SiteConfig } from './db.ts';

interface PriceCtx { svc: string; dir: string | null; country: string | null; airport: string | null; city: string | null; dest: string | null; hours: number | null; vehicle: string }
interface PriceCfg { rules: unknown[]; baseAud: number; baseOnsite: number; baseHours: number }
interface ExtraLine { type: string; id: string; name: string; qty: number; aud: number; onsite: number; percent: number | null }
interface ExtrasCfg { extras: unknown[]; surcharges: unknown[]; selected: Record<string, number>; lang: string }
// price-rules.js is the same file the website uses, so both quote identical prices.
const PR = (globalThis as unknown as { PriceRules: {
  priceFor(c: PriceCtx, g: PriceCfg): { aud: number; onsite: number };
  withExtras(base: { aud: number; onsite: number }, c: PriceCtx & { date: string; time: string }, g: ExtrasCfg): { aud: number; onsite: number; lines: ExtraLine[] };
} }).PriceRules;

export type Svc = 'airport' | 'tour' | 'cab';
export interface Contact { name: string; email: string; email2: string; flight: string; messenger: string[]; phone: string; hotel: string; info: string }
export interface Quote {
  svc: Svc; dir: string | null; date: string; time: string; pax: number; bags: number;
  vehicleId: string; vehicleName: string; method: string; lang: string;
  aud: number; onsite: string; points: number;
  countryId: string; details: Record<string, unknown>; contact: Contact;
}

const bad = (): never => { throw new PublicError('invalid_booking'); };
const str = (v: unknown, min: number, max: number) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) bad();
  return s;
};
const int = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) bad();
  return n;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MESSENGERS = ['WhatsApp', 'KakaoTalk', 'Zalo', 'WeChat', 'Line'];

export function enabledMethods(cfg: SiteConfig): string[] {
  const m = cfg.PAYMENTS?.methods;
  return (Array.isArray(m) ? m : catalog.paymentMethodsEnabled).filter((x: string) => catalog.payments.includes(x));
}
function tourHours(cfg: SiteConfig): number[] {
  const h = Array.isArray(cfg.TOUR_HOURS) && cfg.TOUR_HOURS.length ? cfg.TOUR_HOURS : catalog.tourHours;
  return h.map(Number);
}
function vehicle(cfg: SiteConfig, id: string) {
  // admin → Vehicles list (when saved) replaces the shipped catalogue
  if (Array.isArray(cfg.VEHICLES) && cfg.VEHICLES.length) {
    // deno-lint-ignore no-explicit-any
    const v = cfg.VEHICLES.find((x: any) => x && x.id === id);
    if (!v) bad();
    const shipped = (catalog.vehicles as Record<string, { price: number }>)[id];
    return { name: (v.name && (v.name.en || Object.values(v.name)[0])) || id, price: Number(v.price) || (shipped ? shipped.price : 0), pax: Number(v.pax) || 0, bags: Number(v.bags) || 0 };
  }
  const base = (catalog.vehicles as Record<string, { name: string; price: number; pax: number; bags: number }>)[id];
  if (!base) bad();
  const o = cfg.SETTINGS_OVERRIDES?.vehicles?.[id] ?? {};
  const num = (v: unknown, d: number) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
  return { ...base, price: num(o.price, base.price), pax: num(o.pax, base.pax), bags: num(o.bags, base.bags) };
}

// deno-lint-ignore no-explicit-any
export function quote(body: any, cfg: SiteConfig): Quote {
  if (!body || typeof body !== 'object') bad();
  const svc = body.svc as Svc;
  if (!['airport', 'tour', 'cab'].includes(svc)) bad();
  let dir: string | null = null;
  if (svc === 'airport') {
    dir = body.dir === 'dropoff' ? 'dropoff' : 'pickup';
  }

  const date = str(body.date, 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad();
  const day = Date.parse(date + 'T00:00:00Z');
  const now = Date.now();
  if (Number.isNaN(day) || day < now - 36 * 3600e3 || day > now + 2 * 365 * 86400e3) bad();
  const time = str(body.time, 5, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) bad();
  const pax = int(body.pax, 1, 30);
  const bags = int(body.bags, 0, 30);

  const v = vehicle(cfg, String(body.vehicle));
  if (v.pax < pax || v.bags < bags) bad();

  const countries = catalog.countries as Record<string, { name: string; cur: string; onsite: number; cities: string[] }>;
  let countryId = String(body.country);
  const details: Record<string, unknown> = {};
  let hours = 0;
  if (svc === 'airport') {
    const a = (catalog.airports as Record<string, { name: string; city: string; country: string }>)[String(body.airport)];
    if (!a) bad();
    countryId = a.country;
    const dest = str(body.dest, 1, 120);
    if (dest === 'ETC') bad();
    const air = `${a.name} (${body.airport})`;
    Object.assign(details, dir === 'dropoff' ? { from: dest, to: air, dir } : { from: air, to: dest, dir });
  } else {
    const c = countries[countryId];
    if (!c) bad();
    const city = str(body.city, 1, 80);
    if (!c.cities.includes(city)) bad();
    details.city = city;
    if (svc === 'tour') {
      hours = int(body.hours, 1, 24);
      if (!tourHours(cfg).includes(hours)) bad();
      details.hours = hours;
    } else {
      Object.assign(details, { from: str(body.pickup, 3, 200), to: str(body.dropoff, 3, 200), pickup: body.pickup.trim(), dropoff: body.dropoff.trim() });
    }
  }
  const country = countries[countryId];
  if (!country) bad();
  details.country = country.name;
  details.onsiteCur = country.cur;

  const c = body.contact ?? {};
  const contact: Contact = {
    name: str(c.name, 2, 100),
    email: str(c.email, 3, 200).toLowerCase(),
    email2: typeof c.email2 === 'string' ? c.email2.trim().slice(0, 200) : '',
    flight: svc === 'airport' ? str(c.flight, 3, 10).toUpperCase() : '',
    messenger: Array.isArray(c.messenger) ? c.messenger.filter((m: string) => MESSENGERS.includes(m)).slice(0, 5) : [],
    phone: str(c.phone, 7, 40),
    hotel: svc === 'cab' ? '' : str(c.hotel, 5, 300),
    info: typeof c.info === 'string' ? c.info.trim().slice(0, 1000) : '',
  };
  if (!EMAIL.test(contact.email) || (contact.email2 && !EMAIL.test(contact.email2))) bad();
  if (svc === 'airport' && !/^[A-Z0-9]{2}\s?\d{1,4}[A-Z]?$/.test(contact.flight)) bad();
  if (!contact.messenger.length || contact.phone.replace(/\D/g, '').length < 7) bad();
  details.contact = contact;

  const method = String(body.pay);
  if (!catalog.payments.includes(method)) bad();
  const lang = catalog.langs.includes(body.lang) ? body.lang : 'en';

  const rules = (cfg.PRICES && Array.isArray(cfg.PRICES.rules)) ? cfg.PRICES.rules : [];
  const quoted = PR.priceFor(
    { svc, dir, country: countryId, airport: svc === 'airport' ? String(body.airport) : null, city: (details.city as string) ?? null, dest: (svc === 'airport' ? (dir === 'dropoff' ? details.from : details.to) : null) as string | null, hours: hours || null, vehicle: String(body.vehicle) },
    { rules, baseAud: v.price, baseOnsite: country.onsite, baseHours: 4 },
  );
  // automatic surcharges (peak season, night…) + extras the customer picked (child seat…)
  const selected: Record<string, number> = {};
  if (body.extras && typeof body.extras === 'object') {
    for (const [k, v] of Object.entries(body.extras)) if (/^[\w-]{1,40}$/.test(k)) selected[k] = Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
  }
  const total = PR.withExtras(quoted, {
    svc, dir, country: countryId, airport: svc === 'airport' ? String(body.airport) : null, city: (details.city as string) ?? null,
    dest: null, hours: hours || null, vehicle: String(body.vehicle), date, time,
  }, {
    extras: (cfg.PRICES && Array.isArray(cfg.PRICES.extras)) ? cfg.PRICES.extras : [],
    surcharges: (cfg.PRICES && Array.isArray(cfg.PRICES.surcharges)) ? cfg.PRICES.surcharges : [],
    selected, lang: 'en',
  });
  if (total.lines.length) details.extras = total.lines;
  const aud = Math.round(total.aud * 100) / 100;
  if (!(aud > 0) || aud > 100000) bad();
  const onsiteN = Math.max(0, Math.round(total.onsite));
  const onsite = `${country.cur} ${onsiteN.toLocaleString('en-US')}`;
  const points = Math.round(aud * catalog.points.rate * catalog.points.displayMultiplier);
  details.pay = method;

  return { svc, dir, date, time, pax, bags, vehicleId: String(body.vehicle), vehicleName: v.name, method, lang, aud, onsite, points, countryId, details, contact };
}
