-- ============================================================
-- 221 SEN BARBER — GESTION DU SALON
-- Cahier des coupes (qui a coiffé, combien, pourboire) + dépenses.
-- À exécuter UNE FOIS dans Supabase > SQL Editor (peut être relancé sans risque).
-- Aucune donnée existante n'est modifiée.
-- ============================================================

-- ===== TABLES =====
create table if not exists public.cuts (
  id uuid primary key default gen_random_uuid(),
  cdate date not null default current_date,
  barber text not null,
  client_name text not null default '',
  service text not null,
  amount integer not null check (amount >= 0),
  tip integer not null default 0 check (tip >= 0),
  pay text not null default 'Espèces',
  note text not null default '',
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists cuts_cdate_idx on public.cuts (cdate);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  edate date not null default current_date,
  label text not null,
  category text not null default 'Autre',
  amount integer not null check (amount > 0),
  note text not null default '',
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists expenses_edate_idx on public.expenses (edate);

-- Accès direct bloqué : tout passe par les fonctions ci-dessous.
alter table public.cuts enable row level security;
alter table public.expenses enable row level security;

-- ===== CAHIER DES COUPES =====
-- Un coiffeur n'enregistre que pour lui-même ; le gérant choisit le coiffeur.
create or replace function public.add_cut(
  p_token uuid, p_barber text, p_client text, p_service text,
  p_amount integer, p_tip integer, p_pay text, p_date date, p_note text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; v_barber text; v_service text; v_date date; v_pay text; v_id uuid;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;

  if ss.role = 'gerant' then
    v_barber := nullif(trim(coalesce(p_barber, '')), '');
    if v_barber is null then raise exception 'Choisissez le coiffeur.'; end if;
    if not exists (select 1 from staff where name = v_barber and role = 'barber') then
      raise exception 'Coiffeur inconnu.';
    end if;
  else
    v_barber := ss.name;
  end if;

  v_service := nullif(trim(coalesce(p_service, '')), '');
  if v_service is null then raise exception 'Indiquez la prestation.'; end if;
  if p_amount is null or p_amount < 0 or p_amount > 5000000 then raise exception 'Montant invalide.'; end if;
  if coalesce(p_tip, 0) < 0 or coalesce(p_tip, 0) > 5000000 then raise exception 'Pourboire invalide.'; end if;

  v_date := coalesce(p_date, current_date);
  if v_date > current_date + 1 then raise exception 'La date ne peut pas être dans le futur.'; end if;

  v_pay := case when p_pay in ('Espèces', 'Wave', 'Orange Money') then p_pay else 'Espèces' end;

  insert into cuts (cdate, barber, client_name, service, amount, tip, pay, note, created_by)
    values (v_date, v_barber, trim(coalesce(p_client, '')), v_service, p_amount,
            coalesce(p_tip, 0), v_pay, trim(coalesce(p_note, '')), ss.name)
    returning id into v_id;
  return json_build_object('id', v_id);
end; $$;

create or replace function public.list_cuts(p_token uuid, p_from date, p_to date)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; result json;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  select coalesce(json_agg(json_build_object(
    'id', id, 'date', cdate, 'barber', barber, 'clientName', client_name, 'service', service,
    'amount', amount, 'tip', tip, 'pay', pay, 'note', note,
    'createdBy', created_by, 'createdAt', created_at
  ) order by cdate desc, created_at desc), '[]'::json)
  into result from cuts
  where cdate between coalesce(p_from, '2000-01-01') and coalesce(p_to, '2999-12-31')
    and (ss.role = 'gerant' or barber = ss.name);
  return result;
end; $$;

-- Le gérant supprime n'importe quelle ligne ; un coiffeur seulement
-- une ligne à lui saisie le jour même (pour corriger une erreur).
create or replace function public.delete_cut(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; n integer;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  if ss.role = 'gerant' then
    delete from cuts where id = p_id;
  else
    delete from cuts where id = p_id and barber = ss.name and created_at::date = current_date;
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Suppression impossible : seul le gérant peut supprimer une ancienne ligne.'; end if;
end; $$;

-- ===== DÉPENSES =====
create or replace function public.add_expense(
  p_token uuid, p_label text, p_category text, p_amount integer, p_date date, p_note text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; v_label text; v_date date; v_id uuid;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  v_label := nullif(trim(coalesce(p_label, '')), '');
  if v_label is null then raise exception 'Indiquez ce qui a été acheté ou payé.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 50000000 then raise exception 'Montant invalide.'; end if;
  v_date := coalesce(p_date, current_date);
  if v_date > current_date + 1 then raise exception 'La date ne peut pas être dans le futur.'; end if;
  insert into expenses (edate, label, category, amount, note, created_by)
    values (v_date, v_label, coalesce(nullif(trim(coalesce(p_category, '')), ''), 'Autre'),
            p_amount, trim(coalesce(p_note, '')), ss.name)
    returning id into v_id;
  return json_build_object('id', v_id);
end; $$;

-- Le gérant voit toutes les dépenses ; un coiffeur seulement celles qu'il a saisies.
create or replace function public.list_expenses(p_token uuid, p_from date, p_to date)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; result json;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  select coalesce(json_agg(json_build_object(
    'id', id, 'date', edate, 'label', label, 'category', category, 'amount', amount,
    'note', note, 'createdBy', created_by, 'createdAt', created_at
  ) order by edate desc, created_at desc), '[]'::json)
  into result from expenses
  where edate between coalesce(p_from, '2000-01-01') and coalesce(p_to, '2999-12-31')
    and (ss.role = 'gerant' or created_by = ss.name);
  return result;
end; $$;

create or replace function public.delete_expense(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare ss staff_sessions; n integer;
begin
  select * into ss from staff_sessions where token = p_token;
  if ss.token is null then raise exception 'Session invalide.'; end if;
  if ss.role = 'gerant' then
    delete from expenses where id = p_id;
  else
    delete from expenses where id = p_id and created_by = ss.name and created_at::date = current_date;
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Suppression impossible : seul le gérant peut supprimer une ancienne ligne.'; end if;
end; $$;

-- ===== DROITS D'EXÉCUTION =====
grant execute on function
  public.add_cut(uuid, text, text, text, integer, integer, text, date, text),
  public.list_cuts(uuid, date, date),
  public.delete_cut(uuid, uuid),
  public.add_expense(uuid, text, text, integer, date, text),
  public.list_expenses(uuid, date, date),
  public.delete_expense(uuid, uuid)
to anon, authenticated;

-- Recharge le cache de l'API pour que les nouvelles fonctions soient visibles tout de suite.
notify pgrst, 'reload schema';
