#!/usr/bin/env node
/* =========================================================================
   Regenerates supabase/functions/_shared/catalog.json from js/data.js and the
   translation sources.

   The payment function must never trust a price sent by the browser, so it
   recomputes every amount from this catalog (+ the admin overrides stored in
   site_config). Run this after editing vehicles, countries, airports or
   on-site amounts in js/data.js, then redeploy the functions:

     node scripts/build-catalog.js && supabase functions deploy
   ========================================================================= */
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sandbox = {};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(read('js/data.js'), sandbox, { filename: 'data.js' });
vm.runInContext(read('js/i18n.js'), sandbox, { filename: 'i18n.js' });
vm.runInContext(read('js/content-i18n.js'), sandbox, { filename: 'content-i18n.js' });
vm.runInContext(read('js/email-defaults.js'), sandbox, { filename: 'email-defaults.js' });
const D = sandbox.SITE_DATA;
const I18N = sandbox.I18N;
const LANGS = sandbox.LANGS.map(([c]) => c);

const vehicles = {};
D.vehicles.forEach((v) => { vehicles[v.id] = { name: v.name, price: v.price, pax: v.pax, bags: v.bags }; });

const countries = {};
const airports = {};
D.countries.forEach((c) => {
  const list = c.airports.map((a) => (Array.isArray(a) ? { code: a[0], name: a[1], city: a[2] } : a));
  const cities = [...new Set([...list.map((a) => a.city), ...(c.extraCities || [])])];
  countries[c.id] = { name: c.name, cur: c.cur, onsite: c.onsite, cities };
  list.forEach((a) => { airports[a.code] = { name: a.name, city: a.city, country: c.id }; });
});

const pick = (key) => Object.fromEntries(LANGS.map((l) => [l, (I18N[l] && I18N[l][key]) || I18N.en[key]]));
const labels = {
  service: { airport: pick('airport'), tour: pick('tour'), cab: pick('cab') },
  vehicle: Object.fromEntries(D.vehicles.map((v) => [v.id, pick(`vehicle_${v.id}_name`)])),
};

const out = {
  generated: 'scripts/build-catalog.js – do not edit by hand',
  langs: LANGS,
  payments: D.payments,
  paymentMethodsEnabled: D.paymentMethodsEnabled,
  tourHours: D.tourHours,
  points: D.points,
  company: { name: D.company.name, email: D.company.email, staffEmail: D.company.staffEmail },
  chatUrl: D.messengers.whatsapp.url,
  vehicles,
  countries,
  airports,
  labels,
  emailDefaults: sandbox.EMAIL_DEFAULTS,
};
fs.copyFileSync(path.join(ROOT, 'js/price-rules.js'), path.join(ROOT, 'supabase/functions/_shared/price-rules.js'));
const file = path.join(ROOT, 'supabase/functions/_shared/catalog.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(`Wrote ${path.relative(ROOT, file)} – ${Object.keys(vehicles).length} vehicles, ${Object.keys(countries).length} countries, ${Object.keys(airports).length} airports`);
