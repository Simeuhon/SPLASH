// Dépouillement : par texte (édition), tous les textes, par décor, casting.
import { S, ep, sequencesDe, elementsDe, versionsDe, depDe, majDep, creerSequence, majSequence, supprSequence, creerElement, majElement, supprElement } from "../store.js";
import { CAT } from "../labels.js";
import { $, esc, toast } from "../ui.js";
import { app } from "../app.js";
import { fenetreExport } from "../export.js";
import { blocVersions, brancherVersions, horodatage } from "../versions.js";
import { secondes, minutage, versIntervalle, elts, libelles, personnages, dureeTexte, statuts, versionDep, textesDep, ensembles, famillesDecor, lieux, triNum } from "./commun-prod.js";

let vue = "texte", courant = null, filtreEns = "";
const VUES = [["texte", "Par texte"], ["tous", "Tous les textes"], ["decor", "Par décor"], ["casting", "Casting"]];
const COLS_CAT = ["silhouette", "voix_off", "figuration", "costume", "maquillage", "accessoire", "vehicule", "vfx", "effet", "son", "autre"];

// ---------- Contenus (versions et exports) ----------
function contenuTexte(id) {
  const e = ep(id), d = depDe(id);
  return {
    titre: `Dépouillement · ${e.titre}`, nom_fichier: e.titre,
    sous_titre: [e.code, d?.ensemble, versionDep(id) && "texte " + versionDep(id), minutage(dureeTexte(id))].filter(Boolean).join(" · "),
    sections: [
      { titre: "", colonnes: ["Ensemble", "Version du texte", "Propositions de casting", "Notes"], lignes: [[d?.ensemble || "", versionDep(id), d?.casting || "", d?.notes || ""]] },
      { titre: "Séquences", colonnes: ["Séq.", "INT/EXT", "Jour/nuit", "Décor", "Famille de décor", "Lieu de tournage", "Action", "Durée", "Rôles (comédien·nes)", ...COLS_CAT.map(c => CAT[c])],
        lignes: sequencesDe(id).map(q => [q.numero, q.int_ext || "", q.jour_nuit || "", q.decor || "", q.famille_decor || "", q.lieu_tournage || "", q.resume || "", minutage(secondes(q.duree)),
          personnages(q.id), ...COLS_CAT.map(c => libelles(q.id, c))]) },
    ],
  };
}
const filtres = () => textesDep().filter(e => !filtreEns || depDe(e.id)?.ensemble === filtreEns);
const sousTitre = () => filtreEns ? "Ensemble : " + filtreEns : "Tous les ensembles";
function contenuTous() {
  return {
    titre: "Dépouillement · tous les textes", nom_fichier: "tous" + (filtreEns ? "-" + filtreEns : ""), sous_titre: sousTitre(),
    sections: [{ titre: "", colonnes: ["Code", "Ensemble", "Texte", "Statut FTV / M4", "Version", "Durée", "Séq.", "INT/EXT", "Jour/nuit", "Décor", "Lieu de tournage", "Action", "Rôles (comédien·nes)", ...COLS_CAT.map(c => CAT[c])],
      lignes: filtres().flatMap(e => { const Q = sequencesDe(e.id), d = depDe(e.id);
        const tete = [e.code, d?.ensemble || "", e.titre, statuts(e), versionDep(e.id), minutage(dureeTexte(e.id))];
        return Q.length ? Q.map((q, i) => [...(i ? ["", "", "", "", "", ""] : tete), q.numero, q.int_ext || "", q.jour_nuit || "", q.decor || "", q.lieu_tournage || "", q.resume || "", personnages(q.id), ...COLS_CAT.map(c => libelles(q.id, c))])
          : [[...tete, "", "", "", "", "", "Pas encore dépouillé", "", ...COLS_CAT.map(() => "")]]; }) }],
  };
}
function contenuDecor() {
  const L = filtres().flatMap(e => sequencesDe(e.id).map(q => ({ e, q })));
  const fam = [...new Set(L.map(x => x.q.famille_decor || "Sans famille"))].sort();
  return { titre: "Dépouillement · décors", nom_fichier: "decors", sous_titre: sousTitre(),
    sections: fam.map(f => ({ titre: f, colonnes: ["Décor", "Ensemble", "Texte", "Séq.", "INT/EXT", "Jour/nuit", "Lieu de tournage", "Personnages", "Décor (éléments)"],
      lignes: L.filter(x => (x.q.famille_decor || "Sans famille") === f).sort((a, b) => (a.q.decor || "").localeCompare(b.q.decor || "") || triNum(a.q.numero, b.q.numero))
        .map(({ e, q }) => [q.decor || "", depDe(e.id)?.ensemble || "", e.titre, q.numero, q.int_ext || "", q.jour_nuit || "", q.lieu_tournage || "", personnages(q.id), libelles(q.id, "decor")]) })) };
}
export function castingDe(id) {
  const all = cat => sequencesDe(id).flatMap(q => elts(q.id, cat));
  const uniq = L => [...new Map(L.map(x => [x.libelle.toLowerCase(), x])).values()];
  const roles = uniq(all("role")), sil = uniq(all("silhouette")), vo = uniq(all("voix_off"));
  const fig = sequencesDe(id).reduce((m, q) => Math.max(m, elts(q.id, "figuration").reduce((t, x) => t + x.quantite, 0)), 0);
  return { roles, sil, vo, mineurs: [...roles, ...sil].filter(x => x.mineur), fig };
}
function contenuCasting() {
  const n = L => L.map(x => x.libelle + (x.comedien ? ` (${x.comedien})` : "")).join("\n");
  return { titre: "Dépouillement · casting", nom_fichier: "casting", sous_titre: sousTitre(),
    sections: [{ titre: "", colonnes: ["Code", "Texte", "Ensemble", "Rôles (comédien·nes)", "Nb", "Propositions de casting", "Silhouettes", "Nb", "Voix off", "Nb", "Mineurs", "Figurants (max par séq.)"],
      lignes: filtres().map(e => { const c = castingDe(e.id);
        return [e.code, e.titre, depDe(e.id)?.ensemble || "", n(c.roles), c.roles.length || "", depDe(e.id)?.casting || "", n(c.sil), c.sil.length || "", n(c.vo), c.vo.length || "", c.mineurs.map(x => x.libelle).join(", "), c.fig || ""]; }) }] };
}

// ---------- Rendu ----------
export function depouillement(el) {
  const demande = +sessionStorage.getItem("dep"); sessionStorage.removeItem("dep");
  if (demande) { courant = demande; vue = "texte"; }
  const T = textesDep();
  if (!T.some(e => e.id === courant)) courant = T[0]?.id ?? null;
  el.innerHTML = `<header><h1>Dépouillement<small>Séquences, rôles, décors, accessoires… de chaque texte. Il nourrit le plan de travail et les feuilles de service.</small></h1>
    <div class="tools"><div class="seg" role="tablist">${VUES.map(([k, t]) => `<button data-vue="${k}" aria-pressed="${k === vue}">${t}</button>`).join("")}</div>
    ${vue !== "texte" ? `<select id="fEns" aria-label="Ensemble"><option value="">Tous les ensembles</option>${ensembles().map(x => `<option${x === filtreEns ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>` : ""}<button class="btn ghost" id="dX">Exporter pitchs / scripts</button></div></header>
    <div id="depC"></div>`;
  const C = $("depC");
  $("dX").onclick = () => fenetreExport(filtreEns ? { par: "ensemble", val: filtreEns } : { par: "ensemble" });
  el.onclick = el.onchange = el.onkeydown = null;
  if (vue === "texte") rendreTexte(C, T);
  else if (vue === "tous") rendreTous(C, el);
  else {
    const [fn, cle] = { decor: [contenuDecor, "dep:decors"], casting: [contenuCasting, "dep:casting"] }[vue];
    const c = fn(), lienCol = { decor: 2, casting: 1 }[vue];
    C.innerHTML = blocVersions({ type: "depouillement", cle, contenu: fn }) + `<p class="hint">${filtres().length} texte(s) · ${filtres().filter(e => sequencesDe(e.id).length).length} dépouillé(s). Clique un titre pour le modifier.</p>`
      + c.sections.map(s => `${s.titre ? `<h3 class="grp">${esc(s.titre)}</h3>` : ""}<div class="tbl large-tbl"><table class="doc"><thead><tr>${s.colonnes.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>
        ${s.lignes.map(l => `<tr>${l.map((v, i) => `<td${i === lienCol && v ? ` class="lien" data-txt="${esc(v)}"` : ""}>${esc(v).replace(/\n/g, "<br>")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("");
    brancherVersions(C, { type: "depouillement", cle, contenu: fn });
    C.onclick = ev => { const t = ev.target.closest("[data-txt]"); const e = t && S.episodes.find(x => x.titre === t.dataset.txt); if (e) { courant = e.id; vue = "texte"; depouillement(el); } };
  }
  el.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => { vue = b.dataset.vue; depouillement(el); });
  if ($("fEns")) $("fEns").onchange = ev => { filtreEns = ev.target.value; depouillement(el); };
}

// ---------- Tous les textes : tableau modifiable ----------
const ROLES = ["role", ...COLS_CAT];
const lignesCat = (sid, cat) => elts(sid, cat).map(x => x.libelle + (x.comedien ? ` (${x.comedien})` : "") + (x.quantite > 1 ? " ×" + x.quantite : "")).join("\n");
function rendreTous(C, el) {
  const cell = (attrs, v, cls = "") => `<td class="ed${cls}"><div contenteditable="plaintext-only" ${attrs} data-v="${esc(v)}">${esc(v)}</div></td>`;
  const ro = (v, cls = "") => `<td class="${cls}">${esc(v)}</td>`;
  const lignes = filtres().map(e => {
    const Q = sequencesDe(e.id), d = depDe(e.id) || {};
    const tete = i => i ? `<td colspan="2"></td><td></td><td colspan="3"></td>` : `<td><b>${esc(e.code)}</b></td>${cell(`data-dep="ensemble" data-ep="${e.id}"`, d.ensemble || "")}<td class="lien" data-txt="${e.id}">${esc(e.titre)}</td>${ro(statuts(e))}${ro(versionDep(e.id))}${ro(minutage(dureeTexte(e.id)))}`;
    const rows = Q.map((q, i) => `<tr${i ? "" : ' class="t0"'}>${tete(i)}${cell(`data-q="${q.id}" data-f="numero"`, q.numero, " num")}${cell(`data-q="${q.id}" data-f="int_ext"`, q.int_ext || "")}${cell(`data-q="${q.id}" data-f="jour_nuit"`, q.jour_nuit || "")}
      ${cell(`data-q="${q.id}" data-f="decor"`, q.decor || "")}${cell(`data-q="${q.id}" data-f="lieu_tournage"`, q.lieu_tournage || "")}${cell(`data-q="${q.id}" data-f="resume"`, q.resume || "", " large")}${cell(`data-q="${q.id}" data-f="duree"`, minutage(secondes(q.duree)))}
      ${ROLES.map(c => cell(`data-q="${q.id}" data-cat="${c}"`, lignesCat(q.id, c))).join("")}</tr>`).join("");
    return rows + `<tr class="${Q.length ? "plus" : "t0 plus"}">${Q.length ? `<td colspan="6"></td>` : tete(0)}<td colspan="${8 + ROLES.length}"><button class="lnk" data-addq="${e.id}">+ séquence${Q.length ? "" : " (pas encore dépouillé)"}</button></td></tr>`;
  }).join("");
  C.innerHTML = blocVersions({ type: "depouillement", cle: "dep:tous", contenu: contenuTous })
    + `<p class="hint">Toutes les cases blanches se modifient directement : clique, écris, puis clique ailleurs pour enregistrer. Dans les colonnes d'éléments, un élément par ligne (« Lila (Camille Lavabre) », « Figurants ×5 »).</p>
    <div class="tbl large-tbl"><table class="doc edt"><thead><tr><th>Code</th><th>Ensemble</th><th>Texte</th><th>Statut FTV / M4</th><th>Version</th><th>Durée</th><th>Séq.</th><th>INT/EXT</th><th>Jour/nuit</th><th>Décor</th><th>Lieu de tournage</th><th>Action</th><th>Durée séq.</th>${ROLES.map(c => `<th>${esc(CAT[c])}</th>`).join("")}</tr></thead>
    <tbody>${lignes}</tbody></table></div>`;
  brancherVersions(C, { type: "depouillement", cle: "dep:tous", contenu: contenuTous });
  const done = async r => { if (r) { const k = cleFocus(); await app.refresh(); refocus(k); } };
  C.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.addq) { const Q = sequencesDe(+t.dataset.addq); return done(await creerSequence({ episode_id: +t.dataset.addq, numero: String(prochainNum(Q)), int_ext: "INT", jour_nuit: "JOUR" })); }
    if (t.dataset.txt) { courant = +t.dataset.txt; vue = "texte"; depouillement(el); }
  };
  C.onkeydown = ev => { if (ev.key === "Escape" && ev.target.dataset.v !== undefined) { ev.target.textContent = ev.target.dataset.v; ev.target.blur(); } };
  C.addEventListener("focusout", async ev => {
    const t = ev.target; if (t.dataset?.v === undefined) return;
    const v = t.innerText.replace(/\u00a0/g, " ").trim();
    if (v === t.dataset.v.trim()) return;
    if (t.dataset.dep) return done(await majDep(+t.dataset.ep, { ensemble: v || null }));
    if (t.dataset.cat) return done(await synchroniser(+t.dataset.q, t.dataset.cat, v));
    const f = t.dataset.f; let x = v || null;
    if (f === "duree") { x = versIntervalle(v); if (x === undefined) { t.textContent = t.dataset.v; return toast("Durée illisible : écris 1'30, 1:30 ou 45\"", true); } }
    if (f === "int_ext" || f === "jour_nuit") { x = v.toUpperCase() || null; const ok = f === "int_ext" ? ["INT", "EXT", "INT/EXT"] : ["JOUR", "NUIT", "SOIR", "MATIN"];
      if (x && !ok.includes(x)) { t.textContent = t.dataset.v; return toast("Valeurs possibles : " + ok.join(", "), true); } }
    if (f === "numero" && !x) { t.textContent = t.dataset.v; return toast("Il faut un numéro", true); }
    done(await majSequence(+t.dataset.q, { [f]: x }));
  });
}
// Après un enregistrement, la page se redessine : on garde la case où l'on est passé.
export const cleFocus = () => { const a = document.activeElement; return a?.isContentEditable ? [...a.attributes].filter(x => x.name.startsWith("data-") && x.name !== "data-v").map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join("") : null; };
export const refocus = k => { const n = k && document.querySelector("[contenteditable]" + k); if (n) { n.focus(); const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } };
// Une ligne par élément : on garde ceux qui restent (notes, mineur), on ajoute les nouveaux, on retire les absents.
async function synchroniser(sid, categorie, texte) {
  const perso = ["role", "silhouette", "voix_off"].includes(categorie);
  const voulus = texte.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    let s = l, quantite = 1, comedien = null;
    const m = /\s*[×x]\s*(\d+)$/.exec(s); if (m) { quantite = +m[1]; s = s.slice(0, m.index).trim(); }
    const c = perso && /^(.*?)\s*\(([^)]*)\)$/.exec(s); if (c) { s = c[1].trim(); comedien = c[2].trim() || null; }
    return { libelle: s, comedien, quantite };
  });
  const E = elts(sid, categorie);
  for (const x of E) if (!voulus.some(w => w.libelle.toLowerCase() === x.libelle.toLowerCase())) await supprElement(x.id);
  for (const w of voulus) {
    const x = E.find(y => y.libelle.toLowerCase() === w.libelle.toLowerCase());
    if (!x) await creerElement({ sequence_id: sid, categorie, ...w });
    else if (x.libelle !== w.libelle || x.quantite !== w.quantite || (perso && (x.comedien || null) !== w.comedien)) await majElement(x.id, perso ? w : { libelle: w.libelle, quantite: w.quantite });
  }
  return true;
}

function rendreTexte(C, T) {
  const e = ep(courant);
  if (!e) { C.innerHTML = `<p class="hint">Aucun texte au stade Script pour l'instant.</p>`; return; }
  const d = depDe(e.id) || {}, Q = sequencesDe(e.id), V = versionsDe(e.id).filter(v => v.type === "script"), vd = V.find(v => v.id === d.version_id);
  const plusRecente = vd && V.some(v => v.numero > vd.numero);
  const spec = { type: "depouillement", cle: "dep:" + e.id, contenu: () => contenuTexte(e.id) };
  C.innerHTML = `<div class="deptete">
    <select id="dTxt" aria-label="Texte">${T.map(x => `<option value="${x.id}"${x.id === e.id ? " selected" : ""}>${esc(x.code)} · ${esc(x.titre)}${sequencesDe(x.id).length ? " ✓" : ""}</option>`).join("")}</select>
    <button class="btn ghost mini" id="dFiche">Fiche du texte</button>
    <span class="hint">${Q.length} séquence${Q.length > 1 ? "s" : ""} · ${minutage(dureeTexte(e.id)) || "durée à saisir"} · ${statuts(e)}${d.maj_le ? " · modifié le " + horodatage(d.maj_le) : ""}</span></div>
    ${blocVersions(spec)}
    ${plusRecente ? `<div class="warn">⚠ Le dépouillement porte sur la V${vd.numero}, mais une version plus récente du texte existe (V${V.at(-1).numero}). À revoir.</div>` : ""}
    <section class="col dephead"><div class="grid4">
      <label>Ensemble de tournage<input type="text" data-dep="ensemble" list="lEns" value="${esc(d.ensemble || "")}" placeholder="ROSE · Nos locaux (aménagés)"></label>
      <label>Version du texte dépouillée<select data-dep="version_id"><option value="">—</option>${V.map(v => `<option value="${v.id}"${v.id === d.version_id ? " selected" : ""}>V${v.numero}</option>`).join("")}</select></label>
      <label class="span2">Propositions de casting<input type="text" data-dep="casting" value="${esc(d.casting || "")}" placeholder="Créateur : Johann Cuny / Suzanne Gardeux"></label>
      <label class="span4">Notes (vigilance : droits, marques, cascades, mineurs…)<input type="text" data-dep="notes" value="${esc(d.notes || "")}"></label></div></section>
    <datalist id="lEns">${ensembles().map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <datalist id="lFam">${famillesDecor().map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <datalist id="lLieu">${lieux().map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <div class="seqs">${Q.map(carteSeq).join("") || `<p class="hint">Pas encore dépouillé : ajoute la première séquence.</p>`}</div>
    <button class="btn" id="addSeq">+ Séquence ${esc(String(prochainNum(Q)))}</button>`;

  brancherVersions(C, spec);
  const done = async r => { if (r) await app.refresh(); };
  $("dTxt").onchange = ev => { courant = +ev.target.value; app.rerender(); };
  $("dFiche").onclick = () => app.openFiche(e.id);
  $("addSeq").onclick = async () => done(await creerSequence({ episode_id: e.id, numero: String(prochainNum(Q)), int_ext: "INT", jour_nuit: "JOUR" }));
  C.onchange = async ev => {
    const t = ev.target;
    if (t.dataset.dep) return done(await majDep(e.id, { [t.dataset.dep]: t.dataset.dep === "version_id" ? (+t.value || null) : (t.value.trim() || null) }));
    if (t.dataset.q) {
      let v = t.value.trim() || null;
      if (t.dataset.f === "duree") { v = versIntervalle(t.value); if (v === undefined) return toast("Durée illisible : écris 1'30, 1:30 ou 45\"", true); }
      if (t.dataset.f === "numero" && !v) return toast("Il faut un numéro", true);
      return done(await majSequence(+t.dataset.q, { [t.dataset.f]: v }));
    }
  };
  C.onkeydown = async ev => {
    const t = ev.target; if (!t.dataset.add || ev.key !== "Enter") return;
    ev.preventDefault();
    const x = lireElement(t.value, t.closest(".seq").querySelector("[data-cat]").value); if (!x) return;
    done(await creerElement({ sequence_id: +t.dataset.add, ...x }));
  };
  C.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.delEl) { ev.stopPropagation(); return done(await supprElement(+t.dataset.delEl)); }
    if (t.dataset.delSeq) return confirmer(t) && done(await supprSequence(+t.dataset.delSeq));
    const chipEl = t.closest("[data-el]"); if (chipEl) return editerElement(S.elements.find(x => x.id === +chipEl.dataset.el), done);
  };
}

const prochainNum = Q => { const n = Q.map(q => parseInt(q.numero, 10)).filter(x => !isNaN(x)); return (n.length ? Math.max(...n) : 0) + 1; };
// « Lila : Camille Lavabre ×2 » → libellé, comédien, quantité
function lireElement(raw, categorie) {
  let s = raw.trim(); if (!s) return null;
  let quantite = 1; const m = /\s*[×x]\s*(\d+)$/.exec(s); if (m) { quantite = +m[1]; s = s.slice(0, m.index).trim(); }
  let comedien = null; const i = s.indexOf(":"); if (i > 0 && ["role", "silhouette", "voix_off"].includes(categorie)) { comedien = s.slice(i + 1).trim() || null; s = s.slice(0, i).trim(); }
  return { categorie, libelle: s, quantite, comedien };
}
const ORDRE_CAT = Object.keys(CAT);
function carteSeq(q) {
  const E = elementsDe(q.id).slice().sort((a, b) => ORDRE_CAT.indexOf(a.categorie) - ORDRE_CAT.indexOf(b.categorie) || a.id - b.id);
  const cats = [...new Set(E.map(x => x.categorie))];
  const champ = (f, ph, attrs = "") => `<input type="text" data-q="${q.id}" data-f="${f}" value="${esc(f === "duree" ? minutage(secondes(q.duree)) : q[f] || "")}" placeholder="${ph}" ${attrs}>`;
  const sel = (f, opts, lab) => `<select data-q="${q.id}" data-f="${f}" aria-label="${lab}">${opts.map(o => `<option${o === q[f] ? " selected" : ""}>${o}</option>`).join("")}</select>`;
  return `<section class="seq"><div class="seq-l1">
      <label class="num">Séq.${champ("numero", "1")}</label>
      <label>Effet<span class="row" style="gap:4px;flex-wrap:nowrap">${sel("int_ext", ["INT", "EXT", "INT/EXT"], "Intérieur ou extérieur")}${sel("jour_nuit", ["JOUR", "NUIT", "SOIR", "MATIN"], "Jour ou nuit")}</span></label>
      <label>Décor${champ("decor", "Cuisine Fast Mush")}</label>
      <label>Famille de décor${champ("famille_decor", "Domicile", 'list="lFam"')}</label>
      <label>Lieu de tournage${champ("lieu_tournage", "39 cité industrielle", 'list="lLieu"')}</label>
      <label class="dur">Durée${champ("duree", "1'30")}</label>
      <button class="x-del" data-del-seq="${q.id}" aria-label="Supprimer la séquence">×</button></div>
    <label class="act">Action<textarea data-q="${q.id}" data-f="resume" rows="2" class="resume" placeholder="Ce qui se passe dans la séquence">${esc(q.resume || "")}</textarea></label>
    <div class="els">${cats.map(c => `<div class="elrow"><span class="lab">${CAT[c]}</span>${E.filter(x => x.categorie === c).map(x => `<span class="tagx cat k-${c}" data-el="${x.id}" title="Cliquer pour modifier">${esc(x.libelle)}${x.comedien ? ` <i>· ${esc(x.comedien)}</i>` : ""}${x.quantite > 1 ? " ×" + x.quantite : ""}${x.mineur ? " <b>mineur·e</b>" : ""}<button class="x-del" data-del-el="${x.id}" aria-label="Retirer">×</button></span>`).join("")}</div>`).join("")}
      <div class="elf"><select data-cat aria-label="Catégorie">${Object.entries(CAT).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>
        <input type="text" data-add="${q.id}" placeholder="Ajouter puis Entrée · rôle : « Lila : Camille Lavabre » · quantité : « Figurants ×5 »" aria-label="Nouvel élément"></div></div></section>`;
}

function editerElement(x, done) {
  if (!x) return;
  const dlg = $("dlg"), perso = ["role", "silhouette", "voix_off"];
  dlg.innerHTML = `<form id="ef"><h2>${esc(CAT[x.categorie])}</h2>
    <label class="lab" for="eC">Catégorie</label><select id="eC">${Object.entries(CAT).map(([k, t]) => `<option value="${k}"${k === x.categorie ? " selected" : ""}>${t}</option>`).join("")}</select>
    <label class="lab" for="eL">Libellé</label><input type="text" id="eL" value="${esc(x.libelle)}" style="width:100%" required>
    <div id="eP"${perso.includes(x.categorie) ? "" : " hidden"}><label class="lab" for="eM">Comédien·ne</label><input type="text" id="eM" value="${esc(x.comedien || "")}" style="width:100%" placeholder="Proposition ou choix retenu">
      <label class="case"><input type="checkbox" id="eMi"${x.mineur ? " checked" : ""}> Mineur·e</label></div>
    <label class="lab" for="eQ">Quantité</label><input type="number" id="eQ" min="1" value="${x.quantite}" style="width:90px">
    <label class="lab" for="eN">Notes</label><input type="text" id="eN" value="${esc(x.notes || "")}" style="width:100%">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="eX">Annuler</button><button class="btn">Enregistrer</button></div></form>`;
  dlg.showModal();
  $("eC").onchange = () => $("eP").hidden = !perso.includes($("eC").value);
  $("eX").onclick = () => dlg.close();
  $("ef").onsubmit = async ev => {
    ev.preventDefault();
    const r = await majElement(x.id, { categorie: $("eC").value, libelle: $("eL").value.trim(), comedien: $("eM").value.trim() || null, mineur: $("eMi").checked, quantite: Math.max(1, +$("eQ").value || 1), notes: $("eN").value.trim() || null });
    dlg.close(); done(r);
  };
}
// Double clic de confirmation (pas de confirm() bloquant)
function confirmer(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = "Sûr ?"; setTimeout(() => { delete b.dataset.sure; b.textContent = "×"; }, 3000); return false; }
