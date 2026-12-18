-- =====================================================================
-- 1. Droits de la clé secrète (rôle service_role), utilisée par la
--    fonction Netlify « inviter ». Comme pour « authenticated », les
--    projets Supabase récents ne les accordent plus d'office.
-- 2. Comptes protégés : leur profil, leur accès et leur existence ne
--    peuvent être changés par personne depuis le site, admins compris.
--    Se règle uniquement dans l'éditeur SQL (voir en bas).
-- =====================================================================

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

alter table public.profils add column if not exists protege boolean not null default false;

-- Modification d'un profil : seul un admin change profil ou accès ; un compte
-- protégé ne change jamais de profil ni d'accès depuis le site.
-- auth.uid() vide = éditeur SQL ou clé secrète.
create or replace function public.proteger_profil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.protege is distinct from old.protege then
      raise exception 'La protection d''un compte se règle uniquement dans l''éditeur SQL';
    end if;
    if old.protege and (new.role is distinct from old.role or new.actif is distinct from old.actif
                        or new.email is distinct from old.email or new.id is distinct from old.id) then
      raise exception 'Ce compte est protégé : son profil et son accès ne se changent pas depuis le site';
    end if;
    if not public.est_admin() and (
         new.role is distinct from old.role or new.actif is distinct from old.actif
      or new.email is distinct from old.email or new.id is distinct from old.id) then
      raise exception 'Seul un admin peut changer le profil ou l''accès d''un compte';
    end if;
  end if;
  if old.role::text = 'admin' and old.actif and (new.role::text <> 'admin' or not new.actif)
     and not exists (select 1 from public.profils where role::text = 'admin' and actif and id <> old.id) then
    raise exception 'Il doit rester au moins un admin actif';
  end if;
  return new;
end $$;

-- Suppression d'un profil : jamais pour un compte protégé ni pour le dernier admin.
create or replace function public.proteger_suppression() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.protege then
    raise exception 'Ce compte est protégé : il ne peut pas être supprimé depuis le site';
  end if;
  if old.role::text = 'admin' and old.actif
     and not exists (select 1 from public.profils where role::text = 'admin' and actif and id <> old.id) then
    raise exception 'Il doit rester au moins un admin actif';
  end if;
  return old;
end $$;
drop trigger if exists proteger_suppression on public.profils;
create trigger proteger_suppression before delete on public.profils
  for each row execute function public.proteger_suppression();

-- Ensuite, DANS UNE REQUÊTE SÉPARÉE, protéger son propre compte :
--   update public.profils set protege = true where email = 'ton.email@exemple.fr';
