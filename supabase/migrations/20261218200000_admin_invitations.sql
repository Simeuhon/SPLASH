-- =====================================================================
-- Profil Admin et invitations
-- - admin : tous les droits de la prod, plus la gestion des comptes
--   (profils, accès) et l'envoi des invitations.
-- - Tout compte actif peut DEMANDER une invitation ; seul un admin l'envoie
--   (fonction Netlify « inviter », qui détient la clé secrète).
-- - La personne invitée arrive avec le profil choisi, déjà active.
--
-- La nouvelle valeur 'admin' n'est utilisable qu'une fois ce script validé :
-- ici on la compare donc en texte (::text). Le premier admin se nomme
-- ensuite à la main, dans une requête séparée (voir en bas).
-- =====================================================================

alter type public.role_utilisateur add value if not exists 'admin';

-- ---------- Fonctions de droits ----------
create or replace function public.est_prod() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mon_role()::text in ('prod', 'admin'), false)
$$;

create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mon_role()::text = 'admin', false)
$$;

create or replace function public.peut_voir(ep bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.mon_role()::text
    when 'admin'  then true
    when 'prod'   then true
    when 'auteur' then public.est_mon_episode(ep)
    when 'ftv'    then public.envoye_a_ftv(ep)
    else false end
$$;

create or replace function public.decision_ftv(p_envoi bigint, p_decision public.statut_ftv, p_commentaire text default null)
returns void language plpgsql security definer set search_path = public as $$
declare ep bigint;
begin
  if coalesce(public.mon_role()::text, '') not in ('ftv', 'prod', 'admin') then raise exception 'Réservé à FTV et à la prod'; end if;
  if p_decision in ('pas_envoye', 'envoye') then raise exception 'Décision invalide'; end if;
  update public.envois set decision = p_decision, retour_le = current_date, decide_par = auth.uid(),
    commentaire = coalesce(p_commentaire, commentaire)
  where id = p_envoi returning episode_id into ep;
  if ep is null then raise exception 'Envoi introuvable'; end if;
  if p_commentaire is not null then
    insert into public.notes (episode_id, source, visibilite, texte) values (ep, 'ftv', 'tous', p_commentaire);
  end if;
end $$;

drop policy if exists voir on public.historique;
create policy voir on public.historique for select to authenticated
  using (public.mon_role()::text in ('prod', 'admin', 'auteur') and public.peut_voir(episode_id));

-- ---------- Profils : seuls les admins gèrent les comptes ----------
-- La prod garde la main sur les noms et les signatures, pas sur le profil ni l'accès.
drop policy if exists prod on public.profils;
create policy prod  on public.profils for update to authenticated using (public.est_prod()) with check (public.est_prod());
create policy admin on public.profils for all    to authenticated using (public.est_admin()) with check (public.est_admin());

create or replace function public.proteger_profil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() vide = éditeur SQL ou clé secrète : autorisé
  if auth.uid() is not null and not public.est_admin() and (
       new.role is distinct from old.role or new.actif is distinct from old.actif
    or new.email is distinct from old.email or new.id is distinct from old.id) then
    raise exception 'Seul un admin peut changer le profil ou l''accès d''un compte';
  end if;
  if old.role::text = 'admin' and old.actif and (new.role::text <> 'admin' or not new.actif)
     and not exists (select 1 from public.profils where role::text = 'admin' and actif and id <> old.id) then
    raise exception 'Il doit rester au moins un admin actif';
  end if;
  return new;
end $$;
drop trigger if exists proteger_profil on public.profils;
create trigger proteger_profil before update on public.profils
  for each row execute function public.proteger_profil();

-- ---------- Invitations ----------
-- demandee : quelqu'un a demandé ; envoyee : un admin a envoyé le mail ;
-- acceptee : la personne a choisi son mot de passe ; refusee / annulee.
create table if not exists public.invitations (
  id           bigint generated always as identity primary key,
  email        text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nom          text,
  role         public.role_utilisateur not null default 'auteur',
  auteur_id    bigint references public.auteurs (id) on delete set null,  -- signature à lier (auteur·e)
  message      text,
  statut       text not null default 'demandee' check (statut in ('demandee', 'envoyee', 'acceptee', 'refusee', 'annulee')),
  demande_par  uuid references public.profils (id) on delete set null default auth.uid(),
  demande_le   timestamptz not null default now(),
  traite_par   uuid references public.profils (id) on delete set null,
  envoyee_le   timestamptz,
  acceptee_le  timestamptz
);
create unique index if not exists invitations_en_cours on public.invitations (lower(email)) where statut in ('demandee', 'envoyee');

alter table public.invitations enable row level security;
create policy admin    on public.invitations for all    to authenticated using (public.est_admin()) with check (public.est_admin());
create policy voir     on public.invitations for select to authenticated using (public.est_prod() or demande_par = auth.uid());
create policy demander on public.invitations for insert to authenticated with check (
  public.mon_role() is not null and demande_par = auth.uid() and statut = 'demandee' and role::text <> 'admin');

-- Compte créé par une invitation envoyée : profil et signature appliqués, accès ouvert.
-- Sans invitation (ancien mode), le compte reste inactif comme avant.
create or replace function public.creer_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invitations;
begin
  select * into inv from public.invitations
  where lower(email) = lower(new.email) and statut = 'envoyee' order by id desc limit 1;
  insert into public.profils (id, nom, email, role, actif)
  values (new.id,
          coalesce(nullif(trim(inv.nom), ''), new.raw_user_meta_data ->> 'nom', split_part(new.email, '@', 1)),
          new.email, coalesce(inv.role, 'auteur'), inv.id is not null)
  on conflict (id) do nothing;
  if inv.auteur_id is not null then
    insert into public.auteur_membres (auteur_id, profil_id) values (inv.auteur_id, new.id) on conflict do nothing;
  end if;
  return new;
end $$;

-- Appelée par la page « Bienvenue » une fois le mot de passe choisi.
create or replace function public.finaliser_inscription(p_nom text default null)
returns void language plpgsql security definer set search_path = public as $$
declare mail text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select email into mail from auth.users where id = auth.uid();
  if nullif(trim(p_nom), '') is not null then
    update public.profils set nom = trim(p_nom) where id = auth.uid();
  end if;
  update public.invitations set statut = 'acceptee', acceptee_le = now()
  where lower(email) = lower(mail) and statut = 'envoyee';
end $$;

-- ---------- Droits et temps réel ----------
grant select, insert, update, delete on public.invitations to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.est_admin(), public.finaliser_inscription(text) to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.invitations, public.profils;
  end if;
end $$;

-- Ensuite, DANS UNE REQUÊTE SÉPARÉE (après celle-ci) :
--   update public.profils set role = 'admin', actif = true where email = 'ton.email@exemple.fr';
