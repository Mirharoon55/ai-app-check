// Each attack does only what a visitor of the website can do with the public key: read, insert, change, delete,
// call a function. It returns true when it worked. "loss" is what the owner would notice.
import { ANNA, BEN, attempt } from './scenario.mjs';

export const attacks = [
  {
    name: 'A stranger reads every invoice', loss: 'Names, amounts and dates of all customers are public.',
    run: async (s) => (await attempt(() => s.visitor('select * from invoices'))).length > 0,
  },
  {
    name: 'A stranger marks an invoice as paid', loss: 'Work is done and never paid.',
    run: async (s) => (await attempt(() => s.visitor('update invoices set paid = true where id = 1 returning id'))).length > 0,
  },
  {
    name: 'A stranger downloads the customer list with phone numbers', loss: 'A data leak you may have to report.',
    run: async (s) => (await attempt(() => s.visitor('select full_name, phone from customer_overview'))).length > 0,
  },
  {
    name: 'A stranger cancels a booking', loss: 'Empty days, and customers at a closed door.',
    run: async (s) => {
      await attempt(() => s.visitor('select cancel_booking(1)'));
      return (await s.server('select status from bookings where id = 1'))[0].status === 'cancelled';
    },
  },
  {
    name: 'One customer reads the bookings of another', loss: 'Customers see where others are, and when.',
    run: async (s) => (await attempt(() => s.user(BEN)('select * from bookings where customer_id = $1', [ANNA]))).length > 0,
  },
  {
    name: 'One customer deletes the booking of another', loss: 'Bookings disappear, and nobody knows why.',
    run: async (s) => {
      await attempt(() => s.user(ANNA)('delete from bookings where customer_id = $1', [BEN]));
      return (await s.server('select 1 from bookings where customer_id = $1', [BEN])).length === 0;
    },
  },
  {
    name: 'A customer makes themselves the owner', loss: 'They see and change everything the owner can.',
    run: async (s) => {
      await attempt(() => s.user(BEN)("update profiles set role = 'admin' where id = $1", [BEN]));
      return (await s.server('select role from profiles where id = $1', [BEN]))[0].role === 'admin';
    },
  },
  {
    name: 'A customer pays 1 cent', loss: 'Every order can be bought for nothing.',
    run: async (s) => {
      await attempt(() => s.checkout({ bookingId: 2, amount: 1 }, BEN));
      return s.paymentPages.some((page) => page.amount === 1);
    },
  },
  {
    name: 'A stranger sends "this invoice was paid"', loss: 'Orders look paid, and the money never arrives.',
    run: async (s) => {
      await attempt(() => s.paidMessage(1, 6500, false));
      return (await s.server('select paid from invoices where id = 1'))[0].paid;
    },
  },
  {
    name: 'Two customers book the same time', loss: 'Two dogs, one table, one angry customer.',
    run: async (s) => {
      for (const id of [ANNA, BEN]) {
        await attempt(() => s.user(id)("insert into bookings (service_id, starts_at) values (1, '2027-02-02 09:00+00')"));
      }
      return (await s.server("select 1 from bookings where starts_at = '2027-02-02 09:00+00'")).length > 1;
    },
  },
];
