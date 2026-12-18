import "./style.css";
import { sb, configOk } from "./supabase.js";
import { S, loadMe, loadAll, ecouter, role } from "./store.js";
import { app } from "./app.js";
import { $, esc, toast } from "./ui.js";
import { pageConnexion, pageLien, lienMail, erreurLien, expiree, sessionTerminee, deconnecter, ecran } from "./auth.js";
import { LOGO_LIGNE } from "./logo.js";
import { ROLE } from "./labels.js";
import { accueil } from "./views/accueil.js";
import { pageScripts } from "./views/scripts.js";
import { equipe, fenetreInvitation } from "./views/equipe.js";
import { signaler } from "./store.js";
import { fiche, fermerFiche, ficheOuverte } from "./views/fiche.js";

const PROD = [["accueil", "Accueil"], ["scripts", "Scripts"], ["ftv", "FTV"], ["planning", "Planning"], ["depouillement", "Dépouillement"], ["equipe", "Équipe"]];
const TABS = {
  admin: PROD,
  prod: PROD,
  auteur: [["accueil", "Accueil"], ["scripts", "Scripts"], ["mes", "Mes scripts"]],
  ftv: [["accueil", "Accueil"], ["ftv", "FTV"]],
};
const aVenir = (titre, quoi) => el => {
  el.innerHTML = `<header><h1>${titre}<small>Page à venir</small></h1></header>
    <section class="col avenir"><h3>On y travaille</h3><p class="hint">${quoi}</p></section>`;
  el.onclick = el.onkeydown = null;
};
const VIEWS = {
  accueil, scripts: pageScripts("scripts"), ftv: pageScripts("ftv"), mes: pageScripts("mes"), equipe,
  planning: aVenir("Planning", "Les sessions de tournage, jour par jour. En attendant, la session d'une fiche se règle dans sa fiche."),
  depouillement: aVenir("Dépouillement", "Séquences, rôles, décors et accessoires de chaque script."),
};
let started = false, channel = null;

function vue() {
  const ok = TABS[role()].map(t => t[0]);
  const v = location.hash.slice(1);
  return ok.includes(v) ? v : "accueil";
}

function shell() {
  const v = vue(), ini = (S.me.nom || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  $("app").innerHTML = `<nav class="top"><div class="wrap">
      <a class="brand" href="#accueil" aria-label="Splash, accueil">${LOGO_LIGNE}</a>
      <div class="tabs">${TABS[role()].map(([k, t]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ""}>${t}${k === "equipe" ? `<span class="badge" id="bdg"></span>` : ""}</a>`).join("")}</div>
      <span class="acts">${["auteur", "ftv"].includes(role()) ? `<button class="btn ghost mini" id="dInv">Demander une invitation</button>` : ""}<button class="btn ghost mini" id="sig">Signaler un problème</button></span>
      <span class="me"><span class="live" title="Mises à jour en direct"></span><span class="av">${esc(ini)}</span>${esc(S.me.nom)} · ${ROLE[role()]}<button id="out">Déconnexion</button></span>
    </div></nav><div class="wrap" id="view"></div>`;
  $("out").onclick = async () => { await deconnecter(); location.hash = ""; location.reload(); };
  $("sig").onclick = fenetreSignalement;
  if ($("dInv")) $("dInv").onclick = fenetreInvitation;
  render();
}

function render() {
  if (!S.me?.actif) return;
  const v = vue();
  document.querySelectorAll(".tabs a").forEach(a => a.getAttribute("href") === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  VIEWS[v]($("view"));
  const live = document.querySelector(".live");
  if (live) live.classList.toggle("off", !document.body.dataset.live);
  if (ficheOuverte()) fiche(ficheOuverte(), true);
  const bdg = $("bdg"), n = role() === "admin" || role() === "prod" ? S.invitations.filter(i => i.statut === "demandee" && (role() === "admin" || ["auteur", "ftv"].includes(i.role))).length : 0;
  if (bdg) { bdg.textContent = n || ""; bdg.title = n ? `${n} demande${n > 1 ? "s" : ""} d'invitation` : ""; }
}

// « Signaler un problème » : titre, description, fichier ; l'heure, la page et la personne sont ajoutées par le serveur.
function fenetreSignalement() {
  const d = $("dlg");
  d.innerHTML = `<form id="sf"><h2>Signaler un problème</h2>
    <p class="hint">Ton message part à l'équipe Splash avec ton nom, l'heure et la page où tu es.</p>
    <label class="lab" for="sT">Titre</label><input type="text" id="sT" required maxlength="200" style="width:100%" placeholder="Ex. : impossible d'ajouter un commentaire">
    <label class="lab" for="sD">Description</label><textarea id="sD" rows="6" class="resume" placeholder="Ce que tu faisais, ce qui s'est passé, ce que tu attendais"></textarea>
    <label class="lab" for="sF">Fichier <span class="hint">(facultatif, 4 Mo maximum : capture d'écran, PDF…)</span></label><input type="file" id="sF">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="sC">Annuler</button><button class="btn" id="sB">Envoyer</button></div></form>`;
  d.showModal();
  $("sC").onclick = () => d.close();
  $("sf").onsubmit = async ev => {
    ev.preventDefault();
    const f = $("sF").files[0];
    if (f && f.size > 4 * 1024 * 1024) return toast("Fichier trop lourd : 4 Mo maximum.", true);
    $("sB").disabled = true; $("sB").textContent = "Envoi…";
    const fichier = f ? { nom: f.name, type: f.type, base64: await new Promise((ok, ko) => {
      const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(f); }) } : null;
    const r = await signaler({ titre: $("sT").value.trim(), description: $("sD").value.trim(), page: location.href, navigateur: navigator.userAgent, fichier });
    if (r) d.close(); else { $("sB").disabled = false; $("sB").textContent = "Envoyer"; }
  };
}

app.rerender = render;
app.refresh = async () => { await loadAll(); render(); };
app.openFiche = id => fiche(id);

const login = msg => pageConnexion(boot, msg);

function attente() {
  $("app").innerHTML = ecran(`<form><h1>Presque…</h1>
    <p>Ton compte <b>${esc(S.me.email)}</b> est créé. La prod doit maintenant l'activer et te donner ton profil (auteur·e, prod ou FTV).</p>
    <p class="hint">Recharge cette page une fois prévenu·e.</p>
    <button type="button" class="btn ghost" id="out">Se déconnecter</button></form>`);
  $("out").onclick = async () => { await deconnecter(); location.reload(); };
}

let booting = null;
const boot = () => (booting ??= demarrer().finally(() => { booting = null; }));
async function demarrer() {
  if (!configOk) {
    $("app").innerHTML = `<div class="login"><div class="err">Configuration manquante : renseigner VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY (fichier .env.local, ou variables d'environnement Netlify).</div></div>`;
    return;
  }
  const lien = lienMail();
  if (lien) return pageLien(lien, boot);
  const msgLien = erreurLien();
  if (msgLien) return login(`<div class="err">${esc(msgLien)}</div>`);
  const { data: { session } } = await sb.auth.getSession();
  const fin = session ? await sessionTerminee() : null;
  if (fin !== null) { await deconnecter(); started = false; return login(fin ? `<div class="ok">${esc(fin)}</div>` : ""); }
  const me = await loadMe();
  if (!me) { started = false; return login(); }
  if (!me.actif || !me.role) return attente();
  await loadAll();
  shell();
  if (!started) {
    started = true;
    addEventListener("hashchange", () => { fermerFiche(); render(); });
    channel = ecouter(app.refresh);
    addEventListener("focus", () => expiree() ? deconnecter().then(() => location.reload()) : app.refresh());
  }
}

// Les connexions (mot de passe, invitation) relancent boot() elles-mêmes.
sb?.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") { started = false; channel?.unsubscribe(); } });
boot().catch(e => { console.error(e); toast("Erreur de chargement : " + e.message, true); });
