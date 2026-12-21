// What happens after a payment provider confirms payment, shared by every provider's webhook.
import { admin, loadConfig, type SiteConfig } from './db.ts';
import { render, sendEmail, type BookingRow, type EmailType } from './email.ts';
import catalog from './catalog.json' with { type: 'json' };
import { loadSecrets } from './secrets.ts';

/** Number the booking, set its status from admin → Emails, email the customer once, notify the company. */
export async function finalizePaidBooking(bookingId: string, paymentRef: string) {
  const cfg = await loadConfig();
  const type: EmailType = cfg.EMAIL_TEMPLATES?.auto === 'confirmation' ? 'confirmation' : 'pending';
  const { data: b, error } = await admin.rpc('tour_finalize_booking', {
    p_id: bookingId, p_status: type === 'confirmation' ? 'confirmed' : 'pending', p_payment: paymentRef,
  });
  if (error) throw error;
  if (!b || !b.id) return null;
  // claim the "send" so provider retries never email twice
  const { data: claimed } = await admin.from('tour_bookings').update({ email_sent_at: new Date().toISOString(), email_type: type })
    .eq('id', b.id).is('email_sent_at', null).select('id');
  if (claimed && claimed.length) {
    try {
      await sendBookingEmail(b, type, cfg, false);
    } catch (err) {
      console.error('customer email failed', err);
      await admin.from('tour_bookings').update({ email_sent_at: null, email_type: null }).eq('id', b.id);
    }
    await notifyCompany(b, cfg).catch((err) => console.error('company email failed', err));
  }
  return b;
}

export async function sendBookingEmail(b: BookingRow, type: EmailType, cfg?: SiteConfig, mark = true) {
  const conf = cfg ?? await loadConfig();
  const m = render(type, b, conf);
  const to = [b.email, b.details?.contact?.email2].filter(Boolean);
  await sendEmail({ to, ...m, replyTo: conf.SETTINGS_OVERRIDES?.company?.staffEmail || catalog.company.staffEmail }, await loadSecrets());
  if (mark) await admin.from('tour_bookings').update({ email_sent_at: new Date().toISOString(), email_type: type }).eq('id', b.id);
}

async function notifyCompany(b: BookingRow, cfg: SiteConfig) {
  const to = cfg.SETTINGS_OVERRIDES?.company?.email || catalog.company.email;
  const d = b.details ?? {};
  const c = d.contact ?? {};
  const lines = [
    `New booking ${b.booking_no} (${b.status})`, '',
    `Service: ${b.svc}`, `Date: ${b.service_date} ${String(b.service_time).slice(0, 5)}`,
    `From: ${d.from ?? d.city ?? ''}`, `To: ${d.to ?? (d.hours ? d.hours + 'h' : '')}`, `Country: ${d.country ?? ''}`,
    `Vehicle: ${b.vehicle_name} · ${b.pax} pax · ${b.bags} bags`,
    `Paid: AUD ${Number(b.amount_aud).toFixed(2)} (${b.pay_method}) · Pay to driver: ${b.onsite_text}`, '',
    `Customer: ${c.name} · ${b.email}${c.email2 ? ', ' + c.email2 : ''} · ${c.phone}`,
    `Messenger: ${(c.messenger ?? []).join(', ')}${c.flight ? ' · Flight ' + c.flight : ''}`,
    `Hotel/address: ${c.hotel || '-'}`, `Notes: ${c.info || '-'}`, `Language: ${b.lang}`,
  ];
  const text = lines.join('\n');
  await sendEmail({ to: [to], subject: `[Sample] New booking ${b.booking_no}`, text, html: `<pre style="font:14px/1.5 monospace">${text.replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]!))}</pre>` }, await loadSecrets());
}
