import { S, ep, isProd, isAuteur, isFtv, auteurNom, nomsAuteurs, estMien, enAttente, dernierEnvoi, tournageDe, flags, deadlineEnCours, majEpisode, envoyer, versionsDe } from "../store.js";
import { FTV, ETAPE, ETAPES, BAR } from "../labels.js";
import { $, esc, fd, days, today } from "../ui.js";
import { app } from "../app.js";

const ouvert = {};
const visibles = () => S.episodes.filter(e => !e.archive && e.etape !== "monte");
const aRetravailler = e => e.statut_ftv === "a_retravailler" || (e.statut_m4 === "a_retravailler" && e.statut_ftv !== "refuse");
const proche = e => { const d = deadlineEnCours(e); return d && days(today(), d) <= 7; };

// « À traiter » : ce qui attend la personne connectée.
const BLOCS = {
  prod: [
    { k: "dl", h: "Deadlines", hint: "Dépassées ou dans les 7 jours.", fn: proche, hot: 1 },
    { k: "ret", h: "À retravailler", hint: "Quelqu'un doit reprendre le texte.", fn: aRetravailler, hot: 1 },
    { k: "lec", h: "En lecture chez FTV", hint: "Envoyés, on attend leur retour.", fn: enAttente },
    { k: "scr", h: "Acceptés, à scripter", hint: "Pitch validé par FTV, pas encore de script.", fn: e => e.etape === "pitch" && e.statut_ftv === "accepte" },
    { k: "pla", h: "Acceptés, à planifier", hint: "Script validé, pas encore de session de tournage.", fn: e => e.etape === "script" && e.statut_ftv === "accepte" && !tournageDe(e.id) },
    { k: "cor", h: "À corriger", hint: "Statut manquant ou script sans lien Google Doc.", fn: e => flags(e).length > 0 }],
  auteur: [
    { k: "ret", h: "À retravailler", hint: "Retour reçu : à toi de jouer.", fn: e => estMien(e) && aRetravailler(e), hot: 1 },
    { k: "dl", h: "Mes deadlines", hint: "Dépassées ou dans les 7 jours.", fn: e => estMien(e) && proche(e), hot: 1 },
    { k: "scr", h: "Pitchs acceptés à scripter", hint: "Dépose ta V1 dans la fiche.", fn: e => estMien(e) && e.etape === "pitch" && e.statut_ftv === "accepte" },
    { k: "lec", h: "Chez FTV", hint: "Tes textes envoyés, en attente de réponse.", fn: e => estMien(e) && enAttente(e) }],
  ftv: [
    { k: "lec", h: "À lire", hint: "Envoyés par M4, en attente de votre retour.", fn: enAttente, hot: 1 },
    { k: "ret", h: "Demandés à retravailler", hint: "Une nouvelle version vous sera renvoyée.", fn: e => e.statut_ftv === "a_retravailler" }],
};

// Déposer une fiche dans une colonne « À traiter » = lui donner l'état de cette colonne.
const DEPOT = {
  dl: e => choisirDeadline(e),
  ret: e => majEpisode(e.id, { statut_m4: "a_retravailler" }, `${e.titre} → à retravailler`),
  lec: async e => { if (enAttente(e)) return null; if (e.statut_m4 === "a_retravailler") await majEpisode(e.id, { statut_m4: "accepte" });
    const v = versionsDe(e.id).at(-1); return envoyer(e, v?.id ?? null, null); },
  scr: e => majEpisode(e.id, { etape: "pitch", statut_ftv: "accepte", statut_m4: "accepte" }, `${e.titre} → pitch accepté, à scripter`),
  pla: e => majEpisode(e.id, { etape: "script", statut_ftv: "accepte", statut_m4: "accepte" }, `${e.titre} → script accepté, à planifier`),
};
function choisirDeadline(e) {
  return new Promise(res => {
    const dlg = $("dlg");
    dlg.innerHTML = `<form id="dlf"><h2>Deadline</h2><p class="hint">${esc(e.titre)} · étape ${esc(ETAPE[e.etape])}</p>
      <input type="date" id="dlD" value="${e.deadline || ""}" required>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="dlX">Annuler</button><button class="btn">Enregistrer</button></div></form>`;
    dlg.showModal();
    $("dlX").onclick = () => { dlg.close(); res(null); };
    $("dlf").onsubmit = async ev => { ev.preventDefault(); const d = $("dlD").value; dlg.close(); res(await majEpisode(e.id, { deadline: d, deadline_etape: e.etape }, "Deadline enregistrée")); };
  });
}
function glisser(el) {
  let id = null;
  el.ondragstart = ev => {
    const c = ev.target.closest?.(".card[draggable]"); if (!c) return;
    id = +c.dataset.ep; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(id));
    requestAnimationFrame(() => c.classList.add("drag"));
    el.querySelectorAll("[data-bloc]").forEach(k => k.classList.toggle("no", !DEPOT[k.dataset.bloc] || c.closest("[data-bloc]") === k));
  };
  el.ondragend = () => { id = null; el.querySelectorAll(".drag,.over,.no").forEach(x => x.classList.remove("drag", "over", "no")); };
  el.ondragover = ev => {
    const k = ev.target.closest?.("[data-bloc]"); if (!k || id === null || k.classList.contains("no")) return;
    ev.preventDefault(); ev.dataTransfer.dropEffect = "move";
    el.querySelectorAll("[data-bloc].over").forEach(x => x !== k && x.classList.remove("over")); k.classList.add("over");
  };
  el.ondragleave = ev => { const k = ev.target.closest?.("[data-bloc]"); if (k && !k.contains(ev.relatedTarget)) k.classList.remove("over"); };
  el.ondrop = async ev => {
    const k = ev.target.closest?.("[data-bloc]"); if (!k || id === null || k.classList.contains("no")) return;
    ev.preventDefault();
    const e = ep(id); id = null;
    el.querySelectorAll(".over,.no,.drag").forEach(x => x.classList.remove("over", "no", "drag"));
    if (e && await DEPOT[k.dataset.bloc](e)) app.refresh();
  };
}

function carte(e, k) {
  const v = dernierEnvoi(e.id), d = deadlineEnCours(e);
  let s = "";
  if (k === "dl") s = `<span class="who${days(today(), d) < 0 ? " late" : ""}">${days(today(), d) < 0 ? "en retard · " : ""}${fd(d)} · ${ETAPE[e.etape]}</span>`;
  if (k === "ret" && isProd()) s = `<span class="who">${e.qui_retravaille ? "→ " + esc(auteurNom(e.qui_retravaille)) : "Personne n'est assigné"}</span>`;
  if (k === "lec") s = `<span class="who">${v?.envoye_le ? "depuis " + days(v.envoye_le) + " j" : "date d'envoi inconnue"}</span>`;
  if (k === "cor") s = `<span class="who">${esc(flags(e)[0])}</span>`;
  if (k !== "dl" && proche(e)) s += `<span class="who${days(today(), d) < 0 ? " late" : ""}">deadline ${fd(d)}</span>`;
  return `<button class="card" data-ep="${e.id}"${isProd() ? ' draggable="true"' : ""}><div class="t">${esc(e.titre)}</div><div class="s"><span>${esc(e.code)}</span><span>${esc(nomsAuteurs(e))}</span>${s}</div></button>`;
}

// Une fiche n'apparaît que dans une colonne : l'état du texte d'abord, puis la deadline, puis « À corriger ».
// (Une deadline proche reste visible sur la carte, quelle que soit sa colonne.)
const PRIORITE = ["ret", "lec", "scr", "pla", "dl", "cor"];
function aTraiter() {
  const blocs = BLOCS[isProd() ? "prod" : isAuteur() ? "auteur" : "ftv"];
  const ordre = blocs.slice().sort((a, b) => PRIORITE.indexOf(a.k) - PRIORITE.indexOf(b.k));
  const place = new Map();
  visibles().filter(e => e.etape !== "refuse").forEach(e => { const c = ordre.find(c => c.fn(e)); if (c) place.set(e.id, c.k); });
  const tri = (k, L) => k === "dl" ? L.sort((a, b) => deadlineEnCours(a).localeCompare(deadlineEnCours(b))) : L;
  return blocs.map(c => {
    const L = tri(c.k, visibles().filter(e => place.get(e.id) === c.k)), rest = L.length - 4;
    return `<section class="col${c.hot && L.length ? " hot" : ""}" data-bloc="${c.k}"><h3>${c.h}<b>${L.length}</b></h3><p class="hint">${c.hint}</p>
      ${L.slice(0, ouvert[c.k] ? 9999 : 4).map(e => carte(e, c.k)).join("") || `<p class="hint">Rien ici.</p>`}
      ${rest > 0 ? `<button class="more" data-more="${c.k}">${ouvert[c.k] ? "Réduire" : rest === 1 ? "Voir l'autre" : `Voir les ${rest} autres`}</button>` : ""}</section>`;
  }).join("");
}

function stats() {
  const L = visibles(), n = L.length || 1;
  const parEtape = ETAPES.map(k => [k, L.filter(e => e.etape === k).length]);
  const cF = {}; L.forEach(e => cF[e.statut_ftv] = (cF[e.statut_ftv] || 0) + 1);
  const ks = Object.keys(FTV).filter(k => cF[k]);
  const env = S.envois.filter(v => v.envoye_le && v.retour_le);
  const moy = env.length ? Math.round(env.reduce((s, v) => s + days(v.envoye_le, v.retour_le), 0) / env.length) : null;
  const tuile = (h, v, sous = "") => `<section class="col tile"><span class="hint">${h}</span><b>${v}</b>${sous ? `<span class="hint">${sous}</span>` : ""}</section>`;
  return `<div class="tiles">
      ${tuile(isFtv() ? "Textes reçus" : "Fiches au total", L.length)}
      ${isFtv() ? "" : tuile("Acceptés par FTV", cF.accepte || 0, Math.round((cF.accepte || 0) / n * 100) + " %")}
      ${tuile("En lecture chez FTV", L.filter(enAttente).length)}
      ${isFtv() ? "" : tuile("Diffusés", L.filter(e => e.etape === "diffuse").length)}
      ${isProd() ? tuile("Délai moyen de réponse FTV", moy === null ? "—" : moy + " j", env.length ? `sur ${env.length} retours datés` : "") : ""}</div>
    <div class="fun">
      <section class="col"><h3>Par étape<b>${L.length}</b></h3>
        ${parEtape.map(([k, c]) => `<div class="ar"><span>${ETAPE[k]}</span><span class="b"><span style="width:${c / n * 100}%;background:var(--blue)"></span></span><span class="n">${c}</span></div>`).join("")}</section>
      <section class="col"><h3>Statut FTV<b>${L.length}</b></h3>
        <div class="bar">${ks.map(k => `<span style="width:${cF[k] / n * 100}%;background:${BAR[k]};color:${k === "pas_envoye" ? "var(--ink)" : "var(--panel)"}" title="${FTV[k]} : ${cF[k]}">${cF[k] / n > .06 ? cF[k] : ""}</span>`).join("")}</div>
        <div class="leg">${ks.map(k => `<span><i style="background:${BAR[k]}"></i>${FTV[k]} ${cF[k]}</span>`).join("")}</div></section></div>`;
}

export function accueil(el) {
  const jour = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const prenom = (S.me.nom || "").split(/\s+/)[0];
  el.innerHTML = `<header><h1>${esc(jour.charAt(0).toUpperCase() + jour.slice(1))}<small>Bonjour ${esc(prenom)} 👋</small></h1></header>
    <h2>À traiter${isProd() ? `<small class="hint" style="font-weight:400;margin-left:10px">Glisse une fiche dans une autre colonne pour changer son statut.</small>` : ""}</h2><div class="board">${aTraiter()}</div>
    <h2>Avancement</h2>${stats()}<div style="height:48px"></div>`;
  el.onclick = e => {
    const c = e.target.closest("[data-ep]"); if (c) return app.openFiche(+c.dataset.ep);
    const m = e.target.closest("[data-more]"); if (m) { ouvert[m.dataset.more] = !ouvert[m.dataset.more]; accueil(el); }
  };
  el.onkeydown = null;
  if (isProd()) glisser(el);
}
