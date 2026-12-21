// POST { id, action: 'confirm' | 'resend' | 'cancel' }  – admin, or staff with the Bookings tab.
import { handle, json, PublicError } from '../_shared/http.ts';
import { admin, requireTab } from '../_shared/db.ts';
import { sendBookingEmail } from '../_shared/bookings.ts';

Deno.serve(handle(async (req) => {
  await requireTab(req, 'bookings');
  const { id, action } = await req.json().catch(() => ({}));
  if (typeof id !== 'string' || !['confirm', 'resend', 'cancel'].includes(action)) throw new PublicError('bad_request');
  const { data: b, error } = await admin.from('tour_bookings').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!b || !b.booking_no) throw new PublicError('not_found', 404);

  if (action === 'confirm') {
    if (b.status !== 'pending') throw new PublicError('not_pending');
    const { data: upd, error: e2 } = await admin.from('tour_bookings').update({ status: 'confirmed' }).eq('id', id).select('*').single();
    if (e2) throw e2;
    await sendBookingEmail(upd, 'confirmation');
  } else if (action === 'resend') {
    await sendBookingEmail(b, b.status === 'confirmed' ? 'confirmation' : 'pending');
  } else {
    await admin.from('tour_bookings').update({ status: 'cancelled' }).eq('id', id);
  }
  return json({ ok: true });
}));
