import { supabase } from './supabase.js';

export async function pay(booking) {
  const { data, error } = await supabase.functions.invoke('checkout', { body: { bookingId: booking.id } });
  if (error) throw new Error('The payment page could not be opened. You have not been charged.', { cause: error });
  window.location = data.url;
}
