// A repair that locks the customers out is no repair. The same everyday steps must work in both versions.
import { ANNA, BEN, OWNER } from './scenario.mjs';

export const normalUse = [
  { name: 'A visitor sees the price list', run: async (s) => (await s.visitor('select * from services')).length === 2 },
  {
    name: 'A customer books a time and sees it',
    run: async (s) => {
      // The page sends the customer in the first version; after the repair the database fills it in.
      const owner = s.files.length > 1 ? '' : ', customer_id';
      const value = owner && `, '${BEN}'`;
      await s.user(BEN)(`insert into bookings (service_id, starts_at${owner}) values (1, '2027-02-03 09:00+00'${value})`);
      return (await s.user(BEN)('select * from bookings where customer_id = $1', [BEN])).length === 2;
    },
  },
  {
    name: 'A customer changes their phone number',
    run: async (s) => (await s.user(BEN)("update profiles set phone = '555-0199' where id = $1 returning phone", [BEN]))[0]?.phone === '555-0199',
  },
  {
    name: 'A customer cancels their own booking',
    run: async (s) => {
      await s.user(ANNA)('select cancel_booking(1)');
      return (await s.server('select status from bookings where id = 1'))[0].status === 'cancelled';
    },
  },
  {
    name: 'A customer pays the right price',
    run: async (s) => {
      const answer = await s.checkout({ bookingId: 2, amount: 1500 }, BEN);
      return answer.status === 200 && s.paymentPages[0].amount === 1500;
    },
  },
  {
    name: 'A real message from Stripe marks the invoice as paid',
    run: async (s) => {
      const answer = await s.paidMessage(1, 6500, true);
      return answer.status === 200 && (await s.server('select paid from invoices where id = 1'))[0].paid;
    },
  },
  { name: 'The owner sees all bookings', run: async (s) => (await s.user(OWNER)('select * from bookings')).length === 2 },
  { name: 'The owner sees all customers', run: async (s) => (await s.user(OWNER)('select * from customer_overview')).length === 3 },
];
