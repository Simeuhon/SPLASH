-- Qui peut demander une invitation, et pour quel profil :
--   admin, prod : auteur·e, FTV ou prod
--   auteur·e    : auteur·e seulement
--   FTV         : FTV seulement
drop policy if exists demander on public.invitations;
create policy demander on public.invitations for insert to authenticated with check (
  demande_par = auth.uid() and statut = 'demandee'
  and (public.est_admin() or auteur_id is null)
  and case public.mon_role()::text
        when 'admin'  then role::text in ('auteur', 'ftv', 'prod')
        when 'prod'   then role::text in ('auteur', 'ftv', 'prod')
        when 'auteur' then role::text = 'auteur'
        when 'ftv'    then role::text = 'ftv'
        else false end);
