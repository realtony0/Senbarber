-- ============================================================
-- 221 SEN BARBER — SCHÉMA DE BASE (comptes clients, réservations, personnel)
-- À exécuter dans Supabase > SQL Editor, AVANT gestion.sql. Relançable sans risque.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ===== TABLES =====
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text unique not null,
  pin_hash text not null,
  created_at timestamptz default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete cascade,
  client_name text,
  client_phone text,
  barber text,
  service text,
  bdate date,
  btime text,
  note text,
  status text default 'En attente',
  created_at timestamptz default now()
);

create table if not exists public.staff (
  name text primary key,
  role text not null,
  pass_hash text not null
);

create table if not exists public.staff_sessions (
  token uuid primary key default gen_random_uuid(),
  name text references public.staff(name),
  role text,
  created_at timestamptz default now()
);

-- Bloque tout accès direct : seules les fonctions RPC (security definer) agissent
alter table public.clients enable row level security;
alter table public.bookings enable row level security;
alter table public.staff enable row level security;
alter table public.staff_sessions enable row level security;

-- Les comptes du personnel (table staff) se créent à part, avec leurs mots de passe :
--   insert into staff(name, role, pass_hash) values ('Bocar','barber', crypt('MOT_DE_PASSE', gen_salt('bf')));

-- ===== FONCTIONS CLIENT =====
create or replace function public.register_client(p_name text, p_phone text, p_pin text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_name text;
begin
  p_phone := regexp_replace(p_phone, '\D', '', 'g');
  v_name := trim(p_name);
  if length(v_name) < 2 then raise exception 'Entrez votre nom complet.'; end if;
  if length(p_phone) < 7 then raise exception 'Numéro de téléphone invalide.'; end if;
  if p_pin !~ '^\d{6}$' then raise exception 'Le code PIN doit contenir 6 chiffres.'; end if;
  if exists(select 1 from clients where phone = p_phone) then
    raise exception 'Un compte existe déjà avec ce numéro. Connectez-vous.';
  end if;
  insert into clients(name, phone, pin_hash)
    values (v_name, p_phone, crypt(p_pin, gen_salt('bf')))
    returning id into v_id;
  return json_build_object('id', v_id, 'name', v_name, 'phone', p_phone);
end; $$;

create or replace function public.login_client(p_phone text, p_pin text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare r clients;
begin
  p_phone := regexp_replace(p_phone, '\D', '', 'g');
  select * into r from clients where phone = p_phone;
  if r.id is null then raise exception 'Aucun compte pour ce numéro. Créez un compte.'; end if;
  if r.pin_hash <> crypt(p_pin, r.pin_hash) then raise exception 'Code PIN incorrect.'; end if;
  return json_build_object('id', r.id, 'name', r.name, 'phone', r.phone);
end; $$;

create or replace function public.create_booking(p_client_id uuid, p_barber text, p_service text, p_date date, p_time text, p_note text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare r clients; v_id uuid;
begin
  select * into r from clients where id = p_client_id;
  if r.id is null then raise exception 'Client introuvable.'; end if;
  if p_service is null or p_date is null or p_time is null then raise exception 'Informations manquantes.'; end if;
  insert into bookings(client_id, client_name, client_phone, barber, service, bdate, btime, note)
    values (r.id, r.name, r.phone, coalesce(nullif(p_barber,''),'Peu importe'), p_service, p_date, p_time, coalesce(p_note,''))
    returning id into v_id;
  return json_build_object('id', v_id);
end; $$;

create or replace function public.get_client_bookings(p_client_id uuid)
returns json language sql security definer set search_path = public, extensions as $$
  select coalesce(json_agg(json_build_object(
    'id',id,'clientName',client_name,'clientPhone',client_phone,'barber',barber,
    'service',service,'date',bdate,'time',btime,'note',note,'status',status,'createdAt',created_at
  ) order by bdate desc, btime desc), '[]'::json)
  from bookings where client_id = p_client_id;
$$;

-- ===== FONCTIONS STAFF =====
create or replace function public.staff_login(p_name text, p_pass text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare s staff; v_token uuid;
begin
  select * into s from staff where name = p_name;
  if s.name is null then raise exception 'Compte introuvable.'; end if;
  if s.pass_hash <> crypt(p_pass, s.pass_hash) then raise exception 'Mot de passe incorrect.'; end if;
  delete from staff_sessions where created_at < now() - interval '30 days';
  insert into staff_sessions(name, role) values (s.name, s.role) returning token into v_token;
  return json_build_object('token', v_token, 'name', s.name, 'role', s.role);
end; $$;

create or replace function public.staff_bookings(p_token uuid)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; result json;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  select coalesce(json_agg(json_build_object(
    'id',id,'clientId',client_id,'clientName',client_name,'clientPhone',client_phone,'barber',barber,
    'service',service,'date',bdate,'time',btime,'note',note,'status',status,'createdAt',created_at
  ) order by created_at desc), '[]'::json)
  into result from bookings
  where ss.role = 'gerant' or barber = ss.name;
  return result;
end; $$;

create or replace function public.staff_clients(p_token uuid)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; result json;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  select coalesce(json_agg(json_build_object(
    'id',c.id,'name',c.name,'phone',c.phone,'createdAt',c.created_at
  ) order by c.created_at desc), '[]'::json)
  into result from clients c
  where ss.role = 'gerant'
     or c.id in (select distinct client_id from bookings where barber = ss.name);
  return result;
end; $$;

create or replace function public.set_booking_status(p_token uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  if ss.role = 'gerant' then
    update bookings set status = p_status where id = p_id;
  else
    update bookings set status = p_status where id = p_id and barber = ss.name;
  end if;
end; $$;

create or replace function public.set_booking_barber(p_token uuid, p_id uuid, p_barber text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null or ss.role <> 'gerant' then raise exception 'Non autorisé.'; end if;
  update bookings set barber = p_barber where id = p_id;
end; $$;

create or replace function public.delete_booking(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null or ss.role <> 'gerant' then raise exception 'Non autorisé.'; end if;
  delete from bookings where id = p_id;
end; $$;

-- ===== DROITS D'EXÉCUTION =====
grant execute on function
  public.register_client(text,text,text),
  public.login_client(text,text),
  public.create_booking(uuid,text,text,date,text,text),
  public.get_client_bookings(uuid),
  public.staff_login(text,text),
  public.staff_bookings(uuid),
  public.staff_clients(uuid),
  public.set_booking_status(uuid,uuid,text),
  public.set_booking_barber(uuid,uuid,text),
  public.delete_booking(uuid,uuid)
to anon, authenticated;
