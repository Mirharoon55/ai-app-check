// POST { bookingId, amount }
export default async function checkout(req, { db, user, payments }) {
  const { bookingId, amount } = await req.json();
  const invoice = await db.one(
    'insert into invoices (booking_id, customer_id, amount_cents) values ($1, $2, $3) returning id',
    [bookingId, user?.id ?? null, amount],
  );
  const session = await payments.createSession({ amount, invoiceId: invoice.id });
  return Response.json({ url: session.url });
}
