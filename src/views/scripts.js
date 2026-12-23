import { S, ep, isProd, isAuteur, isFtv, auteursDe, nomsAuteurs, estMien, tournageEp, session, realDe, monteurDe, deadlineEnCours, transmis, peutDeplacer,
  flags, majEpisode, creerEpisode, proposerPitch , etatDep } from "../store.js";
import { FTV, M4, ETAPE, ETAPES } from "../labels.js";
import { $, esc, chipT, chipDep, fd, fdl, days, today, norm } from "../ui.js";
import { app } from "../app.js";
import { fenetreExport } from "../export.js";

// Trois pages partagent cette vue :
//   scripts : toutes les fiches, en colonnes par étape ou en liste
//   ftv     : les fiches transmises à FTV, mêmes colonnes
//   mes     : les fiches de l'auteur·e connecté·e, en mosaïque ou en liste
const PAGES = {
  scripts: { titre: "Scripts", sous: () => isAuteur() ? "Tous les textes du projet. Tu modifies les tiens." : "Toutes les fiches, de l'idée à la diffusion.", vues: ["colonnes", "liste"], fn: () => true },
  ftv: { titre: "FTV", sous: () => isFtv() ? "Les textes que M4 vous a transmis." : "Les fiches transmises à FTV.", vues: ["colonnes", "liste"], fn: transmis },
  mes: { titre: "Mes scripts", sous: () => "Tes pitchs et scripts.", vues: ["mosaique", "liste"], fn: estMien },
};
const NOM_VUE = { colonnes: "Colonnes", liste: "Liste", mosaique: "Mosaïque" };
const F = { q: "", rd: "", au: "", et: "", sk: "id", sd: 1 };
export const memo = (k, def) => { try { return JSON.parse(localStorage.getItem("splash_" + k)) ?? def; } catch { return def; } };
export const garder = (k, v) => localStorage.setItem("splash_" + k, JSON.stringify(v));

function fiches(page, vue) {
  const q = norm(F.q), et = vue === "colonnes" ? "" : F.et;  // le filtre par étape double les colonnes : liste et mosaïque seulement
  const sansRefus = et !== "refuse" && memo("cols_" + page, []).includes("refuse");
  return S.episodes.filter(e => !e.archive && e.etape !== "monte" && PAGES[page].fn(e)
    && (!et || e.etape === et) && !(sansRefus && e.etape === "refuse")
    && (F.rd === "" || String(e.round_id) === F.rd) && (!F.au || auteursDe(e).some(a => String(a.id) === F.au))
    && (!q || norm(e.titre + " " + (e.logline || "") + " " + e.code).includes(q)));
}

function carte(e) {
  const t = tournageEp(e.id), real = realDe(e), mont = monteurDe(e), dl = deadlineEnCours(e), ses = t?.session_id && session(t.session_id);
  const late = dl && days(today(), dl) < 0;
  return `<article class="kc${late ? " late" : ""}" data-ep="${e.id}" tabindex="0"${peutDeplacer(e) ? ' draggable="true"' : ""}>
    <div class="kt">${esc(e.titre)}</div><div class="kcode">${esc(e.code)}</div>
    <dl><dt>Auteur·e${auteursDe(e).length > 1 ? "s" : ""}</dt><dd title="${esc(nomsAuteurs(e))}">${esc(nomsAuteurs(e))}</dd>${real ? `<dt>Réal</dt><dd>${esc(real.nom)}</dd>` : ""}${mont ? `<dt>Montage</dt><dd>${esc(mont.nom)}</dd>` : ""}</dl>
    <div class="kchips">${isFtv() ? "" : chipT("M4", e.statut_m4, M4)}${chipT("FTV", e.statut_ftv, FTV)}${isFtv() ? "" : chipDep(etatDep(e.id))}</div>
    ${dl ? `<div class="kdl">${late ? "En retard · " : ""}Deadline ${fd(dl)}</div>` : ""}
    ${ses ? `<div class="kses">Tournage : ${esc(ses.nom)}${t.jour ? " · " + fdl(t.jour) : ""}</div>` : ""}</article>`;
}

export function colonnes(page, L) {
  const cachees = memo("cols_" + page, []);
  return `<div class="kb">${ETAPES.filter(k => !cachees.includes(k)).map(k => {
    const C = L.filter(e => e.etape === k);
    return `<section class="kcol" data-col="${k}"><h3>${ETAPE[k]}<b>${C.length}</b><button class="kx" data-hide="${k}" aria-label="Masquer la colonne ${ETAPE[k]}" title="Masquer">×</button></h3>
      <div class="kl">${C.map(carte).join("") || `<p class="hint">Aucune fiche.</p>`}</div></section>`;
  }).join("")}</div>`;
}

function mosaique(L) {
  return `<div class="mos">${L.map(carte).join("") || `<p class="hint">Aucune fiche pour l'instant.</p>`}</div>`;
}

function liste(L) {
  const g = e => ({ auteur: nomsAuteurs(e), real: realDe(e)?.nom || "", mont: monteurDe(e)?.nom || "", deadline: deadlineEnCours(e) || "", etape: ETAPES.indexOf(e.etape) })[F.sk] ?? e[F.sk] ?? "";
  L = L.slice().sort((a, b) => { const A = g(a), B = g(b); return (A > B ? 1 : A < B ? -1 : 0) * F.sd; });
  const th = (k, t) => `<th data-k="${k}"${F.sk === k ? ` aria-sort="${F.sd > 0 ? "ascending" : "descending"}"` : ""}>${t}</th>`;
  return `<div class="tbl"><table class="stack" id="list"><thead><tr>${th("id", "Code")}${th("titre", "Titre")}${th("etape", "Étape")}${th("auteur", "Auteur·e")}${th("real", "Réal")}${th("mont", "Montage")}
    ${isFtv() ? "" : th("statut_m4", "M4")}${th("statut_ftv", "FTV")}${th("deadline", "Deadline")}<th>Tournage</th></tr></thead><tbody>
    ${L.map(e => {
      const t = tournageEp(e.id), ses = t?.session_id && session(t.session_id), dl = deadlineEnCours(e), fl = isProd() ? flags(e) : [];
      return `<tr data-ep="${e.id}" tabindex="0"><td class="id">${esc(e.code)}</td>
        <td><div class="t">${esc(e.titre)}</div>${e.logline ? `<div class="l">${esc(e.logline)}</div>` : ""}${fl.length ? `<div class="flag">⚠ ${esc(fl.join(" · "))}</div>` : ""}</td>
        <td>${ETAPE[e.etape] || e.etape}</td><td>${esc(nomsAuteurs(e))}</td><td>${esc(realDe(e)?.nom || "")}</td><td>${esc(monteurDe(e)?.nom || "")}</td>
        ${isFtv() ? "" : `<td>${chipT("M4", e.statut_m4, M4)}</td>`}<td>${chipT("FTV", e.statut_ftv, FTV)}${isFtv() ? "" : chipDep(etatDep(e.id))}</td>
        <td${dl && days(today(), dl) < 0 ? ' class="flag"' : ""}>${dl ? fd(dl) : ""}</td><td>${ses ? esc(ses.nom) + (t.jour ? "<br>" + fdl(t.jour) : "") : ""}</td></tr>`;
    }).join("") || `<tr><td colspan="10" style="padding:24px;color:var(--mute)">Aucune fiche pour ces filtres.</td></tr>`}</tbody></table></div>`;
}

export function pageScripts(page) {
  const P = PAGES[page];
  const rendre = el => {
    const vue = memo("vue_" + page, P.vues[0]), cachees = memo("cols_" + page, []);
    const L = fiches(page, vue), autres = cachees.filter(k => k !== "refuse");
    const AU = S.auteurs.filter(a => S.liens.some(l => l.auteur_id === a.id && P.fn(ep(l.episode_id) || {})));
    const peutCreer = (page === "scripts" && !isFtv()) || page === "mes";
    el.innerHTML = `<header><h1>${P.titre}<small>${P.sous()}</small></h1>
      <div class="tools"><input type="search" id="q" placeholder="Chercher un titre, une logline…" aria-label="Rechercher" value="${esc(F.q)}">
      <button class="btn ghost" id="xp">Exporter</button>${peutCreer ? `<button class="btn" id="add">+ Nouveau pitch</button>` : ""}</div></header>
      <div class="filters">
        <div class="seg" role="group" aria-label="Affichage">${P.vues.map(v => `<button data-vue="${v}" aria-pressed="${v === vue}">${NOM_VUE[v]}</button>`).join("")}</div>
        <select id="fRd" aria-label="Round"><option value="">Tous les rounds</option>${S.rounds.map(r => `<option value="${r.id}"${String(r.id) === F.rd ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>
        ${page === "mes" ? "" : `<select id="fAu" aria-label="Auteur·e"><option value="">Tous les auteur·es</option>${AU.map(a => `<option value="${a.id}"${String(a.id) === F.au ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select>`}
        ${vue === "colonnes" ? "" : `<select id="fEt" aria-label="Étape"><option value="">Toutes les étapes</option>${ETAPES.map(k => `<option value="${k}"${k === F.et ? " selected" : ""}>${ETAPE[k]}</option>`).join("")}</select>`}
        <label class="case"><input type="checkbox" id="fRef"${cachees.includes("refuse") ? " checked" : ""}> Masquer les refusés</label>
        ${vue === "colonnes" && autres.length ? `<span class="hint" style="margin:0">Colonnes masquées :</span>${autres.map(k => `<button class="btn ghost mini" data-show="${k}">+ ${ETAPE[k]}</button>`).join("")}` : ""}
        <span class="count">${L.length} fiche${L.length > 1 ? "s" : ""}</span></div>
      ${vue === "colonnes" ? colonnes(page, L) : vue === "mosaique" ? mosaique(L) : liste(L)}<div style="height:48px"></div>`;
    $("q").oninput = ev => { F.q = ev.target.value; const pos = ev.target.selectionStart; rendre(el); $("q").focus(); $("q").setSelectionRange(pos, pos); };
    for (const [id, k] of [["fRd", "rd"], ["fAu", "au"], ["fEt", "et"]]) if ($(id)) $(id).onchange = ev => { F[k] = ev.target.value; rendre(el); };
    $("fRef").onchange = ev => { garder("cols_" + page, [...memo("cols_" + page, []).filter(k => k !== "refuse"), ...(ev.target.checked ? ["refuse"] : [])]); rendre(el); };
  };

  return el => {
    rendre(el);
    el.onclick = ev => {
      const t = ev.target;
      const v = t.closest("[data-vue]"); if (v) { garder("vue_" + page, v.dataset.vue); return rendre(el); }
      const h = t.closest("[data-hide]"); if (h) { garder("cols_" + page, [...memo("cols_" + page, []), h.dataset.hide]); return rendre(el); }
      const s = t.closest("[data-show]"); if (s) { garder("cols_" + page, memo("cols_" + page, []).filter(k => k !== s.dataset.show)); return rendre(el); }
      const th = t.closest("#list th[data-k]"); if (th) { F.sd = F.sk === th.dataset.k ? -F.sd : 1; F.sk = th.dataset.k; return rendre(el); }
      const c = t.closest("[data-ep]"); if (c) return app.openFiche(+c.dataset.ep);
      if (t.id === "add") nouveauPitch();
      if (t.id === "xp") fenetreExport({ par: "round", val: F.rd || S.rounds.at(-1)?.id, quoi: page === "ftv" ? "script" : "pitch" });
    };
    el.onkeydown = ev => { if (ev.key === "Enter" && ev.target.dataset?.ep) app.openFiche(+ev.target.dataset.ep); };
    glisser(el);
  };
}

// Glisser-déposer d'une colonne à l'autre = changement d'étape.
export function glisser(el) {
  let id = null;
  el.ondragstart = ev => {
    const c = ev.target.closest?.(".kc[draggable]"); if (!c) return;
    id = +c.dataset.ep; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(id));
    requestAnimationFrame(() => c.classList.add("drag"));
    el.querySelectorAll(".kcol").forEach(k => k.classList.toggle("no", !peutDeplacer(ep(id), k.dataset.col)));
  };
  el.ondragend = () => { id = null; el.querySelectorAll(".drag,.over,.no").forEach(x => x.classList.remove("drag", "over", "no")); };
  el.ondragover = ev => {
    const k = ev.target.closest?.(".kcol"); if (!k || id === null || !peutDeplacer(ep(id), k.dataset.col)) return;
    ev.preventDefault(); ev.dataTransfer.dropEffect = "move";
    el.querySelectorAll(".kcol.over").forEach(x => x !== k && x.classList.remove("over")); k.classList.add("over");
  };
  el.ondragleave = ev => { const k = ev.target.closest?.(".kcol"); if (k && !k.contains(ev.relatedTarget)) k.classList.remove("over"); };
  el.ondrop = async ev => {
    const k = ev.target.closest?.(".kcol"); if (!k || id === null) return;
    ev.preventDefault();
    const e = ep(id), vers = k.dataset.col; id = null;
    el.querySelectorAll(".over,.no,.drag").forEach(x => x.classList.remove("over", "no", "drag"));
    if (!e || e.etape === vers || !peutDeplacer(e, vers)) return;
    e.etape = vers; app.rerender();  // affichage immédiat, la base confirme ensuite
    if (!(await majEpisode(e.id, { etape: vers }, `${e.titre} → ${ETAPE[vers]}`))) await app.refresh(); else app.refresh();
  };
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
    ${isProd() ? `<span class="lab">Auteur·es</span><div class="coches">${S.auteurs.map(a => `<label class="case"><input type="checkbox" name="nA" value="${a.id}"> ${esc(a.nom)}</label>`).join("")}</div>
      <label class="lab" for="nR">Round</label><select id="nR">${S.rounds.map(r => `<option value="${r.id}"${r.id === Math.max(...S.rounds.map(x => x.id)) ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>` : ""}
    <label class="lab" for="nL">Résumé</label><textarea id="nL" rows="3" class="resume"></textarea>
    <label class="lab" for="nU">Lien vers le pitch (Google Doc)</label><input type="url" id="nU" placeholder="https://docs.google.com/…">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="nC">Annuler</button><button class="btn">Créer</button></div></form>`;
  d.showModal();
  $("nC").onclick = () => d.close();
  $("nf").onsubmit = async ev => {
    ev.preventDefault();
    const titre = $("nT").value.trim().toUpperCase(), logline = $("nL").value.trim(), lien = $("nU").value.trim();
    let id;
    const aut = [...document.querySelectorAll('input[name="nA"]:checked')].map(c => +c.value);
    if (isProd()) id = (await creerEpisode({ titre, logline, lien_pitch: lien || null, auteur_id: aut[0] || null, round_id: +$("nR").value, etape: "pitch" }, aut))?.id;
    else id = await proposerPitch(titre, logline, lien);
    if (!id) return;
    d.close(); await app.refresh(); app.openFiche(id);
  };
}
