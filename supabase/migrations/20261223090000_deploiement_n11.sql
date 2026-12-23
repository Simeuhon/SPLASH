-- =====================================================================
-- Étape « Refusé » (1/2) : ajoute la valeur. À lancer seul, AVANT n12
-- (Postgres refuse d'utiliser une valeur ajoutée dans la même exécution).
-- =====================================================================
alter type public.etape add value if not exists 'refuse';
