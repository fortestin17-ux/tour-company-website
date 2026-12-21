// Customer emails: admin-editable templates (admin → Emails) rendered in the customer's
// language, sent through Resend. Secrets: RESEND_API_KEY, EMAIL_FROM (e.g. "Sample Tours <booking@example.com>").
import catalog from './catalog.json' with { type: 'json' };
import type { SiteConfig } from './db.ts';

export type EmailType = 'pending' | 'confirmation';
// deno-lint-ignore no-explicit-any
export type BookingRow = Record<string, any>;

const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
const INTL: Record<string, string> = { en: 'en-AU', ko: 'ko-KR', vi: 'vi-VN', ja: 'ja-JP', zh: 'zh-CN', yue: 'zh-HK', th: 'th-TH-u-ca-gregory', id: 'id-ID', ms: 'ms-MY', pt: 'pt-BR', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ar: 'ar-u-nu-latn' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function vars(b: BookingRow, cfg: SiteConfig): Record<string, string> {
  const lang = b.lang in INTL ? b.lang : 'en';
  const loc = INTL[lang];
  const d = b.details ?? {};
  const [y, m, day] = String(b.service_date).split('-').map(Number);
  const [hh, mm] = String(b.service_time).split(':').map(Number);
  const labels = catalog.labels as { service: Record<string, Record<string, string>>; vehicle: Record<string, Record<string, string>> };
  return {
    name: d.contact?.name ?? '',
    booking_no: b.booking_no ?? '',
    service: labels.service[b.svc]?.[lang] ?? b.svc,
    date: new Intl.DateTimeFormat(loc, { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(y, m - 1, day)),
    time: new Intl.DateTimeFormat(loc, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, hh, mm)),
    from: d.from ?? d.city ?? '',
    to: d.to ?? (d.hours ? `${d.hours}h` : ''),
    vehicle: labels.vehicle[b.vehicle_id]?.[lang] ?? b.vehicle_name,
    extras: (Array.isArray(d.extras) ? d.extras : []).map((l: { name: string; qty: number; aud: number; onsite: number; percent: number | null }) =>
      `${l.name}${l.qty > 1 ? ' × ' + l.qty : ''}${l.percent ? ` (+${l.percent}%)` : ''}: ${[l.aud ? 'AUD ' + l.aud : '', l.onsite ? (d.onsiteCur || '') + ' ' + l.onsite : ''].filter(Boolean).join(' + ')}`).join('\n'),
    pax: String(b.pax),
    bags: String(b.bags),
    amount: `AUD ${Number(b.amount_aud).toFixed(2)}`,
    onsite: b.onsite_text,
    points: `${Number(b.points || 0).toLocaleString('en-US')} P`,
    company_email: cfg.SETTINGS_OVERRIDES?.company?.email || catalog.company.email,
    chat_url: cfg.SETTINGS_OVERRIDES?.messengers?.whatsapp?.url || catalog.chatUrl,
    site_url: SITE_URL,
  };
}

export function render(type: EmailType, b: BookingRow, cfg: SiteConfig) {
  // the customer's booking language first: admin's text → built-in text → English
  const t = cfg.EMAIL_TEMPLATES?.[type] ?? {};
  const defs = (catalog.emailDefaults as Record<EmailType, Record<string, { subject: string; body: string }>>)[type];
  const tpl = t[b.lang] ?? defs[b.lang] ?? t.en ?? defs.en;
  const v = vars(b, cfg);
  const fill = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (k in v ? v[k] : all));
  const body = v.extras ? tpl.body : tpl.body.replace(/\n?[ \t]*\{\{\s*extras\s*\}\}[ \t]*/g, '');
  const subject = fill(tpl.subject);
  const text = fill(body);
  const dir = b.lang === 'ar' ? 'rtl' : 'ltr';
  const html = `<!doctype html><html lang="${esc(b.lang)}" dir="${dir}"><body style="margin:0;background:#f6f2ea;font-family:Arial,Helvetica,sans-serif;color:#1a1d26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f2ea;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#14254d;padding:20px;text-align:center"><img src="${SITE_URL}/assets/img/logo.png" width="72" height="72" alt="Sample Tours" style="border-radius:50%"></td></tr>
<tr><td style="padding:26px 24px;font-size:15px;line-height:1.65;white-space:normal">${esc(text).replace(/\n/g, '<br>')}</td></tr>
<tr><td style="padding:0 24px 26px" align="center"><a href="${SITE_URL}/#/cart" style="display:inline-block;background:#237a52;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">${esc(v.booking_no || 'Sample Tours')}</a></td></tr>
<tr><td style="padding:16px 24px;background:#f6f2ea;font-size:12px;color:#5a6170;text-align:center">Sample Tours · ${esc(v.company_email)} · LUV the Way You Travel</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export async function sendEmail(msg: { to: string[]; subject: string; html: string; text: string; replyTo?: string }, secrets?: Record<string, string | undefined>) {
  const key = secrets?.resend_api_key ?? Deno.env.get('RESEND_API_KEY');
  const from = secrets?.email_from ?? Deno.env.get('EMAIL_FROM');
  if (!key || !from) throw new Error('RESEND_API_KEY / EMAIL_FROM not set');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, reply_to: msg.replyTo }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
