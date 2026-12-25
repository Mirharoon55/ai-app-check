// Stripe signs every message. Without the right signature nothing is marked as paid.
export default async function webhook(req, { db, stripe, env }) {
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(), req.headers.get('stripe-signature') ?? '', env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return Response.json({ error: 'Bad signature' }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const { metadata, amount_total } = event.data.object;
    const done = await db.one(
      'update invoices set paid = true where id = $1 and amount_cents = $2 returning id',
      [metadata.invoice_id, amount_total],
    );
    // Not 200: Stripe tries again, and the failure is visible in its dashboard.
    if (!done) return Response.json({ error: 'No invoice with this number and amount' }, { status: 422 });
  }
  return Response.json({ received: true });
}
