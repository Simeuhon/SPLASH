-- =====================================================================
-- Nouvelles pages et droits par profil (décembre 2026)
--   Étapes : Idée / Pitch / Script / À tourner / Montage / Diffusé
--   Fiche : monteur·se, deadline de l'étape en cours
--   Auteur·e : voit tous les scripts (lecture), ne modifie que les siens ;
--              notes, versions, envois, historique : seulement les siens ;
--              déplace ses fiches entre Idée, Pitch et Script.
--   FTV : ne voit que ses propres commentaires (ni prod ni auteur·es).
--   Prod : gère les accès des auteur·es et de FTV (invitations comprises) ;
--          rôles, signatures et accès prod / admin restent aux admins.
-- =====================================================================

-- ---------- Étapes ----------
alter type public.etape rename value 'pret_tournage' to 'a_tourner';
alter type public.etape rename value 'tourne' to 'montage';
alter type public.etape rename value 'livre' to 'diffuse';
update public.episodes set etape = 'montage' where etape = 'monte';  -- « monte » n'est plus utilisé

-- ---------- Nouveaux champs ----------
alter table public.episodes add column if not exists monteur_id bigint references public.intervenants (id) on delete set null;
alter table public.episodes add column if not exists deadline date;
alter table public.episodes add column if not exists deadline_etape public.etape;  -- la deadline vaut pour cette étape

-- ---------- Ce qu'un·e auteur·e voit ----------
create or replace function public.peut_voir(ep bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.mon_role()::text
    when 'admin'  then true
    when 'prod'   then true
    when 'auteur' then true
    when 'ftv'    then public.envoye_a_ftv(ep)
    else false end
$$;

drop policy if exists voir on public.envois;
create policy voir on public.envois for select to authenticated using (
  (public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id))
  or (public.mon_role()::text = 'ftv' and public.envoye_a_ftv(episode_id)));

drop policy if exists voir on public.historique;
create policy voir on public.historique for select to authenticated using (
  public.est_prod() or (public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id)));

drop policy if exists voir on public.sequences;
create policy voir on public.sequences for select to authenticated using (
  public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id));
drop policy if exists voir on public.elements;
create policy voir on public.elements for select to authenticated using (
  public.mon_role()::text = 'auteur'
  and exists (select 1 from public.sequences s where s.id = sequence_id and public.est_mon_episode(s.episode_id)));

-- ---------- Notes ----------
drop policy if exists voir on public.notes;
create policy voir on public.notes for select to authenticated using (
  public.est_prod()
  or (public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id) and visibilite in ('auteur', 'tous'))
  or (public.mon_role()::text = 'ftv' and public.envoye_a_ftv(episode_id) and source = 'ftv'));
drop policy if exists ecrire on public.notes;
create policy ecrire on public.notes for insert to authenticated with check (
  par = auth.uid() and (
    (public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id) and source = 'auteur' and visibilite in ('auteur', 'tous'))
    or (public.mon_role()::text = 'ftv' and public.envoye_a_ftv(episode_id) and source = 'ftv')));

-- ---------- Ce qu'un·e auteur·e peut changer sur ses fiches ----------
create or replace function public.proteger_statuts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.mon_role()::text = 'auteur' then
    if new.statut_m4 is distinct from old.statut_m4 or new.statut_ftv is distinct from old.statut_ftv
       or new.auteur_id is distinct from old.auteur_id or new.round_id is distinct from old.round_id
       or new.qui_retravaille is distinct from old.qui_retravaille or new.archive is distinct from old.archive
       or new.monteur_id is distinct from old.monteur_id
       or new.deadline is distinct from old.deadline or new.deadline_etape is distinct from old.deadline_etape then
      raise exception 'Seule la prod peut changer les statuts, la deadline et l''attribution';
    end if;
    if new.etape is distinct from old.etape
       and not (old.etape::text in ('idee', 'pitch', 'script') and new.etape::text in ('idee', 'pitch', 'script')) then
      raise exception 'Un·e auteur·e déplace ses fiches entre Idée, Pitch et Script seulement';
    end if;
  end if;
  return new;
end $$;

-- ---------- Comptes : la prod gère auteur·es et FTV ----------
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
    if not public.est_admin() then
      if new.role is distinct from old.role or new.email is distinct from old.email or new.id is distinct from old.id then
        raise exception 'Seul un admin peut changer le profil d''un compte';
      end if;
      if new.actif is distinct from old.actif
         and not (public.est_prod() and coalesce(old.role::text, 'auteur') in ('auteur', 'ftv')) then
        raise exception 'Seul un admin peut changer l''accès d''un compte prod ou admin';
      end if;
    end if;
  end if;
  if old.role::text = 'admin' and old.actif and (new.role::text <> 'admin' or not new.actif)
     and not exists (select 1 from public.profils where role::text = 'admin' and actif and id <> old.id) then
    raise exception 'Il doit rester au moins un admin actif';
  end if;
  return new;
end $$;

-- Signatures liées aux comptes : admins seulement.
drop policy if exists prod on public.auteur_membres;
create policy admin on public.auteur_membres for all to authenticated using (public.est_admin()) with check (public.est_admin());

-- Invitations : la prod invite et traite les auteur·es et FTV, sans signature.
drop policy if exists prod on public.invitations;
create policy prod on public.invitations for update to authenticated
  using (public.est_prod() and role::text in ('auteur', 'ftv'))
  with check (public.est_prod() and role::text in ('auteur', 'ftv') and auteur_id is null);
drop policy if exists demander on public.invitations;
create policy demander on public.invitations for insert to authenticated with check (
  public.mon_role() is not null and demande_par = auth.uid() and statut = 'demandee' and role::text <> 'admin'
  and (public.est_admin() or auteur_id is null));
