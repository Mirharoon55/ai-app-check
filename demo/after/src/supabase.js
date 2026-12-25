import { createClient } from '@supabase/supabase-js';

// The only key in the browser is the public one. Staff see more because the database knows they are staff.
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
