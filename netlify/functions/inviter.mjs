// Envoi d'une invitation par un admin (tous profils) ou par la prod (auteur·es et FTV, sans signature).
// Seul endroit qui utilise la clé secrète Supabase (variable Netlify
// SUPABASE_SECRET_KEY, jamais préfixée VITE_ : elle ne part pas dans le site).
// Appel : POST /.netlify/functions/inviter  { id }  avec le jeton de l'admin connecté.
import { createClient } from "@supabase/supabase-js";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export default async req => {
  if (req.method !== "POST") return json(405, { error: "POST attendu" });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return json(500, { error: "Configuration Netlify incomplète : SUPABASE_SECRET_KEY manquante" });
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // Qui appelle ? Un admin, ou la prod pour les auteur·es et FTV.
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json(401, { error: "Connexion requise" });
  const { data: u, error: eu } = await sb.auth.getUser(jwt);
  if (eu || !u?.user) return json(401, { error: "Session invalide, reconnecte-toi" });
  const { data: moi, error: ep } = await sb.from("profils").select("role, actif").eq("id", u.user.id).maybeSingle();
  // Erreur de lecture = souci de configuration (clé ou droits), pas de profil.
  if (ep) return json(500, { error: "Lecture du profil impossible (" + ep.message + "). Vérifie que SUPABASE_SECRET_KEY est bien la clé sb_secret_… et que la migration 20261219000000 est passée." });
  if (!moi) return json(500, { error: "Profil introuvable avec la clé du serveur. Vérifie que SUPABASE_SECRET_KEY est la clé sb_secret_… (pas la clé publique)." });
  if (!moi.actif || !["admin", "prod"].includes(moi.role)) return json(403, { error: "Réservé aux admins et à la prod" });
  const admin = moi.role === "admin";

  let id;
  try { id = Number((await req.json())?.id); } catch { return json(400, { error: "Requête invalide" }); }
  const { data: inv } = await sb.from("invitations").select("*").eq("id", id).maybeSingle();
  if (!inv) return json(404, { error: "Invitation introuvable" });
  if (!["demandee", "envoyee"].includes(inv.statut)) return json(409, { error: "Invitation déjà traitée" });
  if (!admin && !["auteur", "ftv"].includes(inv.role)) return json(403, { error: "La prod invite les auteur·es et FTV ; les autres profils passent par un admin" });
  if (!admin && inv.auteur_id) return json(403, { error: "La signature d'auteur·e se lie par un admin" });

  // Statut « envoyee » AVANT l'envoi : c'est lui qui donne son profil au compte créé.
  const avant = { statut: inv.statut, traite_par: inv.traite_par, envoyee_le: inv.envoyee_le };
  await sb.from("invitations").update({ statut: "envoyee", traite_par: u.user.id, envoyee_le: new Date().toISOString() }).eq("id", id);

  const site = process.env.URL || new URL(req.url).origin;
  const { error } = await sb.auth.admin.inviteUserByEmail(inv.email, { redirectTo: site, data: inv.nom ? { nom: inv.nom } : {} });
  if (!error) return json(200, { ok: true });

  // La personne a déjà un compte : on lui applique directement le profil.
  if (error.code === "email_exists" || /already/i.test(error.message || "")) {
    const { data: ps } = await sb.from("profils").select("id, email, role, protege").ilike("email", inv.email);
    const p = (ps || []).find(x => (x.email || "").toLowerCase() === inv.email.toLowerCase());
    if (p && (p.protege || (!admin && ["admin", "prod"].includes(p.role)))) {
      await sb.from("invitations").update(avant).eq("id", id);
      return json(409, { error: p.protege ? "Ce compte est protégé : son profil ne change pas" : "Ce compte est prod ou admin : seul un admin peut changer son profil" });
    }
    if (p) {
      const { error: e2 } = await sb.from("profils").update({ role: inv.role, actif: true }).eq("id", p.id);
      if (!e2) {
        if (inv.auteur_id) await sb.from("auteur_membres").upsert({ auteur_id: inv.auteur_id, profil_id: p.id }, { ignoreDuplicates: true });
        await sb.from("invitations").update({ statut: "acceptee", acceptee_le: new Date().toISOString() }).eq("id", id);
        return json(200, { ok: true, existant: true });
      }
    }
  }
  await sb.from("invitations").update(avant).eq("id", id);
  return json(502, { error: "Envoi impossible : " + (error.message || "erreur inconnue") });
};
