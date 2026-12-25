export default async function webhook(req, { db }) {
  const event = await req.json();
  if (event.type === 'checkout.session.completed') {
    await db.query('update invoices set paid = true where id = $1', [event.data.object.metadata.invoice_id]);
  }
  return Response.json({ received: true });
}
