// « Signaler un problème » : mail au destinataire SIGNALEMENT_A (variable Netlify),
// avec titre, description, pièce jointe facultative, la personne, l'heure et la page.
// Appel : POST /.netlify/functions/signaler  { titre, description, page, navigateur, fichier?: { nom, type, base64 } }
import { appelant, json, envoyerMail, gabarit, esc, site, diagnostic, manquantes } from "../lib/commun.mjs";

const ROLE = { admin: "Admin", prod: "Prod M4", auteur: "Auteur·e", ftv: "FTV" };
const MAX = 4 * 1024 * 1024;  // 4 Mo : limite des fonctions Netlify (6 Mo en base64)

export default async req => {
  // GET : quelles variables Netlify la fonction voit (présentes ou non, sans leur valeur).
  if (req.method === "GET") return json(200, { variables: diagnostic() });
  if (req.method !== "POST") return json(405, { error: "POST attendu" });
  const { moi, erreur } = await appelant(req);
  if (erreur) return erreur;
  const m = manquantes(["SIGNALEMENT_A", "SMTP_USER", "SMTP_PASS"]);
  if (m.length) return json(500, { error: "Configuration Netlify incomplète : " + m.join(", ") + " manquant(s). Vérifie leur nom, leur portée (Functions) et redéploie." });
  const dest = process.env.SIGNALEMENT_A.trim();

  let b;
  try { b = await req.json(); } catch { return json(400, { error: "Requête invalide (fichier trop lourd ?)" }); }
  const titre = String(b?.titre || "").trim().slice(0, 200), description = String(b?.description || "").trim().slice(0, 10000);
  if (!titre) return json(400, { error: "Il manque un titre" });

  const attachments = [];
  if (b.fichier?.base64) {
    const contenu = Buffer.from(b.fichier.base64, "base64");
    if (contenu.length > MAX) return json(413, { error: "Fichier trop lourd (4 Mo maximum)" });
    attachments.push({ filename: String(b.fichier.nom || "piece-jointe").slice(0, 120), content: contenu, contentType: b.fichier.type || undefined });
  }

  const quand = new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full", timeStyle: "medium" });
  const s = site(req);
  const ligne = (k, v) => `<tr><td style="color:#5b6f77;padding-right:14px;vertical-align:top;white-space:nowrap">${k}</td><td>${v}</td></tr>`;
  const corps = `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.6;margin-bottom:16px">
      ${ligne("Par", `<b>${esc(moi.nom || "")}</b> · ${esc(moi.email)} · ${ROLE[moi.role] || esc(moi.role)}`)}
      ${ligne("Quand", esc(quand))}
      ${ligne("Page", esc(b.page || ""))}
      ${ligne("Navigateur", `<span style="font-size:13px;color:#5b6f77">${esc(String(b.navigateur || "").slice(0, 300))}</span>`)}
      ${attachments.length ? ligne("Pièce jointe", esc(attachments[0].filename)) : ""}
    </table>
    <div style="background:#f2f9fb;border-radius:10px;padding:14px 16px;white-space:pre-wrap;line-height:1.5">${esc(description) || "<i>Pas de description.</i>"}</div>`;
  try {
    await envoyerMail({ to: dest, replyTo: moi.email, subject: `Splash · problème signalé : ${titre}`, attachments,
      html: gabarit(esc(titre), corps, s),
      text: `${titre}\n\nPar : ${moi.nom} <${moi.email}> (${ROLE[moi.role] || moi.role})\nQuand : ${quand}\nPage : ${b.page || ""}\n\n${description}` });
  } catch (e) {
    return json(502, { error: "Envoi impossible : " + e.message });
  }
  return json(200, { ok: true });
};
