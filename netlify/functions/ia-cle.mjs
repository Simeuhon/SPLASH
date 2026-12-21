// Clé API de l'assistant IA, saisie dans la page Admin.
//   GET    → état : présente ou non, 4 derniers caractères, date (prod et admins)
//   POST   { cle } → vérifie la clé auprès d'Anthropic puis l'enregistre (admins)
//   DELETE → retire la clé (admins)
// La clé va dans public.secrets_serveur, que seule la clé secrète Supabase peut lire :
// elle ne repart jamais vers le navigateur.
import { Anthropic, clientIA, MODES } from "../lib/ia.mjs";
import { appelant, json } from "../lib/commun.mjs";

const NOM = "anthropic";

export default async req => {
  const { sb, moi, erreur } = await appelant(req);
  if (erreur) return erreur;
  if (!["admin", "prod"].includes(moi.role)) return json(403, { error: "Réservé à la prod" });

  if (req.method === "GET") {
    const { data, error } = await sb.from("secrets_serveur").select("valeur, maj_le").eq("nom", NOM).maybeSingle();
    if (error) return json(200, { presente: false, erreur: "Coffre à clé illisible : " + error.message + " (la requête n9 a-t-elle été lancée dans Supabase ?)" });
    return json(200, data ? { presente: true, fin: data.valeur.slice(-4), maj_le: data.maj_le } : { presente: false });
  }
  if (moi.role !== "admin") return json(403, { error: "Réservé aux admins" });

  if (req.method === "DELETE") {
    const { error } = await sb.from("secrets_serveur").delete().in("nom", [NOM, NOM + "_mode"]);
    return error ? json(502, { error: error.message }) : json(200, { ok: true });
  }
  if (req.method !== "POST") return json(405, { error: "Méthode non prise en charge" });

  let cle;
  try { cle = String((await req.json())?.cle || "").trim(); } catch { return json(400, { error: "Requête invalide" }); }
  if (!/^sk-ant-[A-Za-z0-9_-]{10,}$/.test(cle)) return json(400, { error: "Ce n'est pas une clé API Anthropic (elle commence par sk-ant-, sans espace)" });
  // Une clé API classique passe par l'en-tête x-api-key ; certains jetons passent par « Authorization: Bearer ».
  // On essaie les deux et on retient celui qu'Anthropic accepte.
  let mode = null, dernier = null;
  for (const m of MODES) {
    try {
      await clientIA(cle, m, { maxRetries: 1, timeout: 15000 }).models.list({ limit: 1 });
      mode = m; break;
    } catch (e) {
      dernier = e;
      if (!(e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)) break;
    }
  }
  if (!mode) {
    const detail = dernier?.error?.error?.message || dernier?.message || String(dernier);
    if (dernier instanceof Anthropic.AuthenticationError) return json(400, { error: "Anthropic refuse cette clé (" + detail + "). Il faut une clé API créée dans console.anthropic.com › API keys (elle commence par sk-ant-api03-)." });
    if (dernier instanceof Anthropic.PermissionDeniedError) return json(400, { error: "Cette clé n'a pas les droits nécessaires (" + detail + ")" });
    return json(502, { error: "Impossible de vérifier la clé pour l'instant : " + detail });
  }
  const now = new Date().toISOString();
  const { error } = await sb.from("secrets_serveur").upsert([{ nom: NOM, valeur: cle, maj_le: now, maj_par: moi.id }, { nom: NOM + "_mode", valeur: mode, maj_le: now, maj_par: moi.id }]);
  return error ? json(502, { error: "Clé valide mais non enregistrée : " + error.message + (/secrets_serveur/.test(error.message) ? " (la requête n9 a-t-elle été lancée dans Supabase ?)" : "") }) : json(200, { ok: true, fin: cle.slice(-4) });
};
