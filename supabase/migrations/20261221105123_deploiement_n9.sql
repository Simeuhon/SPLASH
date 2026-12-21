-- =====================================================================
-- Déploiement n9 : Dépouillement, Plan de travail (PDT), Feuilles de service (FDS)
--   Dépouillement → PDT → FDS : chaque étape reprend les données de la précédente.
--   Chaque document a des versions numérotées et horodatées (table documents).
-- =====================================================================

-- ---------- Pitch sur la fiche (en plus du résumé) ----------
alter table public.episodes add column if not exists pitch text;

-- ---------- Dépouillement ----------
-- Catégories d'éléments ajoutées (non utilisées dans cette requête : sans risque dans une transaction).
alter type public.categorie_element add value if not exists 'silhouette';
alter type public.categorie_element add value if not exists 'voix_off';
alter type public.categorie_element add value if not exists 'vfx';

-- Numéros de séquence en texte : « 1 », « 1a », « 9b ».
alter table public.sequences alter column numero type text using numero::text;
alter table public.sequences add column if not exists lieu_tournage text;   -- « 39 cité industrielle », « Studio fond vert »
alter table public.sequences add column if not exists famille_decor text;   -- « Plateau / studio », « Bureaux / entreprise »
alter table public.sequences add column if not exists ordre int;

alter table public.elements add column if not exists comedien text;          -- casting d'un rôle (proposition ou retenu)
alter table public.elements add column if not exists mineur boolean not null default false;

-- En-tête du dépouillement d'un texte.
create table if not exists public.depouillements (
  episode_id  bigint primary key references public.episodes (id) on delete cascade,
  version_id  bigint references public.versions (id) on delete set null,  -- version du texte dépouillée
  casting     text,                -- propositions de casting (texte libre)
  notes       text,
  maj_le      timestamptz not null default now(),
  maj_par     uuid references public.profils (id) on delete set null default auth.uid()
);

-- ---------- Plan de travail ----------
create table if not exists public.jours_tournage (
  id              bigint generated always as identity primary key,
  date            date,
  lieu            text,           -- « Studio de la Montjoie »
  adresse         text,
  realisateur_id  bigint references public.intervenants (id) on delete set null,
  pat             time,           -- prêt à tourner
  fin             time,
  repas           text,           -- « 13h00 · sur place »
  notes           text
);
-- Séquences placées dans un jour (une séquence = un seul jour).
create table if not exists public.plan_sequences (
  sequence_id  bigint primary key references public.sequences (id) on delete cascade,
  jour_id      bigint not null references public.jours_tournage (id) on delete cascade,
  ordre        int not null default 0,
  horaire      text            -- « 09h00-11h00 »
);
-- Comédien·nes : la liste où l'on choisit au dépouillement (les éléments gardent le nom).
create table if not exists public.comediens (
  id         bigint generated always as identity primary key,
  nom        text not null unique,
  telephone  text,
  email      text,
  agent      text,
  notes      text
);
-- Indisponibilités des comédien·nes (par nom, comme dans le dépouillement).
create table if not exists public.indispos (
  comedien  text not null,
  date      date not null,
  primary key (comedien, date)
);

-- ---------- Feuilles de service ----------
create table if not exists public.equipe_tech (
  id         bigint generated always as identity primary key,
  nom        text not null,
  poste      text not null,      -- « Régisseur général », « 1er assistant réal »
  service    text,               -- REGIE, MES, IMAGE, SON, DECO, COSTUMES, HMC, PROD
  telephone  text,
  email      text,
  ordre      int not null default 0
);
-- La feuille est générée depuis le PDT et le dépouillement ; tout y reste modifiable.
-- contenu = { cellules: { clé: texte }, masques: { clé: true }, ajouts: { bloc: [id…] }, blocs: [{ id }] }
create table if not exists public.fds (
  jour_id  bigint primary key references public.jours_tournage (id) on delete cascade,
  contenu  jsonb not null default '{}'
);

-- ---------- Versions des documents ----------
-- cle : « dep:<episode> », « pdt », « fds:<jour> ». Le numéro s'incrémente par clé.
create table if not exists public.documents (
  id        bigint generated always as identity primary key,
  type      text not null check (type in ('depouillement', 'pdt', 'fds')),
  cle       text not null,
  numero    int not null,
  titre     text not null,
  contenu   jsonb not null,
  note      text,
  cree_le   timestamptz not null default now(),
  cree_par  uuid references public.profils (id) on delete set null default auth.uid(),
  unique (cle, numero)
);
create or replace function public.numeroter_document() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.cle));
  select coalesce(max(numero), 0) + 1 into new.numero from public.documents where cle = new.cle;
  new.cree_le := now();
  new.cree_par := coalesce(auth.uid(), new.cree_par);
  return new;
end $$;
drop trigger if exists numeroter on public.documents;
create trigger numeroter before insert on public.documents for each row execute function public.numeroter_document();
-- Une version enregistrée ne se modifie pas.
create or replace function public.figer_document() returns trigger
language plpgsql as $$ begin raise exception 'Une version enregistrée ne se modifie pas : enregistre une nouvelle version'; end $$;
drop trigger if exists figer on public.documents;
create trigger figer before update on public.documents for each row execute function public.figer_document();

-- Date de dernière modification du dépouillement d'un texte.
create or replace function public.toucher_depouillement() returns trigger
language plpgsql security definer set search_path = public as $$
declare e bigint;
begin
  if tg_table_name = 'sequences' then e := coalesce(new.episode_id, old.episode_id);
  else select episode_id into e from public.sequences where id = coalesce(new.sequence_id, old.sequence_id); end if;
  if e is not null and exists (select 1 from public.episodes where id = e) then  -- texte supprimé : rien à dater
    insert into public.depouillements (episode_id, maj_le, maj_par) values (e, now(), auth.uid())
    on conflict (episode_id) do update set maj_le = now(), maj_par = auth.uid();
  end if;
  return null;
end $$;
drop trigger if exists toucher on public.sequences;
create trigger toucher after insert or update or delete on public.sequences for each row execute function public.toucher_depouillement();
drop trigger if exists toucher on public.elements;
create trigger toucher after insert or update or delete on public.elements for each row execute function public.toucher_depouillement();

-- ---------- Droits : la prod gère tout ; un·e auteur·e lit le dépouillement de ses textes ----------
alter table public.depouillements  enable row level security;
alter table public.jours_tournage  enable row level security;
alter table public.plan_sequences  enable row level security;
alter table public.indispos        enable row level security;
alter table public.equipe_tech     enable row level security;
alter table public.comediens       enable row level security;
alter table public.fds             enable row level security;
alter table public.documents       enable row level security;

do $$ declare t text; begin
  foreach t in array array['depouillements', 'jours_tournage', 'plan_sequences', 'indispos', 'comediens', 'equipe_tech', 'fds', 'documents'] loop
    execute format('drop policy if exists prod on public.%I', t);
    execute format('create policy prod on public.%I for all to authenticated using (public.est_prod()) with check (public.est_prod())', t);
  end loop;
end $$;
drop policy if exists voir on public.depouillements;
create policy voir on public.depouillements for select to authenticated
  using (public.mon_role()::text = 'auteur' and public.est_mon_episode(episode_id));

grant select, insert, update, delete on public.depouillements, public.jours_tournage, public.plan_sequences,
  public.indispos, public.comediens, public.equipe_tech, public.fds, public.documents to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['depouillements', 'jours_tournage', 'plan_sequences', 'indispos', 'comediens', 'equipe_tech', 'fds', 'documents'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- =====================================================================
-- Assistant IA (dépouillement, proposition de plan de travail)
-- =====================================================================
-- Coffre des secrets serveur : la clé API saisie dans la page Admin.
-- Aucune règle d'accès pour les comptes : seules les fonctions Netlify (clé secrète Supabase)
-- lisent et écrivent ici. Le navigateur ne voit jamais la clé, pas même un admin.
create table if not exists public.secrets_serveur (
  nom      text primary key,
  valeur   text not null,
  maj_le   timestamptz not null default now(),
  maj_par  uuid references public.profils (id) on delete set null
);
alter table public.secrets_serveur enable row level security;
revoke all on public.secrets_serveur from anon, authenticated;
grant all on public.secrets_serveur to service_role;

-- Une demande à l'assistant : il propose, la prod valide (rien n'est écrit sans elle).
create table if not exists public.assistant_demandes (
  id          bigint generated always as identity primary key,
  type        text not null check (type in ('depouillement', 'planning')),
  episode_id  bigint references public.episodes (id) on delete cascade,
  parametres  jsonb not null default '{}',
  statut      text not null default 'en_cours' check (statut in ('en_cours', 'pret', 'erreur', 'applique', 'ecarte')),
  resultat    jsonb,
  erreur      text,
  usage       jsonb,                 -- jetons consommés (suivi du coût)
  cree_le     timestamptz not null default now(),
  cree_par    uuid references public.profils (id) on delete set null default auth.uid(),
  fini_le     timestamptz
);
alter table public.assistant_demandes enable row level security;
drop policy if exists prod_tout on public.assistant_demandes;
create policy prod_tout on public.assistant_demandes for all to authenticated using (public.est_prod()) with check (public.est_prod());
grant select, insert, update, delete on public.assistant_demandes to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'assistant_demandes') then
    alter publication supabase_realtime add table public.assistant_demandes;
  end if;
exception when undefined_object then null; end $$;

-- ---------- Personnes liées : une même personne peut être auteur·e, réal et dans l'équipe technique ----------
-- intervenants.auteur_id   : la fiche réal est aussi ce profil d'auteur·e
-- equipe_tech.intervenant_id : la ligne d'équipe est aussi cette fiche réal / intervenant
-- Le nom, le téléphone et l'email se recopient d'une fiche liée à l'autre (déclencheurs ci-dessous).
alter table public.intervenants add column if not exists auteur_id bigint unique references public.auteurs (id) on delete set null;
alter table public.equipe_tech  add column if not exists intervenant_id bigint unique references public.intervenants (id) on delete set null;

-- Coordonnées des réals / intervenants : visibles par la prod seulement (la liste des réals, elle, est lisible par tous).
create table if not exists public.intervenant_contacts (
  intervenant_id bigint primary key references public.intervenants (id) on delete cascade,
  telephone text,
  email     text
);
alter table public.intervenant_contacts enable row level security;
drop policy if exists prod_tout on public.intervenant_contacts;
create policy prod_tout on public.intervenant_contacts for all to authenticated using (public.est_prod()) with check (public.est_prod());
grant select, insert, update, delete on public.intervenant_contacts to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'intervenant_contacts') then
    alter publication supabase_realtime add table public.intervenant_contacts;
  end if;
exception when undefined_object then null; end $$;
-- L'ancien champ libre « contact » (lisible par tous) passe dans la table protégée, puis est vidé.
insert into public.intervenant_contacts (intervenant_id, telephone, email)
  select id, case when contact !~ '@' then contact end, case when contact ~ '@' then contact end
  from public.intervenants where coalesce(trim(contact), '') <> ''
  on conflict (intervenant_id) do nothing;
update public.intervenants set contact = null where contact is not null;

create or replace function public.synchro_personne_interv() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.auteur_id is not null then
    update auteurs set nom = new.nom where id = new.auteur_id and nom is distinct from new.nom;
  end if;
  update equipe_tech set nom = new.nom where intervenant_id = new.id and nom is distinct from new.nom;
  return null;
end $$;
drop trigger if exists synchro_personne on public.intervenants;
create trigger synchro_personne after insert or update of nom, auteur_id on public.intervenants for each row execute function public.synchro_personne_interv();

create or replace function public.synchro_personne_auteur() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update intervenants set nom = new.nom where auteur_id = new.id and nom is distinct from new.nom;
  return null;
end $$;
drop trigger if exists synchro_personne on public.auteurs;
create trigger synchro_personne after update of nom on public.auteurs for each row execute function public.synchro_personne_auteur();

create or replace function public.synchro_personne_contact() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update equipe_tech set telephone = new.telephone, email = new.email
    where intervenant_id = new.intervenant_id and (telephone, email) is distinct from (new.telephone, new.email);
  return null;
end $$;
drop trigger if exists synchro_personne on public.intervenant_contacts;
create trigger synchro_personne after insert or update on public.intervenant_contacts for each row execute function public.synchro_personne_contact();

create or replace function public.synchro_personne_tech() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.intervenant_id is null then return null; end if;
  update intervenants set nom = new.nom where id = new.intervenant_id and nom is distinct from new.nom;
  insert into intervenant_contacts (intervenant_id, telephone, email) values (new.intervenant_id, new.telephone, new.email)
    on conflict (intervenant_id) do update set telephone = excluded.telephone, email = excluded.email
    where (intervenant_contacts.telephone, intervenant_contacts.email) is distinct from (excluded.telephone, excluded.email);
  return null;
end $$;
drop trigger if exists synchro_personne on public.equipe_tech;
create trigger synchro_personne after insert or update of nom, telephone, email, intervenant_id on public.equipe_tech for each row execute function public.synchro_personne_tech();
revoke execute on function public.synchro_personne_interv(), public.synchro_personne_auteur(), public.synchro_personne_contact(), public.synchro_personne_tech() from public, anon, authenticated;
