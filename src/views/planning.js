import { S, ep, isProd, auteurNom, interv, sequencesDe, elementsDe, programmer, creerSession, majSession } from "../store.js";
import { SESSION, CAT_PL } from "../labels.js";
import { $, esc, chip, fdl } from "../ui.js";
import { app } from "../app.js";

// Besoins cumulés des épisodes dépouillés d'une session.
export function besoins(ids) {
  const c = {};
  ids.forEach(id => sequencesDe(id).forEach(s => {
    if (s.decor) (c.decor ??= new Set()).add(s.decor.toLowerCase());
    elementsDe(s.id).forEach(x => (c[x.categorie] ??= new Set()).add(x.libelle.toLowerCase()));
  }));
  return Object.entries(c).map(([k, s]) => [CAT_PL[k] || k, s.size]);
}
const besoinsHtml = B => `<div class="need">${B.map(([k, n]) => `<span><b>${n}</b> ${esc(k)}</span>`).join("")}</div>`;

export function planning(el) {
  const reals = S.intervenants.filter(i => i.fonction === "realisation");
  const T = S.tournages.filter(t => t.session_id && ep(t.episode_id));
  const ofS = s => T.filter(t => t.session_id === s.id).sort((a, b) => (a.jour || "9").localeCompare(b.jour || "9") || (a.ordre ?? 99) - (b.ordre ?? 99));
  const sessions = S.sessions.filter(s => isProd() || ofS(s).length);
  const pool = isProd() ? S.episodes.filter(e => e.etape === "script" && e.statut_ftv === "accepte" && !T.some(t => t.episode_id === e.id)) : [];

  el.innerHTML = `<header><h1>${isProd() ? "Planning de tournage" : "Tes tournages"}<small>Sessions, réalisateur·ice, épisodes par jour.</small></h1>
    ${isProd() ? `<div class="tools"><button class="btn" id="addS">+ Nouvelle session</button></div>` : ""}</header>
    <div class="sess">${sessions.map(s => {
      const L = ofS(s), B = besoins(L.map(t => t.episode_id));
      return `<section class="sc"><div class="row" style="justify-content:space-between"><h3>${esc(s.nom)}</h3>${chip(s.statut, SESSION)}</div>
        <div class="d">${s.date_debut ? fdl(s.date_debut) + (s.date_fin && s.date_fin !== s.date_debut ? " → " + fdl(s.date_fin) : "") : "Dates à fixer"}</div>
        <div class="m"><span>Réal : <b>${esc(interv(s.realisateur_id)?.nom || "à trouver")}</b></span>${s.lieu ? `<span>${esc(s.lieu)}</span>` : ""}<span>${L.length} épisode${L.length > 1 ? "s" : ""}</span></div>
        <ol>${L.map(t => { const e = ep(t.episode_id); return `<li><span class="j">${t.jour ? fdl(t.jour) : "jour ?"}</span><button class="card" data-ep="${e.id}"><div class="t">${esc(e.titre)}</div><div class="s"><span>${esc(e.code)}</span><span>${esc(auteurNom(e.auteur_id))}</span>${t.realisateur_id ? `<span class="who">réal : ${esc(interv(t.realisateur_id)?.nom)}</span>` : ""}${sequencesDe(e.id).length ? "<span>dépouillé</span>" : ""}</div></button></li>`; }).join("") || `<li class="hint">Aucun épisode pour l'instant.</li>`}</ol>
        ${isProd() && B.length ? `<div><span class="lab" style="margin-top:0">Besoins cumulés (dépouillements faits)</span>${besoinsHtml(B)}</div>` : ""}
        ${isProd() ? `<button class="btn ghost mini" data-edit="${s.id}">Modifier la session</button>` : ""}</section>`;
    }).join("") || `<p class="hint">${isProd() ? "Aucune session. Crée la première." : "Aucun de tes textes n'est encore programmé."}</p>`}</div>
    ${isProd() ? `<div class="pool"><h2>Acceptés par FTV, pas encore planifiés</h2><p class="hint">Choisis une session pour chaque script : il apparaît dans la session et dans sa fiche.</p>
      ${pool.map(e => `<div class="pr"><span style="color:var(--mute);font-size:13px">${esc(e.code)}</span><button class="card" data-ep="${e.id}" style="background:none;padding:0"><div class="t">${esc(e.titre)}</div><div class="s"><span>${esc(auteurNom(e.auteur_id))}</span><span>V${e.version_courante}</span></div></button>
        <select data-pool="${e.id}" aria-label="Session pour ${esc(e.titre)}"><option value="">Choisir une session…</option>${S.sessions.map(s => `<option value="${s.id}">${esc(s.nom)}</option>`).join("")}</select></div>`).join("") || `<p class="hint">Tout est planifié.</p>`}</div>` : ""}`;

  el.onclick = e => {
    const c = e.target.closest("[data-ep]"); if (c) return app.openFiche(+c.dataset.ep);
    if (e.target.id === "addS") return dlgSession(null, reals);
    if (e.target.dataset.edit) return dlgSession(S.sessions.find(s => s.id === +e.target.dataset.edit), reals);
  };
  el.onchange = async e => { const p = e.target.dataset?.pool; if (p && e.target.value && await programmer(+p, { session_id: +e.target.value })) app.refresh(); };
}

function dlgSession(s, reals) {
  const d = $("dlg");
  d.innerHTML = `<form id="sf"><h2>${s ? "Modifier la session" : "Nouvelle session"}</h2>
    <label class="lab" for="sN">Nom</label><input type="text" id="sN" required value="${esc(s?.nom || "")}" placeholder="Session 1 · plateau">
    <div class="grid2"><div><label class="lab" for="sD1">Du</label><input type="date" id="sD1" value="${s?.date_debut || ""}"></div><div><label class="lab" for="sD2">Au</label><input type="date" id="sD2" value="${s?.date_fin || ""}"></div></div>
    <label class="lab" for="sL">Lieu</label><input type="text" id="sL" value="${esc(s?.lieu || "")}">
    <label class="lab" for="sR">Réalisateur·ice</label><select id="sR"><option value="">À trouver</option>${reals.map(r => `<option value="${r.id}"${r.id === s?.realisateur_id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>
    ${reals.length ? "" : `<p class="ro">Ajoute les réals dans l'onglet Équipe.</p>`}
    <label class="lab" for="sS">Statut</label><select id="sS">${Object.entries(SESSION).map(([k, t]) => `<option value="${k}"${k === (s?.statut || "a_planifier") ? " selected" : ""}>${t}</option>`).join("")}</select>
    <label class="lab" for="sNo">Notes</label><textarea id="sNo" rows="2">${esc(s?.notes || "")}</textarea>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="sC">Annuler</button><button class="btn">Enregistrer</button></div></form>`;
  d.showModal();
  $("sC").onclick = () => d.close();
  $("sf").onsubmit = async ev => {
    ev.preventDefault();
    const row = { nom: $("sN").value.trim(), date_debut: $("sD1").value || null, date_fin: $("sD2").value || null, lieu: $("sL").value.trim() || null,
      realisateur_id: $("sR").value ? +$("sR").value : null, statut: $("sS").value, notes: $("sNo").value.trim() || null };
    if (await (s ? majSession(s.id, row) : creerSession(row))) { d.close(); app.refresh(); }
  };
}
