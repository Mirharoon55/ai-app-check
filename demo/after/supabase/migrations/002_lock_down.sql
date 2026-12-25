-- The first migration already ran on the live database, so the repair is a new one.

-- 1. Take back what every visitor got by default, then hand out only what the app uses.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

grant select on services to anon, authenticated;
grant select on profiles, bookings, invoices to authenticated;
grant update (full_name, phone) on profiles to authenticated;          -- not "role"
grant insert (service_id, starts_at, note) on bookings to authenticated; -- owner, status and id are set here

-- 2. Who is staff? Asked in one place. It reads "profiles" without its own policies, so it cannot loop.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- 3. Every table is locked, and every policy says whose rows.
drop policy "Users can view their profile" on profiles;
drop policy "Users can update their profile" on profiles;
create policy "Own profile, or staff" on profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "Change own profile" on profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy "Enable all access for signed in users" on bookings;
alter table bookings alter column customer_id set default auth.uid();
create policy "Own bookings, or staff" on bookings for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.is_admin()));
create policy "Book for myself" on bookings for insert to authenticated
  with check (customer_id = (select auth.uid()));

alter table invoices enable row level security;
create policy "Own invoices, or staff" on invoices for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.is_admin()));

-- 4. The view now follows the rules of the person who asks.
alter view customer_overview set (security_invoker = true);
grant select on customer_overview to authenticated;

-- 5. Cancelling: only your own booking, unless you are staff.
create or replace function cancel_booking(booking int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set status = 'cancelled'
  where id = booking and (customer_id = (select auth.uid()) or private.is_admin());
  if not found then raise exception 'Booking not found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function cancel_booking(int) from public, anon;
grant execute on function cancel_booking(int) to authenticated;

-- 6. The database refuses what the screens should never send.
alter table services alter column price_cents set not null, add check (price_cents > 0);
alter table bookings alter column customer_id set not null, alter column service_id set not null,
  alter column starts_at set not null, alter column status set not null,
  add check (status in ('booked', 'done', 'cancelled')), add check (length(note) <= 1000);
alter table invoices alter column booking_id set not null, alter column customer_id set not null,
  alter column amount_cents set not null, alter column paid set not null, add check (amount_cents > 0);
create unique index one_booking_per_time on bookings (starts_at) where status <> 'cancelled';
create unique index one_invoice_per_booking on invoices (booking_id);

-- 7. Lookups by owner stay fast when the tables grow.
create index on bookings (customer_id);
create index on bookings (service_id);
create index on invoices (customer_id);
