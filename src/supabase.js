import { createClient } from "@supabase/supabase-js";

// Renseignées dans .env.local (en local) et dans les variables d'environnement Netlify.
export const URL_SB = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const configOk = !!(URL_SB && KEY);
export const sb = configOk ? createClient(URL_SB, KEY, { auth: { persistSession: true, detectSessionInUrl: true } }) : null;
