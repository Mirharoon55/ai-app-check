-- Dog grooming bookings
create table profiles (
  id uuid primary key references auth.users(id),
  full_name text,
  phone text,
  role text default 'customer'
);

create table services (
  id serial primary key,
  name text,
  price_cents int
);

create table bookings (
  id serial primary key,
  customer_id uuid references profiles(id),
  service_id int references services(id),
  starts_at timestamptz,
  note text,
  status text default 'booked'
);

create table invoices (
  id serial primary key,
  booking_id int references bookings(id),
  customer_id uuid references profiles(id),
  amount_cents int,
  paid boolean default false
);

alter table profiles enable row level security;
create policy "Users can view their profile" on profiles for select using (auth.uid() = id);
create policy "Users can update their profile" on profiles for update using (auth.uid() = id);

alter table bookings enable row level security;
create policy "Enable all access for signed in users" on bookings for all to authenticated using (true) with check (true);

alter table services enable row level security;
create policy "Anyone can see services" on services for select using (true);

-- for the admin page
create view customer_overview as
  select p.id, p.full_name, p.phone, count(b.id) as bookings
  from profiles p left join bookings b on b.customer_id = p.id
  group by p.id;

create function cancel_booking(booking int) returns void
language sql security definer as $$
  update bookings set status = 'cancelled' where id = booking;
$$;
