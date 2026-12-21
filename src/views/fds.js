// Feuille de service d'un jour : générée depuis le plan de travail et le dépouillement,
// complétée à la main (note, rendez-vous, convocations, notes par poste), imprimable, versionnée.
import { S, ep, interv, joursPDT, sequencesDuJour, majFds, isProd } from "../store.js";
import { POSTES, POSTE_CAT } from "../labels.js";
import { $, esc } from "../ui.js";
import { app } from "../app.js";
import { blocVersions, brancherVersions, horodatage } from "../versions.js";
import { secondes, minutage, elts, personnages, effet, codeSeq } from "./commun-prod.js";
import { titreJour, numJour, bilanJour, editerJour } from "./planning.js";

const hm = t => t ? String(t).slice(0, 5).replace(":", "h") : "";
const dateLongue = d => d ? new Date(d + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).toUpperCase() : "DATE À FIXER";

// Tout ce que la feuille affiche, calculé une fois.
function donnees(j) {
  const f = S.fds.find(x => x.jour_id === j.id) || { convocations: {}, comediens: {}, notes_postes: {} };
  const Q = sequencesDuJour(j.id), b = bilanJour(j), J = joursPDT(), lendemain = J[J.indexOf(J.find(x => x.id === j.id)) + 1];
  // Comédien·nes et silhouettes : rôles et séquences
  const gens = new Map();
  Q.forEach(q => ["role", "silhouette"].forEach(cat => elts(q.id, cat).forEach(x => {
    const nom = x.comedien || x.libelle, g = gens.get(nom) || { nom, cat, roles: new Set(), seqs: [], mineur: false };
    if (x.mineur) g.mineur = true;
    g.roles.add(x.libelle); if (!g.seqs.includes(codeSeq(q))) g.seqs.push(codeSeq(q)); if (cat === "role") g.cat = "role"; gens.set(nom, g);
  })));
  // Notes par poste, reprises du dépouillement
  const auto = {};
  Q.forEach(q => {
    const par = {};
    Object.entries(POSTE_CAT).forEach(([cat, poste]) => elts(q.id, cat).forEach(x => (par[poste] ??= []).push(x.libelle + (x.quantite > 1 ? " ×" + x.quantite : ""))));
    Object.entries(par).forEach(([poste, L]) => (auto[poste] ??= []).push([codeSeq(q), L.join(", ")]));
  });
  return { f, Q, b, J, lendemain, gens: [...gens.values()], auto, textes: [...new Set(Q.map(q => q.episode_id))].map(ep).filter(Boolean) };
}

function contenuFds(j) {
  const D = donnees(j), f = D.f, reel = interv(j.realisateur_id)?.nom || "";
  return { titre: `Feuille de service · ${titreJour(j)}`, nom_fichier: `J${numJour(j)}-${j.date || ""}`, sous_titre: `Jour ${numJour(j)} sur ${D.J.length} · ${j.lieu || ""}`,
    sections: [
      { titre: "Journée", colonnes: ["Date", "Jour", "Réal", "Lieu", "Adresse", "PAT", "Fin prévue", "Repas", "Météo", "Loges / régie", "Véhicules", "Note pour l'équipe"],
        lignes: [[j.date || "", `${numJour(j)} / ${D.J.length}`, reel, j.lieu || "", j.adresse || "", hm(j.pat), hm(j.fin), j.repas || "", f.meteo || "", f.loges || "", f.vehicules || "", f.note_equipe || ""]] },
      { titre: "Convocation par poste", colonnes: POSTES, lignes: [POSTES.map(p => f.convocations?.[p] || "")] },
      { titre: "Comédien·nes et silhouettes", colonnes: ["Comédien·ne", "Rôles", "Séquences", "Pick-up", "HMC", "PAT"],
        lignes: D.gens.map(g => { const c = f.comediens?.[g.nom] || {}; return [g.nom, [...g.roles].join(", "), g.seqs.join(" - "), c.pickup || "", c.hmc || "", c.pat || ""]; }) },
      { titre: "Organisation", colonnes: ["Séq.", "Horaire", "Texte", "Effet", "Décor", "Résumé", "Casting", "Minutage"],
        lignes: D.Q.map(q => [codeSeq(q), q.horaire || "", ep(q.episode_id)?.titre || "", effet(q), q.decor || "", q.resume || "", personnages(q.id), minutage(secondes(q.duree))]) },
      { titre: "Notes par poste", colonnes: ["Poste", "Séq.", "Note"],
        lignes: POSTES.flatMap(p => [...(D.auto[p] || []).map(([s, t]) => [p, s, t]), ...(f.notes_postes?.[p] ? [[p, "", f.notes_postes[p]]] : [])]) },
      { titre: "Contacts", colonnes: ["Poste", "Nom", "Téléphone"], lignes: S.equipeTech.map(t => [t.poste, t.nom, t.telephone || ""]) },
    ] };
}

export function fdsVue(el, jid, retour) {
  const j = S.jours.find(x => x.id === jid), D = donnees(j), f = D.f, edit = isProd(), reel = interv(j.realisateur_id)?.nom;
  const spec = { type: "fds", cle: "fds:" + j.id, contenu: () => contenuFds(j) };
  const inp = (k, v, ph = "", w = "") => edit ? `<input type="text" data-k="${k}" value="${esc(v || "")}" placeholder="${ph}"${w ? ` style="width:${w}"` : ""}>` : esc(v || "");
  const contacts = (...postes) => S.equipeTech.filter(t => postes.some(p => t.poste.toLowerCase().includes(p))).map(t => `<tr><th>${esc(t.poste)}</th><td>${esc(t.nom)}</td><td>${esc(t.telephone || "")}</td></tr>`).join("");
  const parService = POSTES.map(p => [p, S.equipeTech.filter(t => t.service === p).map(t => t.nom)]).filter(([, L]) => L.length);
  const L = D.lendemain && bilanJour(D.lendemain);

  el.innerHTML = `<header class="no-print"><h1>Feuille de service<small>${esc(titreJour(j))} · générée depuis le plan de travail et le dépouillement</small></h1>
    <div class="tools"><button class="btn ghost" id="fR">← Retour</button><button class="btn ghost" id="fJ">Modifier le jour</button><button class="btn" id="fP">Imprimer / PDF</button></div></header>
    <div class="no-print">${blocVersions(spec)}</div>
    <article class="fds">
      <div class="fh"><div class="fsoc"><b>M4 FILMS</b><span>Production</span></div><div class="ftit"><h2>SPLASH</h2><span>${reel ? "réalisé par " + esc(reel) : "Réal à préciser"}</span></div>
        <div class="fver">${(() => { const d = S.documents.filter(x => x.cle === spec.cle).at(-1); return d ? `V${d.numero} · ${horodatage(d.cree_le)}` : "Brouillon · " + horodatage(); })()}</div></div>
      <div class="fbandeau">FEUILLE DE SERVICE DU ${esc(dateLongue(j.date))}<span>Jour ${numJour(j)} sur ${D.J.length}</span></div>
      <div class="fgrid">
        <table class="fbox"><tr><th>PAT</th><th>Fin prévue</th><th>Repas</th><th>Météo</th></tr>
          <tr><td class="big">${hm(j.pat) || "—"}</td><td class="big">${hm(j.fin) || "—"}</td><td>${esc(j.repas || "—")}</td><td>${inp("meteo", f.meteo, "Nuageux · 4° / 11°")}</td></tr></table>
        <table class="fbox contacts">${contacts("product", "régie", "régisseu", "regisseu", "assist") || `<tr><td class="hint">Ajoute l'équipe technique (Planning → Équipe technique) pour afficher les contacts.</td></tr>`}</table>
      </div>
      ${parService.length ? `<p class="fequipe">${parService.map(([p, L]) => `<b>${esc(p)} :</b> ${esc(L.join(", "))}`).join(" — ")}</p>` : ""}
      <h4>NOTE POUR L'ÉQUIPE</h4><div class="fbloc">${edit ? `<textarea data-k="note_equipe" rows="2" class="resume">${esc(f.note_equipe || "")}</textarea>` : esc(f.note_equipe || "")}</div>
      <h4>RENDEZ-VOUS</h4><table class="fbox"><tr><th>Décor(s)</th><td>${esc(D.b.decors.join(", ") || "—")}</td><th>Lieu</th><td>${esc(j.lieu || "—")}<br><span class="hint">${esc(j.adresse || "")}</span></td></tr>
        <tr><th>Loges / régie</th><td>${inp("loges", f.loges, "Sur place")}</td><th>Véhicules</th><td>${inp("vehicules", f.vehicules, "Stationnement rue / parking")}</td></tr></table>
      <h4>CONVOCATION PAR POSTE</h4><table class="fbox conv"><tr>${POSTES.map(p => `<th>${esc(p)}</th>`).join("")}</tr><tr>${POSTES.map(p => `<td>${edit ? `<input type="text" data-conv="${esc(p)}" value="${esc(f.convocations?.[p] || "")}" placeholder="8h30">` : esc(f.convocations?.[p] || "")}</td>`).join("")}</tr></table>
      <table class="fbox comed"><tr><th>Comédien·nes</th><th>Rôles</th><th>Séquences</th><th>Pick-up</th><th>HMC</th><th>PAT</th></tr>
        ${["role", "silhouette"].map(cat => D.gens.filter(g => g.cat === cat).map(g => { const c = f.comediens?.[g.nom] || {};
          return `<tr${cat === "silhouette" ? ' class="sil"' : ""}><td><b>${esc(g.nom)}</b>${cat === "silhouette" ? ' <span class="hint">silhouette</span>' : ""}${g.mineur ? ' <span class="hint">· mineur·e</span>' : ""}</td><td>${esc([...g.roles].join(", "))}</td><td>${esc(g.seqs.join(" - "))}</td>
            ${["pickup", "hmc", "pat"].map(k => `<td>${edit ? `<input type="text" data-com="${esc(g.nom)}" data-ck="${k}" value="${esc(c[k] || "")}" placeholder="—">` : esc(c[k] || "")}</td>`).join("")}</tr>`; }).join("")).join("")
          || `<tr><td colspan="6" class="hint">Aucun rôle dépouillé dans les séquences du jour.</td></tr>`}</table>
      <h4>ORGANISATION</h4><table class="fbox orga"><tr><th>Séq.</th><th>Horaire</th><th>Effet</th><th>Décor</th><th>Résumé</th><th>Casting</th><th>Minutage</th></tr>
        ${D.textes.map(e => `<tr class="ftxt"><td colspan="7">${esc(e.code)} · ${esc(e.titre)}</td></tr>${D.Q.filter(q => q.episode_id === e.id).map(q => `<tr><td><b>${esc(codeSeq(q))}</b></td><td>${esc(q.horaire || "")}</td><td>${esc(effet(q))}</td><td>${esc(q.decor || "")}</td><td>${esc(q.resume || "")}</td><td>${esc(personnages(q.id))}</td><td>${minutage(secondes(q.duree))}</td></tr>`).join("")}`).join("")
          || `<tr><td colspan="7" class="hint">Aucune séquence placée ce jour-là.</td></tr>`}
        ${D.Q.length ? `<tr class="ftot"><td colspan="6">Total</td><td>${minutage(D.b.duree)}</td></tr>` : ""}</table>
      <h4>RENDEZ-VOUS ET NOTES PAR POSTE</h4>
      ${POSTES.map(p => { const A = D.auto[p] || [], m = f.notes_postes?.[p] || "", conv = f.convocations?.[p];
        return `<div class="fposte"><div class="fpt">${esc(p)}${conv ? `<span>Sur place ${esc(conv)} · PAT ${hm(j.pat) || "—"}</span>` : ""}</div>
          ${A.map(([s, t]) => `<div class="fpl"><b>${esc(s)}</b>${esc(t)}</div>`).join("")}
          ${edit ? `<textarea data-np="${esc(p)}" rows="1" class="resume" placeholder="${A.length ? "Note en plus" : "R.A.S."}">${esc(m)}</textarea>` : m ? `<div class="fpl">${esc(m)}</div>` : A.length ? "" : `<div class="fpl hint">R.A.S.</div>`}</div>`; }).join("")}
      ${D.lendemain ? `<h4>PRÉVISIONS DU ${esc(dateLongue(D.lendemain.date))}</h4><table class="fbox"><tr><th>PAT</th><td>${hm(D.lendemain.pat) || "—"}</td><th>Fin</th><td>${hm(D.lendemain.fin) || "—"}</td><th>Lieu</th><td>${esc(D.lendemain.lieu || "—")}</td></tr>
        <tr><th>Textes</th><td colspan="5">${esc([...new Set(L.Q.map(q => ep(q.episode_id)?.titre))].join(" · ") || "—")}</td></tr><tr><th>Comédien·nes</th><td colspan="5">${esc(L.gens.join(", ") || "—")}</td></tr></table>` : ""}
    </article>`;

  brancherVersions(el, spec);
  const done = async r => { if (r) await app.refresh(); };
  $("fR").onclick = retour;
  $("fJ").onclick = () => editerJour(j, done);
  $("fP").onclick = () => { document.body.classList.add("print-fds"); print(); document.body.classList.remove("print-fds"); };
  el.onchange = async ev => {
    const t = ev.target, cur = S.fds.find(x => x.jour_id === j.id) || {};
    if (t.dataset.k) return done(await majFds(j.id, { [t.dataset.k]: t.value.trim() || null }));
    if (t.dataset.conv) return done(await majFds(j.id, { convocations: { ...(cur.convocations || {}), [t.dataset.conv]: t.value.trim() || undefined } }));
    if (t.dataset.np) return done(await majFds(j.id, { notes_postes: { ...(cur.notes_postes || {}), [t.dataset.np]: t.value.trim() || undefined } }));
    if (t.dataset.com) { const c = { ...(cur.comediens || {}) }; c[t.dataset.com] = { ...(c[t.dataset.com] || {}), [t.dataset.ck]: t.value.trim() || undefined }; return done(await majFds(j.id, { comediens: c })); }
  };
}
