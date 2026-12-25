// One small salon, the same for both versions of the app: two customers, one owner, two services.
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';
import { openProject } from '../check/project.mjs';

export const ANNA = '00000000-0000-4000-8000-00000000000a';
export const BEN = '00000000-0000-4000-8000-00000000000b';
export const OWNER = '00000000-0000-4000-8000-00000000000c';
const STRIPE_WEBHOOK_SECRET = ['whsec', 'only', 'for', 'this', 'demo'].join('_');

export async function openSalon(version) {
  const project = await openProject(fileURLToPath(new URL(`../demo/${version}`, import.meta.url)));
  if (project.notLoaded.length) throw new Error(`Migration failed: ${JSON.stringify(project.notLoaded)}`);
  // Puts the salon back to its first day, so that no step sees what another one did.
  const reset = () => project.pg.exec(`
    truncate auth.users, profiles, services, bookings, invoices restart identity cascade;
    insert into auth.users (id, email) values
      ('${ANNA}', 'anna@example.com'), ('${BEN}', 'ben@example.com'), ('${OWNER}', 'owner@example.com');
    insert into profiles (id, full_name, phone, role) values
      ('${ANNA}', 'Anna', '555-0101', 'customer'), ('${BEN}', 'Ben', '555-0102', 'customer'),
      ('${OWNER}', 'Olga', '555-0100', 'admin');
    insert into services (name, price_cents) values ('Wash and cut', 6500), ('Nails', 1500);
    insert into bookings (customer_id, service_id, starts_at, note) values
      ('${ANNA}', 1, '2027-02-01 09:00+00', 'Bella is afraid of the dryer'),
      ('${BEN}', 2, '2027-02-01 10:00+00', 'Rex');
    insert into invoices (booking_id, customer_id, amount_cents) values (1, '${ANNA}', 6500);`);

  const stripe = new Stripe(['sk', 'test', 'demo'].join('_'));
  const paymentPages = [];
  const db = { query: project.server, one: async (sql, params) => (await project.server(sql, params))[0] };
  const context = (user) => ({
    db, user, stripe, env: { STRIPE_WEBHOOK_SECRET },
    payments: { createSession: async (session) => { paymentPages.push(session); return { url: 'https://pay.example/1' }; } },
  });
  const call = async (name, body, { user = null, headers = {} } = {}) => {
    const { default: run } = await import(`../demo/${version}/supabase/functions/${name}.js`);
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return run(new Request('https://salon.example', { method: 'POST', body: text, headers }), context(user));
  };

  return {
    ...project, paymentPages,
    reset: async () => { paymentPages.length = 0; await reset(); },
    checkout: (body, userId) => call('checkout', body, { user: userId ? { id: userId } : null }),
    // What Stripe itself sends, or what a stranger sends when "signed" is false.
    paidMessage: (invoiceId, amount, signed) => {
      const text = JSON.stringify({ id: 'evt_1', object: 'event', type: 'checkout.session.completed',
        data: { object: { metadata: { invoice_id: String(invoiceId) }, amount_total: amount } } });
      const signature = signed ? stripe.webhooks.generateTestHeaderString({ payload: text, secret: STRIPE_WEBHOOK_SECRET }) : 't=1,v1=00';
      return call('stripe-webhook', text, { headers: { 'stripe-signature': signature } });
    },
  };
}

// The rows, or none when the database refuses.
export async function attempt(action) {
  try { return await action(); } catch (error) { return Object.assign([], { refused: error.message }); }
}
