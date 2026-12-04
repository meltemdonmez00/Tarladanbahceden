-- TarladanBahçeden: Supabase SQL Editor'de bu dosyanın tamamını bir kerede çalıştırın.

-- 1) İlanlar tablosu
create table if not exists public.tb_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  category text not null,
  description text check (char_length(description) <= 1000),
  price numeric(10,2) check (price >= 0),
  unit text,
  province text not null,
  district text check (char_length(district) <= 60),
  seller_name text not null check (char_length(seller_name) between 2 and 60),
  phone text not null check (phone ~ '^90[0-9]{10}$'),
  image_url text,
  images text[] not null default '{}',
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  address text check (char_length(address) <= 120),
  status text not null default 'active' check (status in ('active', 'hidden')),
  created_at timestamptz not null default now()
);

-- Önceki sürümden güncelliyorsanız çok fotoğraf sütunu:
alter table public.tb_listings add column if not exists images text[] not null default '{}';

alter table public.tb_listings add column if not exists lat double precision check (lat between -90 and 90);
alter table public.tb_listings add column if not exists lng double precision check (lng between -180 and 180);

alter table public.tb_listings add column if not exists address text check (char_length(address) <= 120);

create index if not exists tb_listings_created_idx on public.tb_listings (created_at desc);
create index if not exists tb_listings_province_idx on public.tb_listings (province);
create index if not exists tb_listings_user_idx on public.tb_listings (user_id);

-- 1b) Yöneticiler: e-posta adresi bu tabloda olan kişi yöneticidir.
-- Tabloya API'den kimse erişemez; yalnızca aşağıdaki tb_is_admin() fonksiyonu okur.
create table if not exists public.tb_admins (email text primary key);
alter table public.tb_admins enable row level security;

create or replace function public.tb_is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.tb_admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
grant execute on function public.tb_is_admin() to anon, authenticated;

-- Şikâyetler
create table if not exists public.tb_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.tb_listings(id) on delete cascade,
  reporter_id uuid default auth.uid() references auth.users(id) on delete set null,
  reason text not null check (char_length(reason) between 2 and 80),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists tb_reports_created_idx on public.tb_reports (created_at desc);
alter table public.tb_reports enable row level security;

drop policy if exists "Üye şikâyet gönderir" on public.tb_reports;
create policy "Üye şikâyet gönderir"
  on public.tb_reports for insert
  to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "Yönetici şikâyetleri görür" on public.tb_reports;
create policy "Yönetici şikâyetleri görür"
  on public.tb_reports for select
  to authenticated
  using (public.tb_is_admin());

drop policy if exists "Yönetici şikâyeti siler" on public.tb_reports;
create policy "Yönetici şikâyeti siler"
  on public.tb_reports for delete
  to authenticated
  using (public.tb_is_admin());

-- 2) Satır güvenliği (RLS)
alter table public.tb_listings enable row level security;

drop policy if exists "Herkes yayındaki ilanları görür" on public.tb_listings;
create policy "Herkes yayındaki ilanları görür"
  on public.tb_listings for select
  using (status = 'active' or auth.uid() = user_id or public.tb_is_admin());

drop policy if exists "Üye kendi adına ilan ekler" on public.tb_listings;
create policy "Üye kendi adına ilan ekler"
  on public.tb_listings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Üye kendi ilanını günceller" on public.tb_listings;
create policy "Üye kendi ilanını günceller"
  on public.tb_listings for update
  to authenticated
  using (auth.uid() = user_id or public.tb_is_admin())
  with check (auth.uid() = user_id or public.tb_is_admin());

drop policy if exists "Üye kendi ilanını siler" on public.tb_listings;
create policy "Üye kendi ilanını siler"
  on public.tb_listings for delete
  to authenticated
  using (auth.uid() = user_id or public.tb_is_admin());

-- Yönetici bir ilanı kaldırdıysa sahibi onu tekrar yayına alamaz
create or replace function public.tb_protect_listing_status()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status and not public.tb_is_admin() then
    raise exception 'Bu ilanın durumunu yalnızca yönetici değiştirebilir.';
  end if;
  return new;
end;
$$;

drop trigger if exists tb_listings_protect_status on public.tb_listings;
create trigger tb_listings_protect_status
  before update on public.tb_listings
  for each row execute function public.tb_protect_listing_status();

-- 3) Kötüye kullanım sınırı: kullanıcı başına en fazla 10 ilan
create or replace function public.tb_limit_listings_per_user()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.tb_listings where user_id = new.user_id) >= 10 then
    raise exception 'En fazla 10 ilan verebilirsiniz.';
  end if;
  return new;
end;
$$;

drop trigger if exists tb_listings_limit on public.tb_listings;
create trigger tb_listings_limit
  before insert on public.tb_listings
  for each row execute function public.tb_limit_listings_per_user();

-- 4) Fotoğraf depolama
insert into storage.buckets (id, name, public)
values ('ilan-foto', 'ilan-foto', true)
on conflict (id) do nothing;

drop policy if exists "TB Fotoğraflar herkese açık" on storage.objects;
create policy "TB Fotoğraflar herkese açık"
  on storage.objects for select
  using (bucket_id = 'ilan-foto');

drop policy if exists "TB Üye kendi klasörüne yükler" on storage.objects;
create policy "TB Üye kendi klasörüne yükler"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'ilan-foto' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "TB Üye kendi fotoğrafını siler" on storage.objects;
create policy "TB Üye kendi fotoğrafını siler"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'ilan-foto' and ((storage.foldername(name))[1] = auth.uid()::text or public.tb_is_admin()));

-- 5) Yönetici hesabınızı ekleyin (kendi e-posta adresinizi yazıp ayrıca çalıştırın):
-- insert into public.tb_admins (email) values ('sizin-epostaniz@gmail.com');

-- 6) Tablo izinleri (Supabase yeni projelerde tablolara otomatik izin vermez)
grant usage on schema public to anon, authenticated;
grant select on public.tb_listings to anon, authenticated;
grant insert, update, delete on public.tb_listings to authenticated;
grant select, insert, delete on public.tb_reports to authenticated;
