// Dépouillement : par texte, tous les textes, par décor, casting. Tout se modifie dans chacune des vues.
import { S, ep, sequencesDe, versionsDe, depDe, majDep, creerSequence, majSequence, supprSequence, creerElement, majElement, supprElement,
  programmer, connaitreComedien , etatDep } from "../store.js";
import { CAT } from "../labels.js";
import { $, esc, toast , chipDep } from "../ui.js";
import { app } from "../app.js";
import { fenetreExport } from "../export.js";
import { assistantDepouillement } from "../assistant.js";
import { blocVersions, brancherVersions, horodatage } from "../versions.js";
import { secondes, minutage, versIntervalle, elts, libelles, personnages, dureeTexte, statuts, versionDep, textesDep, famillesDecor, lieux, triNum,
  nomSession, sessionDe, dansSession, libelleSession, optionsSessions, nomsComediens } from "./commun-prod.js";

let vue = "texte", courant = null, filtreSes = "", saisie = null, tri = localStorage.getItem("splash_dep_tri") || "session";  // saisie : { q, cat } = champ « + » ouvert
const VUES = [["texte", "Par texte"], ["tous", "Tous les textes"], ["decor", "Par décor"], ["casting", "Casting"]];
const COLS_CAT = ["silhouette", "voix_off", "figuration", "costume", "maquillage", "accessoire", "vehicule", "vfx", "effet", "son", "autre"];
const PERSO = ["role", "silhouette", "voix_off"];

// ---------- Contenus (versions et exports) ----------
const filtres = () => textesDep(tri).filter(e => dansSession(e, filtreSes));
const sousTitre = () => libelleSession(filtreSes);
function contenuTexte(id) {
  const e = ep(id), d = depDe(id);
  return {
    titre: `Dépouillement · ${e.titre}`, nom_fichier: e.titre,
    sous_titre: [e.code, nomSession(id), versionDep(id) && "texte " + versionDep(id), minutage(dureeTexte(id))].filter(Boolean).join(" · "),
    sections: [
      { titre: "", colonnes: ["Session de tournage", "Version du texte", "Propositions de casting", "Notes"], lignes: [[nomSession(id), versionDep(id), d?.casting || "", d?.notes || ""]] },
      { titre: "Séquences", colonnes: ["Séq.", "INT/EXT", "Jour/nuit", "Décor", "Famille de décor", "Lieu de tournage", "Action", "Durée", "Rôles (comédien·nes)", ...COLS_CAT.map(c => CAT[c])],
        lignes: sequencesDe(id).map(q => [q.numero, q.int_ext || "", q.jour_nuit || "", q.decor || "", q.famille_decor || "", q.lieu_tournage || "", q.resume || "", minutage(secondes(q.duree)),
          personnages(q.id), ...COLS_CAT.map(c => libelles(q.id, c))]) },
    ],
  };
}
function contenuTous() {
  return {
    titre: "Dépouillement · tous les textes", nom_fichier: "tous" + (filtreSes ? "-" + sousTitre() : ""), sous_titre: sousTitre(),
    sections: [{ titre: "", colonnes: ["Code", "Session", "Texte", "Statut FTV / M4", "Version", "Durée", "Séq.", "INT/EXT", "Jour/nuit", "Décor", "Lieu de tournage", "Action", "Rôles (comédien·nes)", ...COLS_CAT.map(c => CAT[c])],
      lignes: filtres().flatMap(e => { const Q = sequencesDe(e.id);
        const tete = [e.code, nomSession(e.id), e.titre, statuts(e), versionDep(e.id), minutage(dureeTexte(e.id))];
        return Q.length ? Q.map((q, i) => [...(i ? ["", "", "", "", "", ""] : tete), q.numero, q.int_ext || "", q.jour_nuit || "", q.decor || "", q.lieu_tournage || "", q.resume || "", personnages(q.id), ...COLS_CAT.map(c => libelles(q.id, c))])
          : [[...tete, "", "", "", "", "", "Pas encore dépouillé", "", ...COLS_CAT.map(() => "")]]; }) }],
  };
}
const lignesDecor = () => filtres().flatMap(e => sequencesDe(e.id).map(q => ({ e, q })));
const familles = L => [...new Set(L.map(x => x.q.famille_decor || "Sans famille"))].sort((a, b) => (a === "Sans famille") - (b === "Sans famille") || a.localeCompare(b));
const dansFamille = (L, f) => L.filter(x => (x.q.famille_decor || "Sans famille") === f).sort((a, b) => (a.q.decor || "").localeCompare(b.q.decor || "") || a.e.id - b.e.id || triNum(a.q.numero, b.q.numero));
function contenuDecor() {
  const L = lignesDecor();
  return { titre: "Dépouillement · décors", nom_fichier: "decors", sous_titre: sousTitre(),
    sections: familles(L).map(f => ({ titre: f, colonnes: ["Décor", "Session", "Texte", "Séq.", "INT/EXT", "Jour/nuit", "Lieu de tournage", "Personnages", "Décor (éléments)"],
      lignes: dansFamille(L, f).map(({ e, q }) => [q.decor || "", nomSession(e.id), e.titre, q.numero, q.int_ext || "", q.jour_nuit || "", q.lieu_tournage || "", personnages(q.id), libelles(q.id, "decor")]) })) };
}
export function castingDe(id) {
  const all = cat => sequencesDe(id).flatMap(q => elts(q.id, cat));
  const uniq = L => [...new Map(L.map(x => [x.libelle.toLowerCase(), x])).values()];
  const roles = uniq(all("role")), sil = uniq(all("silhouette")), vo = uniq(all("voix_off"));
  const fig = sequencesDe(id).reduce((m, q) => Math.max(m, elts(q.id, "figuration").reduce((t, x) => t + x.quantite, 0)), 0);
  return { roles, sil, vo, mineurs: [...roles, ...sil].filter(x => x.mineur), fig };
}
const nomsPerso = L => L.map(x => x.libelle + (x.comedien ? ` (${x.comedien})` : "")).join("\n");
function contenuCasting() {
  return { titre: "Dépouillement · casting", nom_fichier: "casting", sous_titre: sousTitre(),
    sections: [{ titre: "", colonnes: ["Code", "Texte", "Session", "Rôles (comédien·nes)", "Nb", "Propositions de casting", "Silhouettes", "Nb", "Voix off", "Nb", "Mineurs", "Figurants (max par séq.)"],
      lignes: filtres().map(e => { const c = castingDe(e.id);
        return [e.code, e.titre, nomSession(e.id), nomsPerso(c.roles), c.roles.length || "", depDe(e.id)?.casting || "", nomsPerso(c.sil), c.sil.length || "", nomsPerso(c.vo), c.vo.length || "", c.mineurs.map(x => x.libelle).join(", "), c.fig || ""]; }) }] };
}

// ---------- Rendu ----------
export function depouillement(el) {
  const demande = +sessionStorage.getItem("dep"); sessionStorage.removeItem("dep");
  if (demande) { courant = demande; vue = "texte"; if (!dansSession(ep(demande) || {}, filtreSes)) filtreSes = ""; }
  el.innerHTML = `<header><h1>Dépouillement<small>Séquences, rôles, décors, accessoires… de chaque texte. Il nourrit le plan de travail et les feuilles de service.</small></h1>
    <div class="tools"><div class="seg" role="tablist">${VUES.map(([k, t]) => `<button data-vue="${k}" aria-pressed="${k === vue}">${t}</button>`).join("")}</div>
    <select id="fSes" aria-label="Session de tournage">${optionsSessions(filtreSes)}</select>
    <select id="fTri" aria-label="Trier"><option value="session"${tri === "session" ? " selected" : ""}>Trier par session de tournage</option><option value="code"${tri === "code" ? " selected" : ""}>Trier par code</option></select>
    <button class="btn ghost" id="dX">Exporter pitchs / scripts</button></div></header>
    <div id="depC"></div>`;
  const C = $("depC");
  $("dX").onclick = () => fenetreExport(filtreSes && filtreSes !== "0" ? { par: "session", val: filtreSes } : { par: "session" });
  el.onclick = el.onchange = el.onkeydown = null;
  el.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => { vue = b.dataset.vue; saisie = null; depouillement(el); });
  $("fSes").onchange = ev => { filtreSes = ev.target.value; saisie = null; depouillement(el); };
  $("fTri").onchange = ev => { tri = ev.target.value; localStorage.setItem("splash_dep_tri", tri); depouillement(el); };
  if (vue === "texte") return rendreTexte(C);
  const [fn, cle, corps] = { tous: [contenuTous, "dep:tous", tableTous], decor: [contenuDecor, "dep:decors", tableDecor], casting: [contenuCasting, "dep:casting", tableCasting] }[vue];
  C.innerHTML = blocVersions({ type: "depouillement", cle, contenu: fn })
    + `<p class="hint">${filtres().length} texte(s) · ${filtres().filter(e => sequencesDe(e.id).length).length} dépouillé(s). Les cases blanches se modifient directement : clique, écris, puis clique ailleurs pour enregistrer (Échap annule).
      Dans les colonnes d'éléments, un élément par ligne : « Lila (Camille Lavabre) », « Figurants ×5 ». Clique un titre pour ouvrir le texte.</p>` + corps();
  brancherVersions(C, { type: "depouillement", cle, contenu: fn });
  brancherCellules(C, el);
}

// ---------- Cases modifiables (tous les textes, par décor, casting) ----------
const lignesCat = (sid, cat) => elts(sid, cat).map(x => x.libelle + (x.comedien ? ` (${x.comedien})` : "") + (x.quantite > 1 ? " ×" + x.quantite : "")).join("\n");
const cell = (attrs, v, cls = "") => `<td class="ed${cls}"><div contenteditable="plaintext-only" ${attrs} data-v="${esc(v)}">${esc(v)}</div></td>`;
const ro = (v, cls = "") => `<td class="${cls}">${esc(v).replace(/\n/g, "<br>")}</td>`;
const selSession = e => `<td class="ed"><select data-ses="${e.id}" aria-label="Session de tournage"><option value="">—</option>${S.sessions.map(x => `<option value="${x.id}"${sessionDe(e.id)?.id === x.id ? " selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></td>`;
const lienTxt = e => `<td class="lien" data-txt="${e.id}">${esc(e.titre)}</td>`;
const champSeq = (q, f, v, cls) => cell(`data-q="${q.id}" data-f="${f}"`, v ?? q[f] ?? "", cls);
const ROLES = ["role", ...COLS_CAT];

function tableTous() {
  const lignes = filtres().map(e => {
    const Q = sequencesDe(e.id);
    const tete = i => i ? `<td colspan="2"></td><td></td><td colspan="3"></td>` : `<td><b>${esc(e.code)}</b></td>${selSession(e)}${lienTxt(e)}${ro(statuts(e))}${ro(versionDep(e.id))}${ro(minutage(dureeTexte(e.id)))}`;
    const rows = Q.map((q, i) => `<tr${i ? "" : ' class="t0"'}>${tete(i)}${champSeq(q, "numero", null, " num")}${champSeq(q, "int_ext")}${champSeq(q, "jour_nuit")}
      ${champSeq(q, "decor")}${champSeq(q, "lieu_tournage")}${champSeq(q, "resume", null, " large")}${champSeq(q, "duree", minutage(secondes(q.duree)))}
      ${ROLES.map(c => cell(`data-q="${q.id}" data-cat="${c}"`, lignesCat(q.id, c))).join("")}</tr>`).join("");
    return rows + `<tr class="${Q.length ? "plus" : "t0 plus"}">${Q.length ? `<td colspan="6"></td>` : tete(0)}<td colspan="${7 + ROLES.length}"><button class="lnk" data-addq="${e.id}">+ séquence${Q.length ? "" : " (pas encore dépouillé)"}</button></td></tr>`;
  }).join("");
  return `<div class="tbl large-tbl"><table class="doc edt"><thead><tr><th>Code</th><th>Session</th><th>Texte</th><th>Statut FTV / M4</th><th>Version</th><th>Durée</th><th>Séq.</th><th>INT/EXT</th><th>Jour/nuit</th><th>Décor</th><th>Lieu de tournage</th><th>Action</th><th>Durée séq.</th>${ROLES.map(c => `<th>${esc(CAT[c])}</th>`).join("")}</tr></thead>
    <tbody>${lignes}</tbody></table></div>`;
}
function tableDecor() {
  const L = lignesDecor();
  if (!L.length) return `<p class="hint">Aucune séquence dépouillée${filtreSes ? " dans cette sélection" : ""}.</p>`;
  return familles(L).map(f => `<h3 class="grp">${esc(f)}</h3><div class="tbl large-tbl"><table class="doc edt"><thead><tr><th>Décor</th><th>Famille de décor</th><th>Session</th><th>Texte</th><th>Séq.</th><th>INT/EXT</th><th>Jour/nuit</th><th>Lieu de tournage</th><th>Personnages</th><th>Décor (éléments)</th></tr></thead><tbody>
    ${dansFamille(L, f).map(({ e, q }) => `<tr>${champSeq(q, "decor")}${champSeq(q, "famille_decor")}${ro(nomSession(e.id))}${lienTxt(e)}${champSeq(q, "numero", null, " num")}${champSeq(q, "int_ext")}${champSeq(q, "jour_nuit")}${champSeq(q, "lieu_tournage")}
      ${cell(`data-q="${q.id}" data-cat="role"`, lignesCat(q.id, "role"))}${cell(`data-q="${q.id}" data-cat="decor"`, lignesCat(q.id, "decor"))}</tr>`).join("")}</tbody></table></div>`).join("");
}
function tableCasting() {
  return `<div class="tbl large-tbl"><table class="doc edt"><thead><tr><th>Code</th><th>Texte</th><th>Session</th><th>Rôles (comédien·nes)</th><th>Nb</th><th>Propositions de casting</th><th>Silhouettes</th><th>Nb</th><th>Voix off</th><th>Nb</th><th>Mineurs</th><th>Figurants (max par séq.)</th></tr></thead><tbody>
    ${filtres().map(e => { const c = castingDe(e.id), sansSeq = !sequencesDe(e.id).length;
      const perso = (cat, L) => sansSeq ? ro(cat === "role" ? "Pas encore dépouillé" : "", "hint") : cell(`data-ept="${e.id}" data-cat="${cat}"`, nomsPerso(L));
      return `<tr><td><b>${esc(e.code)}</b></td>${lienTxt(e)}${selSession(e)}${perso("role", c.roles)}${ro(c.roles.length || "")}${cell(`data-dep="casting" data-ep="${e.id}"`, depDe(e.id)?.casting || "", " large")}
        ${perso("silhouette", c.sil)}${ro(c.sil.length || "")}${perso("voix_off", c.vo)}${ro(c.vo.length || "")}${ro(c.mineurs.map(x => x.libelle).join(", "))}${ro(c.fig || "")}</tr>`; }).join("")}</tbody></table></div>`;
}

function brancherCellules(C, el) {
  const done = async r => { if (r) { const k = cleFocus(); await app.refresh(); refocus(k); } };
  C.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.addq) { const Q = sequencesDe(+t.dataset.addq); return done(await creerSequence({ episode_id: +t.dataset.addq, numero: String(prochainNum(Q)), int_ext: "INT", jour_nuit: "JOUR" })); }
    if (t.dataset.txt) { courant = +t.dataset.txt; vue = "texte"; depouillement(el); }
  };
  C.onchange = async ev => { const t = ev.target; if (t.dataset.ses) done(await programmer(+t.dataset.ses, { session_id: t.value ? +t.value : null })); };
  C.onkeydown = ev => { if (ev.key === "Escape" && ev.target.dataset.v !== undefined) { ev.target.textContent = ev.target.dataset.v; ev.target.blur(); } };
  C.addEventListener("focusout", async ev => {
    const t = ev.target; if (t.dataset?.v === undefined) return;
    const v = t.innerText.replace(/\u00a0/g, " ").trim();
    if (v === t.dataset.v.trim()) return;
    if (t.dataset.dep) return done(await majDep(+t.dataset.ep, { [t.dataset.dep]: v || null }));
    if (t.dataset.ept) return done(await synchroniserTexte(+t.dataset.ept, t.dataset.cat, v));
    if (t.dataset.cat) return done(await synchroniser(+t.dataset.q, t.dataset.cat, v));
    const f = t.dataset.f, x = valeurChamp(f, v);
    if (x === undefined) { t.textContent = t.dataset.v; return; }
    done(await majSequence(+t.dataset.q, { [f]: x }));
  });
}
// Contrôle d'un champ de séquence ; undefined = refusé (un message l'explique).
function valeurChamp(f, v) {
  if (f === "duree") { const x = versIntervalle(v); if (x === undefined) toast("Durée illisible : écris 1'30, 1:30 ou 45\"", true); return x; }
  if (f === "int_ext" || f === "jour_nuit") { const x = v.toUpperCase() || null, ok = f === "int_ext" ? ["INT", "EXT", "INT/EXT"] : ["JOUR", "NUIT", "SOIR", "MATIN"];
    if (x && !ok.includes(x)) { toast("Valeurs possibles : " + ok.join(", "), true); return undefined; } return x; }
  if (f === "numero" && !v) { toast("Il faut un numéro", true); return undefined; }
  return v || null;
}
// Après un enregistrement, la page se redessine : on garde la case où l'on est passé.
export const cleFocus = () => { const a = document.activeElement; return a?.isContentEditable ? [...a.attributes].filter(x => x.name.startsWith("data-") && x.name !== "data-v").map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join("") : null; };
export const refocus = k => { const n = k && document.querySelector("[contenteditable]" + k); if (n) { n.focus(); const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } };

// « Lila (Camille Lavabre) ×2 » → libellé, comédien, quantité
function lireLignes(texte, categorie) {
  const perso = PERSO.includes(categorie);
  return texte.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    let s = l, quantite = 1, comedien = null;
    const m = /\s*[×x]\s*(\d+)$/.exec(s); if (m) { quantite = +m[1]; s = s.slice(0, m.index).trim(); }
    const c = perso && /^(.*?)\s*\(([^)]*)\)$/.exec(s); if (c) { s = c[1].trim(); comedien = c[2].trim() || null; }
    return { libelle: s, comedien, quantite };
  });
}
// Une séquence, une catégorie : on garde ceux qui restent (notes, mineur), on ajoute les nouveaux, on retire les absents.
async function synchroniser(sid, categorie, texte) {
  const perso = PERSO.includes(categorie), voulus = lireLignes(texte, categorie), E = elts(sid, categorie);
  for (const x of E) if (!voulus.some(w => w.libelle.toLowerCase() === x.libelle.toLowerCase())) await supprElement(x.id);
  for (const w of voulus) {
    if (w.comedien) await connaitreComedien(w.comedien);
    const x = E.find(y => y.libelle.toLowerCase() === w.libelle.toLowerCase());
    if (!x) await creerElement({ sequence_id: sid, categorie, ...w });
    else if (x.libelle !== w.libelle || x.quantite !== w.quantite || (perso && (x.comedien || null) !== w.comedien)) await majElement(x.id, perso ? w : { libelle: w.libelle, quantite: w.quantite });
  }
  return true;
}
// Casting d'un texte : un rôle peut être dans plusieurs séquences. Changer son comédien le change partout ;
// un rôle ajouté va dans la 1re séquence ; un rôle retiré disparaît de toutes.
async function synchroniserTexte(id, categorie, texte) {
  const Q = sequencesDe(id), E = Q.flatMap(q => elts(q.id, categorie)), voulus = lireLignes(texte, categorie);
  for (const x of E) if (!voulus.some(w => w.libelle.toLowerCase() === x.libelle.toLowerCase())) await supprElement(x.id);
  for (const w of voulus) {
    if (w.comedien) await connaitreComedien(w.comedien);
    const L = E.filter(y => y.libelle.toLowerCase() === w.libelle.toLowerCase());
    if (!L.length) await creerElement({ sequence_id: Q[0].id, categorie, libelle: w.libelle, comedien: w.comedien, quantite: w.quantite });
    for (const x of L) if (x.libelle !== w.libelle || (x.comedien || null) !== w.comedien) await majElement(x.id, { libelle: w.libelle, comedien: w.comedien });
  }
  return true;
}

// ---------- Par texte ----------
// Liste des textes, groupée par session quand on trie par session ; « V2 dépouillé » en fin de ligne.
function optionsTextes(T, id) {
  const opt = x => { const d = etatDep(x.id); return `<option value="${x.id}"${x.id === id ? " selected" : ""}>${esc(x.code)} · ${esc(x.titre)}${d ? " · " + d.libelle + (d.aRevoir ? " (V" + d.derniere + " à revoir)" : "") : ""}</option>`; };
  if (tri !== "session") return T.map(opt).join("");
  const G = []; T.forEach(x => { const n = nomSession(x.id) || "Sans session"; (G.at(-1)?.[0] === n ? G.at(-1)[1] : (G.push([n, []]), G.at(-1)[1])).push(x); });
  return G.map(([n, L]) => `<optgroup label="${esc(n)}">${L.map(opt).join("")}</optgroup>`).join("");
}
function rendreTexte(C) {
  const T = filtres();
  if (!T.some(e => e.id === courant)) courant = T[0]?.id ?? null;
  const e = ep(courant);
  if (!e) { C.innerHTML = `<p class="hint">${filtreSes ? "Aucun texte dans cette sélection." : "Aucun script validé par FTV et M4 pour l'instant."}</p>`; return; }
  const d = depDe(e.id) || {}, Q = sequencesDe(e.id), V = versionsDe(e.id).filter(v => v.type === "script"), vd = V.find(v => v.id === d.version_id);
  const plusRecente = vd && V.some(v => v.numero > vd.numero);
  const spec = { type: "depouillement", cle: "dep:" + e.id, contenu: () => contenuTexte(e.id) };
  C.innerHTML = `<div class="deptete">
    <select id="dTxt" aria-label="Texte">${optionsTextes(T, e.id)}</select>
    <button class="btn ghost mini" id="dFiche">Fiche du texte</button><button class="btn mini ia" id="dIA" title="L'assistant lit le script et propose un dépouillement">✨ Assistant</button>
    <span class="hint">${T.length > 1 ? `${T.findIndex(x => x.id === e.id) + 1} / ${T.length} · ` : ""}${Q.length} séquence${Q.length > 1 ? "s" : ""} · ${minutage(dureeTexte(e.id)) || "durée à saisir"} · ${statuts(e)}</span>${chipDep(etatDep(e.id))}<span class="hint">${d.maj_le ? " · modifié le " + horodatage(d.maj_le) : ""}</span></div>
    ${blocVersions(spec)}
    ${plusRecente ? `<div class="warn">⚠ Le dépouillement porte sur la V${vd.numero}, mais une version plus récente du texte existe (V${V.at(-1).numero}). À revoir.</div>` : ""}
    <section class="col dephead"><div class="grid4">
      <label>Session de tournage<select data-ses="${e.id}"><option value="">Pas de session</option>${S.sessions.map(x => `<option value="${x.id}"${sessionDe(e.id)?.id === x.id ? " selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>
      <label>Version du texte dépouillée<select data-dep="version_id"><option value="">—</option>${V.map(v => `<option value="${v.id}"${v.id === d.version_id ? " selected" : ""}>V${v.numero}</option>`).join("")}</select></label>
      <label class="span2">Propositions de casting<input type="text" data-dep="casting" value="${esc(d.casting || "")}" placeholder="Créateur : Johann Cuny / Suzanne Gardeux"></label>
      <label class="span4">Notes (vigilance : droits, marques, cascades, mineurs…)<input type="text" data-dep="notes" value="${esc(d.notes || "")}"></label></div></section>
    <datalist id="lFam">${famillesDecor().map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <datalist id="lLieu">${lieux().map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <div class="seqs">${Q.map(carteSeq).join("") || `<p class="hint">Pas encore dépouillé : ajoute la première séquence.</p>`}</div>
    <button class="btn" id="addSeq">+ Séquence ${esc(String(prochainNum(Q)))}</button>`;

  brancherVersions(C, spec);
  const done = async r => { if (r) await app.refresh(); };
  $("dTxt").onchange = ev => { courant = +ev.target.value; saisie = null; app.rerender(); };
  $("dFiche").onclick = () => app.openFiche(e.id);
  $("dIA").onclick = () => assistantDepouillement(e.id);
  $("addSeq").onclick = async () => done(await creerSequence({ episode_id: e.id, numero: String(prochainNum(Q)), int_ext: "INT", jour_nuit: "JOUR" }));
  C.querySelector("[data-add]")?.focus();
  C.onchange = async ev => {
    const t = ev.target;
    if (t.dataset.ses) return done(await programmer(e.id, { session_id: t.value ? +t.value : null }));
    if (t.dataset.dep) return done(await majDep(e.id, { [t.dataset.dep]: t.dataset.dep === "version_id" ? (+t.value || null) : (t.value.trim() || null) }));
    if (t.dataset.q) { const v = valeurChamp(t.dataset.f, t.value.trim()); if (v !== undefined) done(await majSequence(+t.dataset.q, { [t.dataset.f]: v })); }
  };
  C.onkeydown = async ev => {
    const t = ev.target; if (!t.dataset.add) return;
    if (ev.key === "Escape") { saisie = null; return app.rerender(); }
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const [x] = lireLignes(t.value, t.dataset.cat); if (!x) return;
    t.disabled = true;
    done(await creerElement({ sequence_id: +t.dataset.add, categorie: t.dataset.cat, ...x }));  // le champ reste ouvert pour le suivant
  };
  // Champ « + » laissé vide : il se referme.
  C.addEventListener("focusout", ev => { const t = ev.target; if (t.dataset?.add && !t.value.trim() && !t.disabled) setTimeout(() => { if (saisie && t.isConnected && document.activeElement !== t) { saisie = null; app.rerender(); } }, 200); });
  C.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.delEl) { ev.stopPropagation(); return done(await supprElement(+t.dataset.delEl)); }
    if (t.dataset.delSeq) return confirmer(t) && done(await supprSequence(+t.dataset.delSeq));
    if (t.dataset.plus) {
      const [q, cat] = t.dataset.plus.split(":");
      if (PERSO.includes(cat)) return ajouterPersonne(+q, cat, done);
      saisie = { q: +q, cat }; return app.rerender();
    }
    const chipEl = t.closest("[data-el]"); if (chipEl) return editerElement(S.elements.find(x => x.id === +chipEl.dataset.el), done);
  };
}

const prochainNum = Q => { const n = Q.map(q => parseInt(q.numero, 10)).filter(x => !isNaN(x)); return (n.length ? Math.max(...n) : 0) + 1; };
const ORDRE_CAT = Object.keys(CAT);
const AIDE = { figuration: "Figurants ×5", accessoire: "Petite tasse", costume: "Tenue de chef", decor: "Fond vert", vehicule: "Scooter", effet: "Fumée", son: "Musique d'ambiance", vfx: "Incrustation écran", maquillage: "Faux sang" };
function carteSeq(q) {
  const champ = (f, ph, attrs = "") => `<input type="text" data-q="${q.id}" data-f="${f}" value="${esc(f === "duree" ? minutage(secondes(q.duree)) : q[f] || "")}" placeholder="${ph}" ${attrs}>`;
  const sel = (f, opts, lab) => `<select data-q="${q.id}" data-f="${f}" aria-label="${lab}">${opts.map(o => `<option${o === q[f] ? " selected" : ""}>${o}</option>`).join("")}</select>`;
  const ligne = c => {
    const E = elts(q.id, c), ouvert = saisie && saisie.q === q.id && saisie.cat === c;
    return `<div class="elrow${E.length || ouvert ? "" : " vide"}"><span class="lab">${CAT[c]}</span><span class="elchips">
      ${E.map(x => `<span class="tagx cat k-${c}" data-el="${x.id}" title="Cliquer pour modifier">${esc(x.libelle)}${x.comedien ? ` <i>· ${esc(x.comedien)}</i>` : ""}${x.quantite > 1 ? " ×" + x.quantite : ""}${x.mineur ? " <b>mineur·e</b>" : ""}<button class="x-del" data-del-el="${x.id}" aria-label="Retirer">×</button></span>`).join("")}
      ${ouvert ? `<input type="text" class="elin" data-add="${q.id}" data-cat="${c}" placeholder="${esc(AIDE[c] || "")} · Entrée pour ajouter, Échap pour fermer" aria-label="Ajouter : ${esc(CAT[c])}">`
        : `<button class="plus" data-plus="${q.id}:${c}" title="Ajouter : ${esc(CAT[c])}" aria-label="Ajouter : ${esc(CAT[c])}">+</button>`}</span></div>`;
  };
  return `<section class="seq"><div class="seq-l1">
      <label class="num">Séq.${champ("numero", "1")}</label>
      <label>Effet<span class="row" style="gap:4px;flex-wrap:nowrap">${sel("int_ext", ["INT", "EXT", "INT/EXT"], "Intérieur ou extérieur")}${sel("jour_nuit", ["JOUR", "NUIT", "SOIR", "MATIN"], "Jour ou nuit")}</span></label>
      <label>Décor${champ("decor", "Cuisine Fast Mush")}</label>
      <label>Famille de décor${champ("famille_decor", "Domicile", 'list="lFam"')}</label>
      <label>Lieu de tournage${champ("lieu_tournage", "39 cité industrielle", 'list="lLieu"')}</label>
      <label class="dur">Durée${champ("duree", "1'30")}</label>
      <button class="x-del" data-del-seq="${q.id}" aria-label="Supprimer la séquence">×</button></div>
    <label class="act">Action<textarea data-q="${q.id}" data-f="resume" rows="2" class="resume" placeholder="Ce qui se passe dans la séquence">${esc(q.resume || "")}</textarea></label>
    <div class="els">${ORDRE_CAT.map(ligne).join("")}</div></section>`;
}

// Rôle, silhouette, voix off : le personnage et, si on le connaît, le comédien (ajouté à la liste s'il est nouveau).
function ajouterPersonne(sid, categorie, done) {
  const dlg = $("dlg"), noms = nomsComediens();
  dlg.innerHTML = `<form id="pf"><h2>Ajouter : ${esc(CAT[categorie])}</h2>
    <label class="lab" for="pR">${categorie === "voix_off" ? "Voix" : "Rôle"}</label><input type="text" id="pR" style="width:100%" required placeholder="Lila">
    <label class="lab" for="pC">Comédien·ne <span class="hint">(facultatif)</span></label><input type="text" id="pC" list="lCom" style="width:100%" placeholder="Choisir dans la liste ou écrire un nouveau nom">
    <datalist id="lCom">${noms.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <p class="hint" id="pNew" hidden>Nouveau nom : il sera ajouté à la liste des comédien·nes.</p>
    <label class="case"><input type="checkbox" id="pMi"> Mineur·e</label>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="pX">Annuler</button><button type="button" class="btn ghost" id="pEnc">Ajouter et continuer</button><button class="btn">Ajouter</button></div></form>`;
  dlg.showModal(); $("pR").focus();
  $("pC").oninput = () => { const v = $("pC").value.trim().toLowerCase(); $("pNew").hidden = !v || noms.some(n => n.toLowerCase() === v); };
  $("pX").onclick = () => dlg.close();
  const ajouter = async encore => {
    const libelle = $("pR").value.trim(), comedien = $("pC").value.trim() || null; if (!libelle) return $("pR").reportValidity();
    if (comedien) await connaitreComedien(comedien);
    const r = await creerElement({ sequence_id: sid, categorie, libelle, comedien, mineur: $("pMi").checked, quantite: 1 });
    if (encore && r) { $("pR").value = $("pC").value = ""; $("pMi").checked = false; $("pNew").hidden = true; $("pR").focus(); app.refresh(); }
    else { dlg.close(); done(r); }
  };
  $("pEnc").onclick = () => ajouter(true);
  $("pf").onsubmit = ev => { ev.preventDefault(); ajouter(false); };
}

function editerElement(x, done) {
  if (!x) return;
  const dlg = $("dlg");
  dlg.innerHTML = `<form id="ef"><h2>${esc(CAT[x.categorie])}</h2>
    <label class="lab" for="eC">Catégorie</label><select id="eC">${Object.entries(CAT).map(([k, t]) => `<option value="${k}"${k === x.categorie ? " selected" : ""}>${t}</option>`).join("")}</select>
    <label class="lab" for="eL">Libellé</label><input type="text" id="eL" value="${esc(x.libelle)}" style="width:100%" required>
    <div id="eP"${PERSO.includes(x.categorie) ? "" : " hidden"}><label class="lab" for="eM">Comédien·ne</label><input type="text" id="eM" list="lCom2" value="${esc(x.comedien || "")}" style="width:100%" placeholder="Proposition ou choix retenu">
      <datalist id="lCom2">${nomsComediens().map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <label class="case"><input type="checkbox" id="eMi"${x.mineur ? " checked" : ""}> Mineur·e</label></div>
    <label class="lab" for="eQ">Quantité</label><input type="number" id="eQ" min="1" value="${x.quantite}" style="width:90px">
    <label class="lab" for="eN">Notes</label><input type="text" id="eN" value="${esc(x.notes || "")}" style="width:100%">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="eX">Annuler</button><button class="btn">Enregistrer</button></div></form>`;
  dlg.showModal();
  $("eC").onchange = () => $("eP").hidden = !PERSO.includes($("eC").value);
  $("eX").onclick = () => dlg.close();
  $("ef").onsubmit = async ev => {
    ev.preventDefault();
    const comedien = PERSO.includes($("eC").value) ? $("eM").value.trim() || null : null;
    if (comedien) await connaitreComedien(comedien);
    const r = await majElement(x.id, { categorie: $("eC").value, libelle: $("eL").value.trim(), comedien, mineur: $("eMi").checked, quantite: Math.max(1, +$("eQ").value || 1), notes: $("eN").value.trim() || null });
    dlg.close(); done(r);
  };
}
// Double clic de confirmation (pas de confirm() bloquant)
function confirmer(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = "Sûr ?"; setTimeout(() => { delete b.dataset.sure; b.textContent = "×"; }, 3000); return false; }
