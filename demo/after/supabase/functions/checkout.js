// POST { bookingId }. The price comes from the database, never from the browser.
export default async function checkout(req, { db, user, payments }) {
  if (!user) return Response.json({ error: 'Please sign in' }, { status: 401 });

  const { bookingId } = await req.json().catch(() => ({}));
  if (!Number.isInteger(bookingId)) return Response.json({ error: 'bookingId must be a whole number' }, { status: 400 });

  const booking = await db.one(
    `select b.id, s.price_cents from bookings b join services s on s.id = b.service_id
     where b.id = $1 and b.customer_id = $2 and b.status = 'booked'`,
    [bookingId, user.id],
  );
  if (!booking) return Response.json({ error: 'Booking not found' }, { status: 404 });

  // A second click finds the same invoice instead of making another one.
  const invoice = await db.one(
    `insert into invoices (booking_id, customer_id, amount_cents) values ($1, $2, $3)
     on conflict (booking_id) do update set booking_id = excluded.booking_id
     returning id, amount_cents, paid`,
    [booking.id, user.id, booking.price_cents],
  );
  if (invoice.paid) return Response.json({ error: 'Already paid' }, { status: 409 });

  const session = await payments.createSession({ amount: invoice.amount_cents, invoiceId: invoice.id });
  return Response.json({ url: session.url });
}
