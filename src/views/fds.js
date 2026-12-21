// Feuille de service d'un jour. Elle est générée depuis le plan de travail et le dépouillement,
// puis tout y est modifiable : chaque texte se remplace ou s'efface, on ajoute des lignes et des blocs,
// on supprime ce qui ne sert pas. Les retouches sont gardées à part (fds.contenu) :
//   cellules { clé: texte }   textes remplacés
//   masques  { clé: true }    blocs ou lignes supprimés
//   ajouts   { bloc: [id] }   lignes ajoutées
//   blocs    [{ id }]         blocs libres ajoutés
import { S, ep, interv, joursPDT, sequencesDuJour, majFds, isProd } from "../store.js";
import { POSTES, POSTE_CAT } from "../labels.js";
import { $, esc, toast } from "../ui.js";
import { app } from "../app.js";
import { blocVersions, brancherVersions, horodatage } from "../versions.js";
import { secondes, minutage, elts, personnages, effet, codeSeq } from "./commun-prod.js";
import { titreJour, numJour, bilanJour, editerJour } from "./planning.js";
import { cleFocus, refocus } from "./depouillement.js";

const hm = t => t ? String(t).slice(0, 5).replace(":", "h") : "";
const dateLongue = d => d ? new Date(d + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).toUpperCase() : "DATE À FIXER";
const vide = () => ({ cellules: {}, masques: {}, ajouts: {}, blocs: [] });
// Copie de travail : plusieurs retouches peuvent partir avant que la page ne se recharge.
let travail = null, enCours = 0;
const retouches = j => (enCours && travail?.jid === j.id ? travail.c : { ...vide(), ...(S.fds.find(x => x.jour_id === j.id)?.contenu || {}) });

// ---------- Ce que la feuille contient avant retouches ----------
function genere(j) {
  const Q = sequencesDuJour(j.id), b = bilanJour(j), J = joursPDT(), lendemain = J[J.findIndex(x => x.id === j.id) + 1];
  const gens = new Map();
  Q.forEach(q => ["role", "silhouette"].forEach(cat => elts(q.id, cat).forEach(x => {
    const nom = x.comedien || x.libelle, g = gens.get(nom) || { nom, cat, roles: new Set(), seqs: [], mineur: false };
    g.roles.add(x.libelle); if (!g.seqs.includes(codeSeq(q))) g.seqs.push(codeSeq(q)); if (cat === "role") g.cat = "role"; if (x.mineur) g.mineur = true; gens.set(nom, g);
  })));
  const G = [...gens.values()].sort((a, c) => (a.cat === "role" ? 0 : 1) - (c.cat === "role" ? 0 : 1));
  const auto = {};
  Q.forEach(q => { const par = {};
    Object.entries(POSTE_CAT).forEach(([cat, poste]) => elts(q.id, cat).forEach(x => (par[poste] ??= []).push(x.libelle + (x.quantite > 1 ? " ×" + x.quantite : ""))));
    Object.entries(par).forEach(([poste, L]) => (auto[poste] ??= []).push([codeSeq(q), L.join(", ")])); });
  const textes = [...new Set(Q.map(q => q.episode_id))].map(ep).filter(Boolean);
  const real = interv(j.realisateur_id)?.nom;
  const contact = t => ({ id: "t" + t.id, cells: [t.poste, t.nom, t.telephone || ""] });
  const parService = POSTES.map(p => [p, S.equipeTech.filter(t => t.service === p).map(t => t.nom)]).filter(([, L]) => L.length);
  const L = lendemain && bilanJour(lendemain);
  const blocs = [
    { id: "entete", kind: "entete", champs: { soc: "M4 FILMS", soc2: "Production", titre: "SPLASH", real: real ? "réalisé par " + real : "Réal à préciser",
      bandeau: "FEUILLE DE SERVICE DU " + dateLongue(j.date), jour: `Jour ${numJour(j)} sur ${J.length}` } },
    { id: "horaires", kind: "table", titre: "", colonnes: ["PAT", "Fin prévue", "Repas", "Météo"], lignes: [{ id: "r", cells: [hm(j.pat), hm(j.fin), j.repas || "", ""] }], gros: [0, 1] },
    { id: "contacts", kind: "table", titre: "CONTACTS", colonnes: ["Poste", "Nom", "Téléphone"], ajout: true,
      lignes: S.equipeTech.filter(t => ["PROD", "RÉGIE", "MISE EN SCÈNE"].includes(t.service)).map(contact) },
    { id: "equipe", kind: "texte", titre: "ÉQUIPE", texte: parService.map(([p, N]) => `${p} : ${N.join(", ")}`).join(" — ") },
    { id: "note", kind: "texte", titre: "NOTE POUR L'ÉQUIPE", texte: "" },
    { id: "rdv", kind: "table", titre: "RENDEZ-VOUS", colonnes: ["Décor(s)", "Lieu", "Adresse", "Loges / régie", "Véhicules"],
      lignes: [{ id: "r", cells: [b.decors.join(", "), j.lieu || "", j.adresse || "", "", ""] }] },
    { id: "conv", kind: "table", titre: "CONVOCATION PAR POSTE", colonnes: POSTES, lignes: [{ id: "r", cells: POSTES.map(() => "") }], centre: true },
    { id: "comed", kind: "table", titre: "COMÉDIEN·NES ET SILHOUETTES", colonnes: ["Comédien·ne", "Rôles", "Séquences", "Pick-up", "HMC", "PAT"], ajout: true,
      lignes: G.map(g => ({ id: "g:" + g.nom, cells: [g.nom + (g.cat === "silhouette" ? " (silhouette)" : "") + (g.mineur ? " · mineur·e" : ""), [...g.roles].join(", "), g.seqs.join(" - "), "", "", ""] })) },
    { id: "orga", kind: "table", titre: "ORGANISATION", colonnes: ["Séq.", "Horaire", "Effet", "Décor", "Résumé", "Casting", "Minutage"], ajout: true,
      lignes: [...textes.flatMap(e => [{ id: "e:" + e.id, groupe: true, cells: [`${e.code} · ${e.titre}`] },
        ...Q.filter(q => q.episode_id === e.id).map(q => ({ id: "q:" + q.id, cells: [codeSeq(q), q.horaire || "", effet(q), q.decor || "", q.resume || "", personnages(q.id), minutage(secondes(q.duree))] }))]),
        ...(Q.length ? [{ id: "tot", total: true, cells: ["Total", "", "", "", "", "", minutage(b.duree)] }] : [])] },
    ...POSTES.map(p => ({ id: "p:" + p, kind: "poste", titre: p, colonnes: ["Séq.", "Note"], ajout: true,
      lignes: (auto[p] || []).map(([s, t]) => ({ id: "a:" + s, cells: [s, t] })), siVide: "R.A.S." })),
    ...(lendemain ? [{ id: "prev", kind: "table", titre: "PRÉVISIONS DU " + dateLongue(lendemain.date), colonnes: ["PAT", "Fin", "Lieu", "Textes", "Comédien·nes"],
      lignes: [{ id: "r", cells: [hm(lendemain.pat), hm(lendemain.fin), lendemain.lieu || "", [...new Set(L.Q.map(q => ep(q.episode_id)?.titre))].join(" · "), L.gens.join(", ")] }] }] : []),
  ];
  return blocs;
}

// Applique les retouches : textes remplacés, lignes ajoutées, masques. Renvoie aussi la clé de chaque texte.
function modele(j) {
  const R = retouches(j), val = (k, d) => k in R.cellules ? R.cellules[k] : d;
  const blocs = [...genere(j), ...R.blocs.map(b => ({ id: b.id, kind: "texte", titre: "NOUVEAU BLOC", texte: "", libre: true }))];
  return { R, val, blocs: blocs.filter(b => !R.masques[b.id]).map(b => ({ ...b,
    lignes: b.lignes && [...b.lignes, ...(R.ajouts[b.id] || []).map(id => ({ id, ajoutee: true, cells: (b.colonnes || []).map(() => "") }))].filter(l => !R.masques[`${b.id}|${l.id}`]) })) };
}

function contenuFds(j) {
  const { val, blocs } = modele(j), cellTxt = (b, l, i, d) => val(`${b.id}|${l.id}|${i}`, d);
  const sections = blocs.map(b => {
    const titre = val(`${b.id}|t`, b.titre || "");
    if (b.kind === "entete") return { titre: "En-tête", colonnes: ["Société", "", "Titre", "Réal", "Feuille", "Jour"], lignes: [["soc", "soc2", "titre", "real", "bandeau", "jour"].map(k => val(`entete|${k}`, b.champs[k]))] };
    if (b.kind === "texte") return { titre, colonnes: [""], lignes: [[val(`${b.id}|x`, b.texte)]] };
    return { titre, colonnes: b.colonnes.map((c, i) => val(`${b.id}|h|${i}`, c)), lignes: b.lignes.map(l => l.cells.map((c, i) => cellTxt(b, l, i, c))) };
  });
  return { titre: `Feuille de service · ${titreJour(j)}`, nom_fichier: `J${numJour(j)}-${j.date || ""}`, sous_titre: `Jour ${numJour(j)} sur ${joursPDT().length} · ${j.lieu || ""}`, sections };
}

// ---------- Rendu ----------
export function fdsVue(el, jid, retour) {
  const j = S.jours.find(x => x.id === jid), edit = isProd(), { R, val, blocs } = modele(j);
  const spec = { type: "fds", cle: "fds:" + j.id, contenu: () => contenuFds(j) };
  // Un texte modifiable : la valeur affichée, la valeur générée (pour revenir en arrière), un repère si retouché.
  const ed = (k, def, tag = "div", cls = "") => {
    const v = val(k, def), retouche = k in R.cellules && R.cellules[k] !== def;
    return edit ? `<${tag} class="ce${retouche ? " surch" : ""} ${cls}" contenteditable="plaintext-only" data-k="${esc(k)}" data-d="${esc(def)}" data-v="${esc(v)}">${esc(v)}</${tag}>${retouche ? `<button class="rz no-print" data-rz="${esc(k)}" title="Revenir au texte généré : ${esc(def || "(vide)")}">↺</button>` : ""}`
      : `<${tag} class="${cls}">${esc(v)}</${tag}>`;
  };
  const sup = k => edit ? `<button class="xs no-print" data-mask="${esc(k)}" title="Supprimer">✕</button>` : "";
  const titreBloc = b => `<h4>${ed(`${b.id}|t`, b.titre || "", "span")}${sup(b.id)}</h4>`;
  const table = b => `<table class="fbox${b.centre ? " conv" : ""}${b.kind === "poste" ? " poste" : ""}${b.id === "orga" ? " orga" : ""}">
    ${b.kind === "poste" ? "" : `<tr>${b.colonnes.map((c, i) => `<th>${ed(`${b.id}|h|${i}`, c, "span")}</th>`).join("")}${edit ? '<th class="no-print rt"></th>' : ""}</tr>`}
    ${b.lignes.map(l => `<tr class="${l.groupe ? "ftxt" : ""}${l.total ? " ftot" : ""}">${l.cells.map((c, i) => `<td${l.groupe ? ` colspan="${b.colonnes.length}"` : ""}${b.gros?.includes(i) ? ' class="big"' : ""}>${ed(`${b.id}|${l.id}|${i}`, c)}</td>`).join("")}${edit ? `<td class="no-print rt">${sup(`${b.id}|${l.id}`)}</td>` : ""}</tr>`).join("")
      || (b.siVide ? `<tr><td colspan="${b.colonnes.length}" class="hint">${b.siVide}</td>${edit ? '<td class="no-print rt"></td>' : ""}</tr>` : "")}</table>
    ${edit && b.ajout ? `<button class="lnk no-print addl" data-addl="${esc(b.id)}">+ ligne</button>` : ""}`;
  const conv = blocs.find(b => b.id === "conv"), convDe = p => conv ? val(`conv|r|${POSTES.indexOf(p)}`, "") : "";
  const rendu = b => {
    if (b.kind === "entete") { const c = b.champs; return `<div class="fh"><div class="fsoc">${ed("entete|soc", c.soc, "b")}${ed("entete|soc2", c.soc2, "span")}</div>
        <div class="ftit">${ed("entete|titre", c.titre, "h2")}${ed("entete|real", c.real, "span")}</div>
        <div class="fver">${(d => d ? `V${d.numero} · ${horodatage(d.cree_le)}` : "Brouillon · " + horodatage())(S.documents.filter(x => x.cle === spec.cle).at(-1))}${sup("entete")}</div></div>
      <div class="fbandeau">${ed("entete|bandeau", c.bandeau, "span")}${ed("entete|jour", c.jour, "span", "fj")}</div>`; }
    if (b.kind === "texte") return `${titreBloc(b)}<div class="fbloc">${ed(`${b.id}|x`, b.texte, "div", "long")}</div>`;
    if (b.kind === "poste") return `<div class="fposte"><div class="fpt">${ed(`${b.id}|t`, b.titre, "span")}<span>${convDe(b.titre) ? "Sur place " + esc(convDe(b.titre)) + " · " : ""}PAT ${esc(val("horaires|r|0", hm(j.pat)) || "—")}${sup(b.id)}</span></div>${table(b)}</div>`;
    return (b.titre ? titreBloc(b) : edit ? `<div class="no-print" style="text-align:right">${sup(b.id)}</div>` : "") + table(b);
  };
  const nbMasques = Object.keys(R.masques).length;
  el.innerHTML = `<header class="no-print"><h1>Feuille de service<small>${esc(titreJour(j))} · générée depuis le plan de travail et le dépouillement, entièrement modifiable</small></h1>
    <div class="tools"><button class="btn ghost" id="fR">← Retour</button><button class="btn ghost" id="fJ">Modifier le jour</button><button class="btn" id="fP">Imprimer / PDF</button></div></header>
    <div class="no-print">${blocVersions(spec)}
    ${edit ? `<p class="hint">Clique sur n'importe quel texte pour le remplacer ou l'effacer. <b>✕</b> supprime une ligne ou un bloc, <b>+ ligne</b> en ajoute, <b>↺</b> revient au texte généré. Les textes en <span class="surch">pointillés</span> ont été retouchés : ils ne suivent plus le plan de travail.</p>` : ""}</div>
    <article class="fds">${blocs.map(rendu).join("")}</article>
    ${edit ? `<div class="no-print fdsact"><button class="btn ghost" id="fB">+ Ajouter un bloc</button>
      ${nbMasques ? `<details><summary>Éléments supprimés (${nbMasques})</summary>${Object.keys(R.masques).map(k => `<div class="row"><span class="hint">${esc(k.replace("|", " › "))}</span><button class="lnk" data-unmask="${esc(k)}">Remettre</button></div>`).join("")}</details>` : ""}
      <button class="btn ghost red-t" id="fZ">Revenir à la feuille générée</button></div>` : ""}`;

  brancherVersions(el, spec);
  const sauver = async C => {
    travail = { jid: j.id, c: C }; enCours++;
    const ok = await majFds(j.id, { contenu: C });
    if (--enCours === 0 && ok) { const k = cleFocus(); await app.refresh(); refocus(k); }
  };
  const C = () => JSON.parse(JSON.stringify(retouches(j)));
  $("fR").onclick = retour;
  $("fJ").onclick = () => editerJour(j, async r => { if (r) await app.refresh(); });
  $("fP").onclick = () => { document.activeElement?.blur(); document.body.classList.add("print-fds"); print(); document.body.classList.remove("print-fds"); };
  if (!edit) return;
  $("fB").onclick = () => { const c = C(); c.blocs.push({ id: "b" + Date.now() }); sauver(c); };
  $("fZ").onclick = () => { if (confirm("Effacer toutes les retouches de cette feuille et revenir au texte généré ?")) sauver(vide()); };
  el.onkeydown = ev => {
    const t = ev.target; if (t.dataset?.k === undefined) return;
    if (ev.key === "Escape") { t.textContent = t.dataset.v; t.blur(); }
    if (ev.key === "Enter" && !ev.shiftKey && !t.classList.contains("long")) { ev.preventDefault(); t.blur(); }
  };
  el.querySelector(".fds").addEventListener("focusout", ev => {
    const t = ev.target; if (t.dataset?.k === undefined) return;
    const v = t.innerText.replace(/\u00a0/g, " ").replace(/\n+$/, "").trim();
    if (v === (t.dataset.v || "").trim()) return;
    const c = C(); if (v === (t.dataset.d || "").trim()) delete c.cellules[t.dataset.k]; else c.cellules[t.dataset.k] = v;
    sauver(c);
  });
  el.onclick = ev => {
    const t = ev.target, c = C();
    if (t.dataset.rz) { delete c.cellules[t.dataset.rz]; return sauver(c); }
    if (t.dataset.unmask) { delete c.masques[t.dataset.unmask]; return sauver(c); }
    if (t.dataset.addl) { (c.ajouts[t.dataset.addl] ??= []).push("n" + Date.now()); return sauver(c); }
    if (t.dataset.mask) {
      const k = t.dataset.mask, [bloc, ligne] = k.split("|");
      if (ligne && (c.ajouts[bloc] || []).includes(ligne)) c.ajouts[bloc] = c.ajouts[bloc].filter(x => x !== ligne);  // ligne ajoutée : on l'enlève
      else if (!ligne && c.blocs.some(b => b.id === bloc)) c.blocs = c.blocs.filter(b => b.id !== bloc);         // bloc libre : idem
      else c.masques[k] = true;                                                                                  // généré : on le cache
      toast("Supprimé · « Éléments supprimés » en bas de page pour le remettre");
      return sauver(c);
    }
  };
}
