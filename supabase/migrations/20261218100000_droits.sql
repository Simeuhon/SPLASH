-- Droits d'accès des comptes connectés aux objets du schéma public.
-- Les projets Supabase récents ne les accordent plus automatiquement :
-- sans eux, le site ne peut rien lire (le profil paraît inactif).
-- Ce qui est visible ou modifiable reste filtré par les règles RLS.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Idem pour les tables créées par les migrations suivantes.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
