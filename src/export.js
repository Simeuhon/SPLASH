// Export des pitchs ou des scripts d'un round, d'un jour de tournage ou d'un ensemble.
//   Pitchs : document à imprimer en PDF (pitch + résumé de chaque texte) ou liste Excel.
//   Scripts : un PDF par texte (export Google Docs, il faut être connecté à Google) ou liste Excel avec les liens.
import { S, ep, isProd, nomsAuteurs, tournageEp, versionsDe, depDe, joursPDT, sequencesDuJour } from "./store.js";
import { sb } from "./supabase.js";
import { ETAPE, FTV, M4 } from "./labels.js";
import { $, esc, toast, pdfGoogle } from "./ui.js";
import { exporterCSV, horodatage } from "./versions.js";
import { ensembles } from "./views/commun-prod.js";
import { titreJour } from "./views/planning.js";

const dernierScript = e => versionsDe(e.id).filter(v => v.type === "script").at(-1);
const lienScript = e => dernierScript(e)?.lien || e.lien_gdoc || "";

function selection(par, val) {
  const L = S.episodes.filter(e => !e.archive);
  if (par === "round") return L.filter(e => String(e.round_id) === val);
  if (par === "jour") { const ids = new Set(sequencesDuJour(+val).map(q => q.episode_id)); return L.filter(e => ids.has(e.id)); }
  if (par === "session") return L.filter(e => String(tournageEp(e.id)?.session_id) === val);
  if (par === "ensemble") return L.filter(e => depDe(e.id)?.ensemble === val);
  return L;
}
const libelle = (par, val) => par === "round" ? S.rounds.find(r => String(r.id) === val)?.nom || "Round"
  : par === "session" ? S.sessions.find(x => String(x.id) === val)?.nom || "Session"
  : par === "jour" ? titreJour(S.jours.find(j => j.id === +val)) : par === "ensemble" ? val : "Tous les textes";

export function fenetreExport(defaut = {}) {
  const dlg = $("dlg"), J = isProd() ? joursPDT() : [], ENS = isProd() ? ensembles() : [];
  const options = par => par === "round" ? S.rounds.map(r => [String(r.id), r.nom]) : par === "session" ? S.sessions.map(x => [String(x.id), x.nom]) : par === "jour" ? J.map(j => [String(j.id), titreJour(j)]) : ENS.map(x => [x, x]);
  dlg.innerHTML = `<form id="xf"><h2>Exporter</h2>
    <span class="lab">Quoi</span><div class="seg full" role="group" id="xQ"><button type="button" data-v="pitch" aria-pressed="${defaut.quoi !== "script"}">Pitchs</button><button type="button" data-v="script" aria-pressed="${defaut.quoi === "script"}">Scripts</button></div>
    <label class="lab" for="xP">Pour</label><select id="xP"><option value="round">Un round</option>${S.sessions.length ? `<option value="session">Une session de tournage</option>` : ""}${J.length ? `<option value="jour">Un jour de tournage</option>` : ""}${ENS.length ? `<option value="ensemble">Un ensemble de tournage</option>` : ""}<option value="tous">Tous les textes</option></select>
    <select id="xV" style="margin-top:8px" aria-label="Lequel"></select>
    <p class="hint" id="xN"></p>
    <span class="lab">Format</span><div id="xF"></div>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="xX">Fermer</button><button class="btn" id="xGo">Exporter</button></div></form>`;
  dlg.showModal();
  let quoi = defaut.quoi || "pitch";
  if (defaut.par) $("xP").value = defaut.par;
  const maj = () => {
    const par = $("xP").value, O = options(par);
    $("xV").hidden = par === "tous";
    if (par !== "tous" && ($("xV").dataset.par !== par)) { $("xV").innerHTML = O.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); $("xV").dataset.par = par; if (defaut.val) $("xV").value = String(defaut.val); }
    const L = selection(par, $("xV").value), sans = quoi === "pitch" ? L.filter(e => !e.pitch && !e.logline).length : L.filter(e => !lienScript(e)).length;
    $("xN").textContent = `${L.length} texte${L.length > 1 ? "s" : ""}` + (sans ? ` · ${sans} sans ${quoi === "pitch" ? "pitch ni résumé" : "lien de script"}` : "");
    $("xF").innerHTML = (quoi === "pitch" ? [["pdf", "Document PDF (pitch et résumé de chaque texte, à imprimer ou enregistrer en PDF)"], ["csv", "Liste Excel"]]
      : [["pdf", "Un PDF par script (téléchargés depuis Google Docs : être connecté·e au compte Google qui a accès aux docs)"], ["csv", "Liste Excel avec les liens"]])
      .map(([v, t], i) => `<label class="case"><input type="radio" name="xFo" value="${v}"${i ? "" : " checked"}> ${t}</label>`).join("");
  };
  $("xQ").onclick = ev => { const b = ev.target.closest("button"); if (!b) return; quoi = b.dataset.v; $("xQ").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); maj(); };
  $("xP").onchange = maj; $("xV").onchange = maj; maj();
  $("xX").onclick = () => dlg.close();
  $("xf").onsubmit = ev => {
    ev.preventDefault();
    const par = $("xP").value, val = $("xV").value, L = selection(par, val).sort((a, b) => a.id - b.id), fo = dlg.querySelector("[name=xFo]:checked").value, nom = libelle(par, val);
    if (!L.length) return toast("Aucun texte dans cette sélection", true);
    if (quoi === "pitch" && fo === "pdf") return imprimerPitchs(L, nom);
    if (quoi === "pitch") return exporterCSV({ titre: "Pitchs · " + nom, nom_fichier: nom, sous_titre: `${L.length} textes`, sections: [{ titre: "", colonnes: ["Code", "Titre", "Auteur·es", "Étape", "Statut FTV", "Statut M4", "Pitch", "Résumé"],
      lignes: L.map(e => [e.code, e.titre, nomsAuteurs(e), ETAPE[e.etape] || "", FTV[e.statut_ftv] || "", M4[e.statut_m4] || "", e.pitch || "", e.logline || ""]) }] }, { type: "pitchs" });
    if (fo === "csv") return exporterCSV({ titre: "Scripts · " + nom, nom_fichier: nom, sous_titre: `${L.length} textes`, sections: [{ titre: "", colonnes: ["Code", "Titre", "Auteur·es", "Version", "Statut FTV", "Statut M4", "Lien du script", "Lien PDF"],
      lignes: L.map(e => [e.code, e.titre, nomsAuteurs(e), dernierScript(e) ? "V" + dernierScript(e).numero : "", FTV[e.statut_ftv] || "", M4[e.statut_m4] || "", lienScript(e), pdfGoogle(lienScript(e)) || ""]) }] }, { type: "scripts" });
    telechargerScripts(L);
  };
}

function imprimerPitchs(L, nom) {
  const dlg = $("dlg");
  dlg.innerHTML = `<div class="imprimable pitchs"><h2>Pitchs · ${esc(nom)}</h2><p class="hint">${L.length} textes · exporté le ${horodatage()}</p>
    ${L.map(e => `<section class="pitch"><h3>${esc(e.code)} · ${esc(e.titre)}</h3><p class="hint">${esc(nomsAuteurs(e))} · ${esc(ETAPE[e.etape] || "")} · FTV : ${esc(FTV[e.statut_ftv] || "")}</p>
      ${e.pitch ? `<p><b>Pitch.</b> ${esc(e.pitch)}</p>` : ""}${e.logline ? `<p><b>Résumé.</b> ${esc(e.logline)}</p>` : ""}${!e.pitch && !e.logline ? `<p class="hint">Ni pitch ni résumé saisi.</p>` : ""}</section>`).join("")}</div>
    <div class="row no-print" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="pF">Fermer</button><button class="btn" id="pP">Imprimer / PDF</button></div>`;
  dlg.classList.add("large");
  dlg.onclose = () => dlg.classList.remove("large");
  $("pF").onclick = () => dlg.close();
  $("pP").onclick = () => { document.body.classList.add("print-dlg"); print(); document.body.classList.remove("print-dlg"); };
}

// Un téléchargement par texte : Google Docs renvoie le PDF en pièce jointe. Le navigateur peut demander
// d'autoriser les téléchargements multiples.
async function telechargerScripts(L) {
  const liens = [];
  for (const e of L) {
    const v = dernierScript(e);
    if (v?.fichier) { const { data } = await sb.storage.from("scripts").createSignedUrl(v.fichier, 300, { download: true }); if (data?.signedUrl) liens.push(data.signedUrl); }
    else if (pdfGoogle(lienScript(e))) liens.push(pdfGoogle(lienScript(e)));
  }
  if (!liens.length) return toast("Aucun script avec un lien Google Doc ou un fichier dans cette sélection", true);
  liens.forEach((u, i) => setTimeout(() => { const f = document.createElement("iframe"); f.hidden = true; f.src = u; document.body.append(f); setTimeout(() => f.remove(), 60000); }, i * 1200));
  toast(`${liens.length} PDF en cours de téléchargement${L.length > liens.length ? ` (${L.length - liens.length} sans lien)` : ""}`);
  $("dlg").close();
}
