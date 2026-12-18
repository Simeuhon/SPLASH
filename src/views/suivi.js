import { S, isProd, isAuteur, isFtv, auteurNom, estMien, enAttente, dernierEnvoi, tournageDe, session, flags, creerEpisode, proposerPitch } from "../store.js";
import { FTV, M4, ETAPE, BAR } from "../labels.js";
import { $, esc, chip, fd, fdl, days, norm } from "../ui.js";
import { app } from "../app.js";

const F = { q: "", et: "", rd: "", au: "", ft: "", sk: "id", sd: 1 };
const ouvert = {};
const visibles = () => S.episodes.filter(e => !e.archive);
const aRetravailler = e => e.statut_ftv === "a_retravailler" || (e.statut_m4 === "a_retravailler" && e.statut_ftv !== "refuse");

const COLS = {
  prod: [
    { k: "lec", h: "En lecture chez FTV", hint: "Envoyés, on attend leur retour.", fn: enAttente },
    { k: "ret", h: "À retravailler", hint: "Quelqu'un doit reprendre le texte.", fn: aRetravailler, hot: 1 },
    { k: "scr", h: "Acceptés, à scripter", hint: "Pitch validé par FTV, pas encore de script.", fn: e => e.etape === "pitch" && e.statut_ftv === "accepte" },
    { k: "pla", h: "Acceptés, à planifier", hint: "Script validé, pas encore de session de tournage.", fn: e => e.etape === "script" && e.statut_ftv === "accepte" && !tournageDe(e.id) },
    { k: "cor", h: "À corriger", hint: "Statut manquant ou script sans lien Google Doc.", fn: e => flags(e).length > 0 }],
  auteur: [
    { k: "ret", h: "À retravailler", hint: "Retour reçu : à toi de jouer.", fn: e => aRetravailler(e) && estMien(e), hot: 1 },
    { k: "lec", h: "Chez FTV", hint: "Envoyés, en attente de réponse.", fn: enAttente },
    { k: "scr", h: "Pitchs acceptés à scripter", hint: "Dépose ta V1 dans la fiche.", fn: e => e.etape === "pitch" && e.statut_ftv === "accepte" },
    { k: "tou", h: "Programmés au tournage", hint: "Avec la session et le jour.", fn: e => !!tournageDe(e.id) }],
  ftv: [
    { k: "lec", h: "À lire", hint: "Envoyés par M4, en attente de votre retour.", fn: enAttente, hot: 1 },
    { k: "acc", h: "Acceptés", hint: "Ce que vous avez validé.", fn: e => e.statut_ftv === "accepte" },
    { k: "ret", h: "Demandés à retravailler", hint: "Une nouvelle version vous sera renvoyée.", fn: e => e.statut_ftv === "a_retravailler" }],
};

function carte(e, k) {
  let s = "";
  const v = dernierEnvoi(e.id), t = tournageDe(e.id);
  if (k === "ret" && isProd()) s = `<span class="who">${e.qui_retravaille ? "→ " + esc(auteurNom(e.qui_retravaille)) : "Personne n'est assigné"}</span>`;
  if (k === "lec") s = `<span class="who">${v?.envoye_le ? "depuis " + days(v.envoye_le) + " j" : "date d'envoi inconnue"}</span>`;
  if (k === "cor") s = `<span class="who">${esc(flags(e)[0])}</span>`;
  if (k === "tou" && t) s = `<span class="who">${esc(session(t.session_id)?.nom || "")}${t.jour ? " · " + fdl(t.jour) : ""}</span>`;
  return `<button class="card" data-ep="${e.id}"><div class="t">${esc(e.titre)}</div><div class="s"><span>${esc(e.code)}</span><span>${esc(auteurNom(e.auteur_id))}</span>${s}</div></button>`;
}

function board() {
  const role = isProd() ? "prod" : isAuteur() ? "auteur" : "ftv";
  return COLS[role].map(c => {
    const L = visibles().filter(c.fn), rest = L.length - 4;
    return `<section class="col${c.hot ? " hot" : ""}"><h3>${c.h}<b>${L.length}</b></h3><p class="hint">${c.hint}</p>
      ${L.slice(0, ouvert[c.k] ? 9999 : 4).map(e => carte(e, c.k)).join("") || `<p class="hint">Rien ici.</p>`}
      ${rest > 0 ? `<button class="more" data-more="${c.k}">${ouvert[c.k] ? "Réduire" : rest === 1 ? "Voir l'autre" : `Voir les ${rest} autres`}</button>` : ""}</section>`;
  }).join("");
}

function barres() {
  if (!isProd()) return "";
  return [["script", "Scripts"], ["pitch", "Pitchs"]].map(([et, h]) => {
    const L = S.episodes.filter(e => e.etape === et), c = {};
    L.forEach(e => c[e.statut_ftv] = (c[e.statut_ftv] || 0) + 1);
    const ks = Object.keys(FTV).filter(k => c[k]);
    return `<section class="col"><h3>${h} · statut FTV<b>${L.length}</b></h3><div class="bar">${ks.map(k => `<span style="width:${c[k] / L.length * 100}%;background:${BAR[k]};color:${k === "pas_envoye" ? "var(--ink)" : "var(--panel)"}" title="${FTV[k]} : ${c[k]}">${c[k] / L.length > .06 ? c[k] : ""}</span>`).join("")}</div>
      <div class="leg">${ks.map(k => `<span><i style="background:${BAR[k]}"></i>${FTV[k]} ${c[k]}</span>`).join("")}</div></section>`;
  }).join("");
}

function lignes() {
  const q = norm(F.q);
  const g = e => F.sk === "auteur" ? auteurNom(e.auteur_id) : F.sk === "envoi" ? (dernierEnvoi(e.id)?.envoye_le || "") : e[F.sk] ?? "";
  return visibles().filter(e => (!F.et || e.etape === F.et) && (F.rd === "" || String(e.round_id) === F.rd) && (!F.au || String(e.auteur_id) === F.au)
    && (!F.ft || e.statut_ftv === F.ft) && (!q || norm(e.titre + " " + (e.logline || "") + " " + e.code).includes(q)))
    .sort((a, b) => { const A = g(a), B = g(b); return (A > B ? 1 : A < B ? -1 : 0) * F.sd; });
}

function table() {
  const L = lignes();
  $("cnt").textContent = L.length + " ligne" + (L.length > 1 ? "s" : "");
  document.querySelector("#list tbody").innerHTML = L.map(e => {
    const fl = isProd() ? flags(e) : [], v = dernierEnvoi(e.id);
    return `<tr data-ep="${e.id}" tabindex="0"><td class="id">${esc(e.code)}<br>${ETAPE[e.etape]}</td>
      <td><div class="t">${esc(e.titre)}</div>${e.logline ? `<div class="l">${esc(e.logline)}</div>` : ""}${fl.length ? `<div class="flag">⚠ ${esc(fl.join(" · "))}</div>` : ""}</td>
      <td>${esc(auteurNom(e.auteur_id))}</td><td>${e.round_id ? "R" + e.round_id : "Idée"}</td>
      ${isFtv() ? "" : `<td>${chip(e.statut_m4, M4)}</td>`}<td>${chip(e.statut_ftv)}</td><td>${e.version_courante ? "V" + e.version_courante : ""}</td>
      <td>${v ? (v.envoye_le ? fd(v.envoye_le) : `<span class="ex">inconnue</span>`) : ""}</td></tr>`;
  }).join("") || `<tr><td colspan="8" style="padding:24px;color:var(--mute)">Aucune ligne pour ces filtres.</td></tr>`;
}

export function suivi(el) {
  const sous = isProd() ? "Référentiel M4 · tout le groupe, chacun selon son profil" : isAuteur() ? "Tes pitchs et scripts, leurs retours et leurs dates de tournage" : "Les textes que M4 vous a envoyés";
  const AU = S.auteurs.filter(a => S.episodes.some(e => e.auteur_id === a.id));
  el.innerHTML = `<header><h1>Pitchs &amp; scripts<small>${sous}</small></h1>
    <div class="tools"><input type="search" id="q" placeholder="Chercher un titre, une logline…" aria-label="Rechercher" value="${esc(F.q)}">
    ${isFtv() ? "" : `<button class="btn" id="add">+ Nouveau pitch</button>`}</div></header>
    <h2>${isFtv() ? "Vos lectures" : "À traiter"}</h2><div class="board">${board()}</div>
    ${isProd() ? `<div class="fun">${barres()}</div>` : ""}
    <h2>Toute la liste</h2>
    <div class="filters">
      <div class="seg" id="fEt" role="group" aria-label="Étape">${[["", "Tout"], ["script", "Scripts"], ["pitch", "Pitchs"], ["idee", "Idées"]].map(([k, t]) => `<button data-et="${k}" aria-pressed="${k === F.et}">${t}</button>`).join("")}</div>
      <select id="fRd" aria-label="Round"><option value="">Tous les rounds</option>${S.rounds.map(r => `<option value="${r.id}"${String(r.id) === F.rd ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>
      ${isAuteur() ? "" : `<select id="fAu" aria-label="Auteur·e"><option value="">Tous les auteur·es</option>${AU.map(a => `<option value="${a.id}"${String(a.id) === F.au ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select>`}
      <select id="fFt" aria-label="Statut FTV"><option value="">Tout statut FTV</option>${Object.entries(FTV).map(([k, t]) => `<option value="${k}"${k === F.ft ? " selected" : ""}>${t}</option>`).join("")}</select>
      <span class="count" id="cnt"></span></div>
    <div class="tbl"><table class="stack" id="list"><thead><tr>
      <th data-k="id">ID</th><th data-k="titre">Titre</th><th data-k="auteur">Auteur·e</th><th data-k="round_id">Round</th>${isFtv() ? "" : `<th data-k="statut_m4">M4</th>`}<th data-k="statut_ftv">FTV</th><th data-k="version_courante">Version</th><th data-k="envoi">Envoi FTV</th>
    </tr></thead><tbody></tbody></table></div><div style="height:48px"></div>`;
  table();
  stackLabels();
  $("q").oninput = e => { F.q = e.target.value; table(); };
  for (const [id, k] of [["fRd", "rd"], ["fAu", "au"], ["fFt", "ft"]]) if ($(id)) $(id).onchange = e => { F[k] = e.target.value; table(); };
  el.onclick = e => {
    const c = e.target.closest("[data-ep]"); if (c) return app.openFiche(+c.dataset.ep);
    const m = e.target.closest("[data-more]"); if (m) { ouvert[m.dataset.more] = !ouvert[m.dataset.more]; return suivi(el); }
    const s = e.target.closest("#fEt button"); if (s) { F.et = s.dataset.et; document.querySelectorAll("#fEt button").forEach(b => b.setAttribute("aria-pressed", b === s)); return table(); }
    const h = e.target.closest("#list th[data-k]"); if (h) { F.sd = F.sk === h.dataset.k ? -F.sd : 1; F.sk = h.dataset.k; return table(); }
    if (e.target.id === "add") nouveauPitch();
  };
  el.onkeydown = e => { if (e.key === "Enter" && e.target.dataset?.ep) app.openFiche(+e.target.dataset.ep); };
}

export function stackLabels() {
  for (const t of document.querySelectorAll("table.stack")) {
    const h = [...t.rows[0].cells].map(c => c.textContent);
    for (const r of t.tBodies[0]?.rows || []) [...r.cells].forEach((c, i) => c.dataset.l = h[i] || "");
  }
}
new MutationObserver(() => stackLabels()).observe(document.body, { childList: true, subtree: true });

function nouveauPitch() {
  const d = $("dlg");
  d.innerHTML = `<form id="nf"><h2>Nouveau pitch</h2>
    <label class="lab" for="nT">Titre</label><input type="text" id="nT" required>
    ${isProd() ? `<label class="lab" for="nA">Auteur·e</label><select id="nA">${S.auteurs.map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select>
      <label class="lab" for="nR">Round</label><select id="nR">${S.rounds.map(r => `<option value="${r.id}"${r.id === Math.max(...S.rounds.map(x => x.id)) ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>` : ""}
    <label class="lab" for="nL">Logline (une phrase)</label><textarea id="nL" rows="2"></textarea>
    <label class="lab" for="nU">Lien vers le pitch (Google Doc)</label><input type="url" id="nU" placeholder="https://docs.google.com/…">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="nC">Annuler</button><button class="btn">Créer</button></div></form>`;
  d.showModal();
  $("nC").onclick = () => d.close();
  $("nf").onsubmit = async ev => {
    ev.preventDefault();
    const titre = $("nT").value.trim().toUpperCase(), logline = $("nL").value.trim(), lien = $("nU").value.trim();
    let id;
    if (isProd()) id = (await creerEpisode({ titre, logline, lien_pitch: lien || null, auteur_id: +$("nA").value, round_id: +$("nR").value, etape: "pitch" }))?.id;
    else id = await proposerPitch(titre, logline, lien);
    if (!id) return;
    d.close(); await app.refresh(); app.openFiche(id);
  };
}
