// Une demande d'invitation vient d'être faite : un mail part à chaque admin actif.
// Appel : POST /.netlify/functions/demande  { id }  avec le jeton de la personne qui demande.
import { appelant, json, envoyerMail, gabarit, bouton, esc, site } from "../lib/commun.mjs";

const ROLE = { admin: "Admin", prod: "Prod M4", auteur: "Auteur·e", ftv: "FTV" };

export default async req => {
  if (req.method !== "POST") return json(405, { error: "POST attendu" });
  const { sb, moi, erreur } = await appelant(req);
  if (erreur) return erreur;
  let id;
  try { id = Number((await req.json())?.id); } catch { return json(400, { error: "Requête invalide" }); }

  const { data: inv } = await sb.from("invitations").select("*").eq("id", id).maybeSingle();
  if (!inv || inv.demande_par !== moi.id) return json(404, { error: "Demande introuvable" });
  if (inv.statut !== "demandee") return json(409, { error: "Demande déjà traitée" });
  if (inv.notifie_le) return json(200, { ok: true, deja: true });

  const { data: admins } = await sb.from("profils").select("email").eq("role", "admin").eq("actif", true);
  const to = (admins || []).map(a => a.email).filter(Boolean);
  if (!to.length) return json(500, { error: "Aucun admin actif à prévenir" });

  const s = site(req);
  const corps = `<p style="margin:0 0 12px;line-height:1.5"><b>${esc(moi.nom || moi.email)}</b> demande une invitation sur Splash :</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.6">
      <tr><td style="color:#5b6f77;padding-right:14px">Email</td><td><b>${esc(inv.email)}</b></td></tr>
      ${inv.nom ? `<tr><td style="color:#5b6f77;padding-right:14px">Nom</td><td>${esc(inv.nom)}</td></tr>` : ""}
      <tr><td style="color:#5b6f77;padding-right:14px">Profil</td><td>${ROLE[inv.role] || esc(inv.role)}</td></tr>
      ${inv.message ? `<tr><td style="color:#5b6f77;padding-right:14px;vertical-align:top">Précisions</td><td>${esc(inv.message)}</td></tr>` : ""}
    </table>${bouton(s + "/#equipe", "Voir la demande")}`;
  try {
    await envoyerMail({ to, replyTo: moi.email, subject: `Splash · demande d'invitation pour ${inv.email}`,
      html: gabarit("Nouvelle demande d'invitation", corps, s),
      text: `${moi.nom || moi.email} demande une invitation pour ${inv.email} (${ROLE[inv.role] || inv.role}).${inv.message ? "\nPrécisions : " + inv.message : ""}\n${s}/#equipe` });
  } catch (e) {
    return json(502, { error: "Demande enregistrée, mais le mail aux admins n'est pas parti : " + e.message });
  }
  await sb.from("invitations").update({ notifie_le: new Date().toISOString() }).eq("id", id);
  return json(200, { ok: true });
};
