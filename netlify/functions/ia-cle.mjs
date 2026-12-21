// Clé API de l'assistant IA, saisie dans la page Admin.
//   GET    → état : présente ou non, 4 derniers caractères, date (prod et admins)
//   POST   { cle } → vérifie la clé auprès d'Anthropic puis l'enregistre (admins)
//   DELETE → retire la clé (admins)
// La clé va dans public.secrets_serveur, que seule la clé secrète Supabase peut lire :
// elle ne repart jamais vers le navigateur.
import Anthropic from "@anthropic-ai/sdk";
import { appelant, json } from "../lib/commun.mjs";

const NOM = "anthropic";

export default async req => {
  const { sb, moi, erreur } = await appelant(req);
  if (erreur) return erreur;
  if (!["admin", "prod"].includes(moi.role)) return json(403, { error: "Réservé à la prod" });

  if (req.method === "GET") {
    const { data } = await sb.from("secrets_serveur").select("valeur, maj_le").eq("nom", NOM).maybeSingle();
    return json(200, data ? { presente: true, fin: data.valeur.slice(-4), maj_le: data.maj_le } : { presente: false });
  }
  if (moi.role !== "admin") return json(403, { error: "Réservé aux admins" });

  if (req.method === "DELETE") {
    const { error } = await sb.from("secrets_serveur").delete().eq("nom", NOM);
    return error ? json(502, { error: error.message }) : json(200, { ok: true });
  }
  if (req.method !== "POST") return json(405, { error: "Méthode non prise en charge" });

  let cle;
  try { cle = String((await req.json())?.cle || "").trim(); } catch { return json(400, { error: "Requête invalide" }); }
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(cle)) return json(400, { error: "Ce n'est pas une clé API Anthropic (elle commence par sk-ant-)" });
  try {
    await new Anthropic({ apiKey: cle, maxRetries: 1, timeout: 15000 }).models.list({ limit: 1 });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json(400, { error: "Anthropic refuse cette clé : vérifie-la dans la console" });
    if (e instanceof Anthropic.PermissionDeniedError) return json(400, { error: "Cette clé n'a pas les droits nécessaires" });
    return json(502, { error: "Impossible de vérifier la clé pour l'instant : " + (e.message || e) });
  }
  const { error } = await sb.from("secrets_serveur").upsert({ nom: NOM, valeur: cle, maj_le: new Date().toISOString(), maj_par: moi.id });
  return error ? json(502, { error: error.message }) : json(200, { ok: true, fin: cle.slice(-4) });
};
