// Outils partagés par les fonctions Netlify.
// Variables Netlify (jamais préfixées VITE_, elles ne partent pas dans le site) :
//   SUPABASE_SECRET_KEY            clé sb_secret_…
//   SMTP_USER, SMTP_PASS           compte Gmail d'envoi et son mot de passe d'application
//   MAIL_FROM                      expéditeur affiché, ex. « Splash <splash@…> » (alias du compte)
//   SIGNALEMENT_A                  destinataire des « Signaler un problème »
//   SMTP_HOST, SMTP_PORT           facultatifs (smtp.gmail.com, 587 par défaut)
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

// Variables attendues ; le diagnostic dit seulement si elles sont présentes, jamais leur valeur.
const VARIABLES = ["SUPABASE_SECRET_KEY", "SMTP_USER", "SMTP_PASS", "MAIL_FROM", "SIGNALEMENT_A"];
export const diagnostic = () => Object.fromEntries(VARIABLES.map(v => [v, !!process.env[v]?.trim()]));
export const manquantes = noms => noms.filter(v => !process.env[v]?.trim());

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Client Supabase avec la clé secrète + profil de la personne qui appelle (jeton de session).
export async function appelant(req) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return { erreur: json(500, { error: "Configuration Netlify incomplète : SUPABASE_SECRET_KEY manquante" }) };
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return { erreur: json(401, { error: "Connexion requise" }) };
  const { data: u, error: eu } = await sb.auth.getUser(jwt);
  if (eu || !u?.user) return { erreur: json(401, { error: "Session invalide, reconnecte-toi" }) };
  const { data: moi, error: ep } = await sb.from("profils").select("id, nom, email, role, actif").eq("id", u.user.id).maybeSingle();
  if (ep || !moi) return { erreur: json(500, { error: "Profil illisible avec la clé du serveur : vérifie SUPABASE_SECRET_KEY." }) };
  if (!moi.actif) return { erreur: json(403, { error: "Compte inactif" }) };
  return { sb, moi };
}

export async function envoyerMail({ to, subject, html, text, replyTo, attachments }) {
  const user = process.env.SMTP_USER?.trim(), pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const m = manquantes(["SMTP_USER", "SMTP_PASS"]);
  if (m.length) throw new Error("Configuration Netlify incomplète : " + m.join(", ") + " manquant(s) (variables Netlify, puis redéployer)");
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com", port: +(process.env.SMTP_PORT || 587), secure: +(process.env.SMTP_PORT || 587) === 465,
    auth: { user, pass },
  });
  await t.sendMail({ from: process.env.MAIL_FROM?.trim() || user, to, subject, html, text, replyTo, attachments });
}

// Gabarit de mail aux couleurs de Splash.
export const gabarit = (titre, corps, site) => `<!doctype html><html><body style="margin:0;background:#eef8fb;font-family:Nunito,Arial,sans-serif;color:#22323a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef8fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#5AE1FF;padding:20px 28px"><img src="${site}/logo-mail.png" alt="Splash" height="36" style="display:block;height:36px"></td></tr>
<tr><td style="padding:24px 28px 28px"><h1 style="margin:0 0 14px;font-size:22px;color:#35474E">${titre}</h1>${corps}</td></tr>
</table></td></tr></table></body></html>`;
export const bouton = (lien, texte) => `<p style="margin:22px 0 0"><a href="${lien}" style="display:inline-block;background:#35474E;color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px">${texte}</a></p>`;
export const site = req => process.env.URL || new URL(req.url).origin;
