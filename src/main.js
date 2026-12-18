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
import { equipe } from "./views/equipe.js";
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
      <span class="me"><span class="live" title="Mises à jour en direct"></span><span class="av">${esc(ini)}</span>${esc(S.me.nom)} · ${ROLE[role()]}<button id="out">Déconnexion</button></span>
    </div></nav><div class="wrap" id="view"></div>`;
  $("out").onclick = async () => { await deconnecter(); location.hash = ""; location.reload(); };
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
