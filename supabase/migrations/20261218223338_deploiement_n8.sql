-- =====================================================================
-- Déploiement n8 : suppression d'un compte par un admin
--   La suppression passe par la fonction Netlify « supprimer » (clé secrète),
--   qui efface le compte de connexion ; le profil part avec lui.
--   Ce que la personne a fait reste, sans son nom (« par » vidé).
-- =====================================================================

-- Les traces (auteur d'une note, d'un envoi, d'une version…) ne bloquent plus la suppression.
do $$
declare r record; c text;
begin
  for r in select * from (values ('episodes', 'cree_par'), ('episodes', 'maj_par'), ('versions', 'depose_par'),
                                 ('envois', 'envoye_par'), ('envois', 'decide_par'), ('notes', 'par'), ('historique', 'par')) v(t, col)
  loop
    select con.conname into c from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
     where con.contype = 'f' and con.conrelid = ('public.' || r.t)::regclass and a.attname = r.col
       and con.confrelid = 'public.profils'::regclass;
    if c is not null then execute format('alter table public.%I drop constraint %I', r.t, c); end if;
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.profils (id) on delete set null',
                   r.t, r.t || '_' || r.col || '_fkey', r.col);
  end loop;
end $$;

-- Garde-fous, même pour la clé secrète : jamais un compte protégé, actif, ni le dernier admin.
create or replace function public.proteger_suppression() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.protege then
    raise exception 'Ce compte est protégé : il ne peut pas être supprimé';
  end if;
  if old.actif and auth.uid() is not null then
    raise exception 'Désactive le compte avant de le supprimer';
  end if;
  if old.role::text = 'admin' and old.actif
     and not exists (select 1 from public.profils where role::text = 'admin' and actif and id <> old.id) then
    raise exception 'Il doit rester au moins un admin actif';
  end if;
  return old;
end $$;
