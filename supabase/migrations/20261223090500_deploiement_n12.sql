-- =====================================================================
-- Étape « Refusé » (2/2) : à lancer APRÈS n11.
--   Un refus (M4 ou FTV) range la fiche dans « Refusé » ;
--   si plus personne ne la refuse, elle revient en Script (ou en Pitch sans script).
--   Un texte en montage ou diffusé ne bouge pas. Une étape choisie à la main est respectée.
-- =====================================================================
create or replace function public.classer_refus() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  refus boolean := 'refuse' in (new.statut_m4::text, new.statut_ftv::text);
  avant boolean := false;
begin
  if tg_op = 'UPDATE' then
    if new.etape is distinct from old.etape then return new; end if;
    avant := 'refuse' in (old.statut_m4::text, old.statut_ftv::text);
  end if;
  if refus and not avant and new.etape::text in ('idee', 'pitch', 'script', 'a_tourner') then
    new.etape := 'refuse';
  elsif avant and not refus and new.etape::text = 'refuse' then
    new.etape := case when coalesce(new.version_courante, 0) > 0 or new.lien_gdoc is not null
      or exists (select 1 from public.versions v where v.episode_id = new.id and v.type::text = 'script') then 'script' else 'pitch' end;
  end if;
  return new;
end $$;
revoke execute on function public.classer_refus() from public, anon, authenticated;

drop trigger if exists classer_refus on public.episodes;
create trigger classer_refus before insert or update on public.episodes
  for each row execute function public.classer_refus();

-- Fiches déjà refusées
update public.episodes set etape = 'refuse'
where 'refuse' in (statut_m4::text, statut_ftv::text) and etape::text in ('idee', 'pitch', 'script', 'a_tourner');

select count(*) as fiches_refusees from public.episodes where etape = 'refuse';
