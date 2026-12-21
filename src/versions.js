// Versions des documents (dépouillement, plan de travail, feuilles de service).
// Chaque version est une photo figée : numéro, date et heure, auteur·e, note.
// Contenu commun : { titre, sous_titre, sections: [{ titre, colonnes: [...], lignes: [[...]] }] }
import { S, documentsDe, enregistrerVersion, profilNom } from "./store.js";
import { $, esc } from "./ui.js";
import { app } from "./app.js";

export const TYPE_DOC = { depouillement: "Dépouillement", pdt: "Plan de travail", fds: "Feuille de service" };

// « lundi 21/12/2026 à 14:32 »
export const horodatage = d => {
  const x = d ? new Date(d) : new Date();
  return x.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) + " à " + x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
};
const tampon = d => { const x = d ? new Date(d) : new Date(), p = n => String(n).padStart(2, "0");
  return `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}-${p(x.getHours())}${p(x.getMinutes())}`; };
const slug = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const meme = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Export CSV lisible par Excel (séparateur « ; », accents conservés).
export function exporterCSV(contenu, { type, numero, le }) {
  const cell = v => { const s = String(v ?? "").replace(/\r?\n/g, " / "); return /[;"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const ligne = a => a.map(cell).join(";");
  const etat = numero ? `Version V${numero} du ${horodatage(le)}` : `Brouillon exporté le ${horodatage()}`;
  const out = [ligne([contenu.titre]), ligne([contenu.sous_titre || ""]), ligne([etat]), ""];
  contenu.sections.forEach(s => { if (s.titre) out.push(ligne([s.titre])); out.push(ligne(s.colonnes)); s.lignes.forEach(l => out.push(ligne(l))); out.push(""); });
  const blob = new Blob(["\ufeff" + out.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Splash_${slug(TYPE_DOC[type] || type)}_${slug(contenu.nom_fichier || contenu.titre)}_${numero ? "V" + numero : "brouillon"}_${tampon(le)}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Tableau HTML d'un contenu (pour consulter ou imprimer une version).
export const tableauContenu = c => c.sections.map(s => `${s.titre ? `<h3>${esc(s.titre)}</h3>` : ""}<div class="tbl"><table class="doc"><thead><tr>${s.colonnes.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead>
  <tbody>${s.lignes.map(l => `<tr>${l.map(v => `<td>${esc(v).replace(/\n/g, "<br>")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${s.colonnes.length}" class="hint">Vide</td></tr>`}</tbody></table></div>`).join("");

function voir(d) {
  const dlg = $("dlg");
  dlg.innerHTML = `<div class="imprimable"><h2>${esc(d.contenu.titre)}</h2>
    <p class="hint"><b>V${d.numero}</b> · ${horodatage(d.cree_le)}${d.cree_par ? " · " + esc(profilNom(d.cree_par)) : ""}${d.note ? " · " + esc(d.note) : ""}${d.contenu.sous_titre ? "<br>" + esc(d.contenu.sous_titre) : ""}</p>
    ${tableauContenu(d.contenu)}</div>
    <div class="row no-print" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="vF">Fermer</button><button class="btn ghost" id="vC">Export Excel (CSV)</button><button class="btn" id="vP">Imprimer / PDF</button></div>`;
  dlg.classList.add("large"); dlg.showModal();
  dlg.onclose = () => dlg.classList.remove("large");
  $("vF").onclick = () => dlg.close();
  $("vC").onclick = () => exporterCSV(d.contenu, { type: d.type, numero: d.numero, le: d.cree_le });
  $("vP").onclick = () => { document.body.classList.add("print-dlg"); print(); document.body.classList.remove("print-dlg"); };
}

// Bloc « versions » d'un document. contenu() calcule l'état actuel.
export function blocVersions({ type, cle, contenu }) {
  const D = documentsDe(cle), last = D.at(-1), c = contenu(), modifie = !last || !meme(last.contenu, c);
  return `<div class="vers" data-cle="${esc(cle)}">
    <div class="vers-etat">${last ? `<b>V${last.numero}</b> du ${horodatage(last.cree_le)}${last.cree_par ? " · " + esc(profilNom(last.cree_par)) : ""}
      ${modifie ? `<span class="chip cW">modifié depuis</span>` : `<span class="chip cA">à jour</span>`}` : `<span class="chip c_">Aucune version enregistrée</span>`}</div>
    <div class="row" style="gap:6px"><button class="btn ghost mini" data-vexp>Export Excel</button>
      <button class="btn mini" data-vsave${modifie ? "" : " disabled title=\"Rien n'a changé depuis la dernière version\""}>Enregistrer la V${(last?.numero || 0) + 1}</button>
      ${D.length ? `<details class="vlist"><summary>Historique (${D.length})</summary><ul>${D.slice().reverse().map(d => `<li><button class="lnk" data-vvoir="${d.id}"><b>V${d.numero}</b> · ${horodatage(d.cree_le)}</button>${d.note ? `<span class="hint"> · ${esc(d.note)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}</div></div>`;
}

// Branche les boutons d'un bloc rendu dans el.
export function brancherVersions(el, { type, cle, contenu }) {
  const bloc = [...el.querySelectorAll(".vers")].find(b => b.dataset.cle === cle);
  if (!bloc) return;
  bloc.querySelector("[data-vexp]").onclick = () => exporterCSV(contenu(), { type });
  bloc.querySelectorAll("[data-vvoir]").forEach(b => b.onclick = () => voir(S.documents.find(d => d.id === +b.dataset.vvoir)));
  bloc.querySelector("[data-vsave]").onclick = () => {
    const n = (documentsDe(cle).at(-1)?.numero || 0) + 1, dlg = $("dlg");
    dlg.innerHTML = `<form id="vf"><h2>Enregistrer la V${n}</h2><p class="hint">${esc(TYPE_DOC[type])} · ${esc(contenu().titre)}<br>La version est figée avec la date et l'heure (${horodatage()}). On continue ensuite à modifier le brouillon.</p>
      <label class="lab" for="vN">Note <span class="hint">(facultatif : ce qui change)</span></label><input type="text" id="vN" style="width:100%" maxlength="200" placeholder="Ex. : ajout du casting, séquence 3 coupée">
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="vX">Annuler</button><button class="btn">Enregistrer la V${n}</button></div></form>`;
    dlg.showModal();
    $("vX").onclick = () => dlg.close();
    $("vf").onsubmit = async ev => {
      ev.preventDefault();
      const r = await enregistrerVersion({ type, cle, titre: contenu().titre, contenu: contenu(), note: $("vN").value.trim() || null });
      dlg.close(); if (r) await app.refresh();
    };
  };
}
