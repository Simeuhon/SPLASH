-- =====================================================================
-- Déploiement n10 : statut « VX dépouillé »
--   Le dépouillement d'un texte retient la version du script dépouillée.
--   Si elle n'est pas choisie à la main, c'est la dernière version de script
--   au moment où la première séquence est saisie.
-- =====================================================================

create or replace function public.toucher_depouillement() returns trigger
language plpgsql security definer set search_path = public as $$
declare e bigint; v bigint;
begin
  if tg_table_name = 'sequences' then e := coalesce(new.episode_id, old.episode_id);
  else select episode_id into e from public.sequences where id = coalesce(new.sequence_id, old.sequence_id); end if;
  if e is not null and exists (select 1 from public.episodes where id = e) then  -- texte supprimé : rien à dater
    select id into v from public.versions where episode_id = e and type = 'script' order by numero desc limit 1;
    insert into public.depouillements (episode_id, version_id, maj_le, maj_par) values (e, v, now(), auth.uid())
    on conflict (episode_id) do update set maj_le = now(), maj_par = auth.uid(),
      version_id = coalesce(public.depouillements.version_id, excluded.version_id);
  end if;
  return null;
end $$;

-- Textes déjà dépouillés sans version choisie : on retient la dernière version de script.
update public.depouillements d set version_id = (
  select v.id from public.versions v where v.episode_id = d.episode_id and v.type = 'script' order by v.numero desc limit 1)
where d.version_id is null and exists (select 1 from public.sequences q where q.episode_id = d.episode_id);
