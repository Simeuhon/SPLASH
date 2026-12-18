// Suppression définitive d'un compte par un admin (depuis la section « Désactivés » d'Équipe).
// Appel : POST /.netlify/functions/supprimer  { id }  avec le jeton de l'admin connecté.
// Conditions : compte désactivé, non protégé, pas soi-même. Le compte de connexion est effacé,
// le profil part avec lui ; notes, envois et historique restent, sans nom.
import { appelant, json } from "../lib/commun.mjs";

export default async req => {
  if (req.method !== "POST") return json(405, { error: "POST attendu" });
  const { sb, moi, erreur } = await appelant(req);
  if (erreur) return erreur;
  if (moi.role !== "admin") return json(403, { error: "Réservé aux admins" });

  let id;
  try { id = String((await req.json())?.id || ""); } catch { return json(400, { error: "Requête invalide" }); }
  if (!id || id === moi.id) return json(400, { error: "On ne supprime pas son propre compte" });

  const { data: p } = await sb.from("profils").select("id, nom, email, actif, protege").eq("id", id).maybeSingle();
  if (!p) return json(404, { error: "Compte introuvable" });
  if (p.protege) return json(409, { error: "Ce compte est protégé : il ne peut pas être supprimé" });
  if (p.actif) return json(409, { error: "Désactive le compte avant de le supprimer" });

  const { error } = await sb.auth.admin.deleteUser(id);
  if (error && !/not.?found/i.test(error.message || "")) return json(502, { error: "Suppression impossible : " + error.message });
  // Profil sans compte de connexion (ou déjà parti) : on l'efface directement.
  const { error: e2 } = await sb.from("profils").delete().eq("id", id);
  if (e2) return json(502, { error: "Suppression impossible : " + e2.message });
  // Les invitations en cours pour cet email sont closes.
  if (p.email) await sb.from("invitations").update({ statut: "annulee" }).ilike("email", p.email).in("statut", ["demandee", "envoyee"]);
  return json(200, { ok: true });
};
