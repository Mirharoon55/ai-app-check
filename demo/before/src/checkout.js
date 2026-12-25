import { supabase } from './supabase.js';

export async function pay(booking, service) {
  try {
    const { data } = await supabase.functions.invoke('checkout', {
      body: { bookingId: booking.id, amount: service.price_cents },
    });
    window.location = data.url;
  } catch (e) {}
}
