import { test } from 'node:test';
import assert from 'node:assert/strict';
import checkout from '../supabase/functions/checkout.js';
import webhook from '../supabase/functions/stripe-webhook.js';

const post = (body) => new Request('https://salon.example', { method: 'POST', body: JSON.stringify(body) });
const untouched = { one: async () => { throw new Error('the database must not be asked'); } };

test('checkout asks a visitor to sign in', async () => {
  assert.equal((await checkout(post({ bookingId: 1 }), { db: untouched, user: null })).status, 401);
});

test('checkout refuses a booking number that is not a number', async () => {
  assert.equal((await checkout(post({ bookingId: 'one' }), { db: untouched, user: { id: 'u' } })).status, 400);
});

test('checkout takes the price from the database, not from the request', async () => {
  const answers = [{ id: 1, price_cents: 6500 }, { id: 7, amount_cents: 6500, paid: false }];
  const asked = [];
  const answer = await checkout(post({ bookingId: 1, amount: 1 }), {
    db: { one: async () => answers.shift() },
    user: { id: 'u' },
    payments: { createSession: async (session) => { asked.push(session); return { url: 'https://pay.example' }; } },
  });
  assert.equal(answer.status, 200);
  assert.deepEqual(asked, [{ amount: 6500, invoiceId: 7 }]);
});

test('the webhook changes nothing without a good signature', async () => {
  const stripe = { webhooks: { constructEventAsync: async () => { throw new Error('bad signature'); } } };
  assert.equal((await webhook(post({ type: 'checkout.session.completed' }), { db: untouched, stripe, env: {} })).status, 400);
});
