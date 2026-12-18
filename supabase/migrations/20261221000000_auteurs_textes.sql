-- =====================================================================
-- Fin des « signatures » : une fiche a un·e ou plusieurs auteur·es.
--   auteurs          = une personne (« profil d'auteur·e »), avec ou sans compte
--   auteurs.profil_id = le compte Splash de cette personne (lié par un admin
--                       ou automatiquement à l'invitation)
--   episode_auteurs  = qui a écrit quel texte (plusieurs possibles)
-- Les duos « Aude & Ben » et « Babor / Emma » deviennent deux personnes.
-- Plus : invitations.notifie_le (mail envoyé aux admins pour une demande).
-- =====================================================================

-- ---------- Personnes ----------
alter table public.auteurs add column if not exists profil_id uuid unique references public.profils (id) on delete set null;
insert into public.auteurs (nom)
select n from (values ('Alexandre Majirus'), ('Aude Canaud'), ('Benjamin Moraga'), ('Babor'), ('Camille Fievez'), ('Emma Ebouanney'),
                      ('Fabien Cavalerie'), ('François Aubagnac'), ('Johann Cuny'), ('Mathilde Effosse')) v(n)
where not exists (select 1 from public.auteurs a where a.nom = v.n);

-- Les anciens duos et leurs membres.
create temporary table duo (signature text, personne text, rang int);
insert into duo values ('Aude & Ben', 'Aude Canaud', 1), ('Aude & Ben', 'Benjamin Moraga', 2),
                       ('Babor / Emma', 'Babor', 1), ('Babor / Emma', 'Emma Ebouanney', 2);

-- ---------- Qui a écrit quoi ----------
create table if not exists public.episode_auteurs (
  episode_id bigint not null references public.episodes (id) on delete cascade,
  auteur_id  bigint not null references public.auteurs (id) on delete cascade,
  primary key (episode_id, auteur_id)
);
create index if not exists episode_auteurs_auteur on public.episode_auteurs (auteur_id);

insert into public.episode_auteurs (episode_id, auteur_id)
select e.id, coalesce(p.id, e.auteur_id)
from public.episodes e
join public.auteurs s on s.id = e.auteur_id
left join duo d on d.signature = s.nom
left join public.auteurs p on p.nom = d.personne
on conflict do nothing;

-- Les références restantes à un duo passent à sa première personne, puis les duos disparaissent.
update public.episodes e set auteur_id = p.id
from public.auteurs s join duo d on d.signature = s.nom and d.rang = 1 join public.auteurs p on p.nom = d.personne
where e.auteur_id = s.id;
update public.episodes e set qui_retravaille = p.id
from public.auteurs s join duo d on d.signature = s.nom and d.rang = 1 join public.auteurs p on p.nom = d.personne
where e.qui_retravaille = s.id;
update public.invitations i set auteur_id = null
from public.auteurs s where i.auteur_id = s.id and s.nom in (select signature from duo);

-- Comptes déjà liés à une signature d'une seule personne : on garde le lien.
update public.auteurs a set profil_id = m.profil_id
from (select distinct on (auteur_id) auteur_id, profil_id from public.auteur_membres order by auteur_id, profil_id) m
where a.id = m.auteur_id and a.nom not in (select signature from duo) and a.profil_id is null
  and not exists (select 1 from public.auteurs b where b.profil_id = m.profil_id);

delete from public.auteurs where nom in (select signature from duo);
drop table duo;
comment on column public.episodes.auteur_id is 'Ancien champ (signature). Les auteur·es sont dans episode_auteurs.';

-- ---------- « Mon épisode » : j'en suis auteur·e ou je le retravaille ----------
create or replace function public.est_mon_episode(ep bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.episode_auteurs ea join public.auteurs a on a.id = ea.auteur_id
                 where ea.episode_id = ep and a.profil_id = auth.uid())
      or exists (select 1 from public.episodes e join public.auteurs a on a.id = e.qui_retravaille
                 where e.id = ep and a.profil_id = auth.uid())
$$;

-- Un·e auteur·e propose un pitch : il lui est attaché.
create or replace function public.proposer_pitch(p_titre text, p_logline text, p_lien text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare r smallint; nouv bigint; moi bigint;
begin
  if public.mon_role() is null then raise exception 'Connexion requise'; end if;
  select id into moi from public.auteurs where profil_id = auth.uid();
  select max(id) into r from public.rounds where id > 0;
  insert into public.episodes (titre, logline, auteur_id, round_id, etape, lien_pitch)
  values (upper(p_titre), p_logline, moi, r, 'pitch', p_lien) returning id into nouv;
  if moi is not null then insert into public.episode_auteurs values (nouv, moi); end if;
  return nouv;
end $$;

-- Compte créé par invitation : lié au profil d'auteur·e choisi.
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
    update public.auteurs set profil_id = new.id where id = inv.auteur_id and profil_id is null;
  end if;
  return new;
end $$;

-- Historique : auteur·e ajouté·e / retiré·e.
create or replace function public.suivre_auteurs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.historique (episode_id, quoi, apres, par)
    values (new.episode_id, 'Auteur·e ajouté·e', (select nom from public.auteurs where id = new.auteur_id), auth.uid());
    return new;
  end if;
  if exists (select 1 from public.episodes where id = old.episode_id) then
    insert into public.historique (episode_id, quoi, avant, par)
    values (old.episode_id, 'Auteur·e retiré·e', (select nom from public.auteurs where id = old.auteur_id), auth.uid());
  end if;
  return old;
end $$;
drop trigger if exists suivre_auteurs on public.episode_auteurs;
create trigger suivre_auteurs after insert or delete on public.episode_auteurs
  for each row execute function public.suivre_auteurs();

-- ---------- Droits ----------
alter table public.episode_auteurs enable row level security;
create policy voir on public.episode_auteurs for select to authenticated using (public.peut_voir(episode_id));
create policy prod on public.episode_auteurs for all to authenticated using (public.est_prod()) with check (public.est_prod());

-- Profils d'auteur·e : la prod les crée et les renomme ; seul un admin les lie à un compte.
create or replace function public.proteger_auteur() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.est_admin() and new.profil_id is distinct from old.profil_id then
    raise exception 'Seul un admin lie un profil d''auteur·e à un compte';
  end if;
  return new;
end $$;
drop trigger if exists proteger_auteur on public.auteurs;
create trigger proteger_auteur before update on public.auteurs
  for each row execute function public.proteger_auteur();
drop policy if exists prod on public.auteurs;
create policy prod_ajout on public.auteurs for insert to authenticated with check (public.est_prod() and (profil_id is null or public.est_admin()));
create policy prod_modif on public.auteurs for update to authenticated using (public.est_prod()) with check (public.est_prod());
create policy admin_suppr on public.auteurs for delete to authenticated using (public.est_admin());

-- Les signatures n'existent plus.
drop table if exists public.auteur_membres cascade;

-- ---------- Demandes d'invitation : mail aux admins ----------
alter table public.invitations add column if not exists notifie_le timestamptz;

grant select, insert, update, delete on public.episode_auteurs to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.episode_auteurs, public.auteurs;
  end if;
end $$;
