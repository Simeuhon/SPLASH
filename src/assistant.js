// Assistant IA : il propose un dépouillement ou un plan de travail ; la prod relit, coche, applique.
// Rien n'est écrit dans le dépouillement ou le planning sans un clic de la prod.
import { S, ep, isAdmin, appelFonction, iaEnregistrerCle, demanderAssistant, lireDemande, derniereDemande, majDemande, majDep, depDe,
  sequencesDe, insererSequences, insererElements, supprSequence, placerPlusieurs, connaitreComedien, joursPDT, placement } from "./store.js";
import { CAT } from "./labels.js";
import { $, esc, toast, fdt } from "./ui.js";
import { app } from "./app.js";

// ---------- Clé API (page Admin) ----------
let etatCle = null;  // { presente, fin, maj_le } : jamais la clé elle-même
export async function etatIA(force) { if (!etatCle || force) { const r = await appelFonction("ia-cle"); etatCle = r.ok ? r.body : { presente: false, erreur: r.body?.error || `Le serveur répond ${r.status ?? "rien"}` }; } return etatCle; }

export function blocCleIA() {
  return `<section class="col ia-cle" id="iaCle"><h3>Assistant IA</h3><p class="hint">Chargement…</p></section>`;
}
export async function brancherCleIA(racine) {
  const b = racine.querySelector("#iaCle"); if (!b) return;
  let e;
  try { e = await Promise.race([etatIA(true), new Promise(ok => setTimeout(() => ok({ presente: false, erreur: "Pas de réponse du serveur : recharge la page." }), 20000))]); }
  catch (x) { e = { presente: false, erreur: x.message || String(x) }; }
  if (!b.isConnected) return;
  b.innerHTML = `<h3>Assistant IA <span class="chip ${e.presente ? "cA" : "c_"}">${e.presente ? "Activé" : "Pas de clé"}</span></h3>
    <p class="hint">L'assistant propose un dépouillement à partir d'un script, et un plan de travail à partir du dépouillement. Il ne modifie rien tout seul : la prod relit et applique.</p>
    ${e.presente ? `<p>Clé enregistrée <b>sk-ant-…${esc(e.fin)}</b>${e.maj_le ? ` · le ${fdt(e.maj_le)}` : ""}</p>` : e.erreur ? `<p class="warn">${esc(e.erreur)}</p>` : ""}
    ${isAdmin() ? `<form class="row" id="iaF" autocomplete="off" style="gap:8px">
        <input type="password" id="iaK" placeholder="${e.presente ? "Remplacer par une nouvelle clé" : "Coller la clé API (sk-ant-…)"}" style="flex:1 1 260px" autocomplete="off" spellcheck="false" aria-label="Clé API Anthropic">
        <button class="btn">${e.presente ? "Remplacer" : "Enregistrer"}</button>${e.presente ? `<button type="button" class="btn ghost red-t" id="iaX">Retirer la clé</button>` : ""}</form>
      <p class="hint">La clé est vérifiée auprès d'Anthropic puis rangée côté serveur : elle ne s'affiche plus jamais, ni ici ni dans le code du site. Conseil : fixe une limite de dépense mensuelle sur cette clé dans la console Anthropic.</p>`
      : `<p class="hint">Seul un admin peut ajouter ou remplacer la clé.</p>`}`;
  const f = b.querySelector("#iaF");
  if (f) f.onsubmit = async ev => {
    ev.preventDefault(); const k = $("iaK").value.trim(); if (!k) return;
    f.querySelector("button").disabled = true;
    const r = await iaEnregistrerCle(k); $("iaK").value = "";
    if (!r) f.querySelector("button").disabled = false; else brancherCleIA(racine);
  };
  const x = b.querySelector("#iaX");
  if (x) x.onclick = async () => {
    if (!confirm("Retirer la clé ? L'assistant ne marchera plus jusqu'à ce qu'une nouvelle clé soit ajoutée.")) return;
    const r = await appelFonction("ia-cle", "DELETE"); toast(r.ok ? "Clé retirée" : "Refusé : " + (r.body?.error || r.status), !r.ok); brancherCleIA(racine);
  };
}

// ---------- Outils communs ----------
const cout = u => u ? `≈ ${(((u.entree || 0) + (u.cache_ecrit || 0) * 1.25 + (u.cache_lu || 0) * 0.1) * 4 / 1e6 + (u.sortie || 0) * 20 / 1e6).toFixed(2).replace(".", ",")} $` : "";
const mmss = s => `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}"`;
let suivi = null;
// Suit une demande jusqu'à ce que l'assistant ait fini (relecture toutes les 3 s, 15 min au plus).
function suivre(id, quand) {
  clearInterval(suivi); const debut = Date.now();
  suivi = setInterval(async () => {
    const d = await lireDemande(id);
    const n = document.querySelector("[data-attente]"); if (n) n.textContent = mmss(Math.round((Date.now() - debut) / 1000));
    if (!d || d.statut !== "en_cours" || Date.now() - debut > 16 * 60e3) { clearInterval(suivi); quand(d); }
  }, 3000);
}
const attente = (quoi, depuis) => `<div class="ia-att"><span class="spin" aria-hidden="true"></span><div><b>L'assistant ${quoi}…</b>
  <p class="hint">Compte entre 30 secondes et 3 minutes. Tu peux fermer cette fenêtre : la proposition t'attendra ici. <span data-attente>${depuis ? mmss(depuis) : "0'00\""}</span></p></div></div>`;
async function verifierCle(dlg) {
  const e = await etatIA();
  if (e.presente) return true;
  dlg.innerHTML = `<h2>Assistant IA</h2><p>Pas encore de clé API : un admin doit l'ajouter dans la page <b>Admin</b>, section « Assistant IA ».</p>
    <div class="row" style="justify-content:flex-end"><button class="btn" id="iaOk">Fermer</button></div>`;
  $("iaOk").onclick = () => dlg.close(); return false;
}
const ouvrir = () => { const d = $("dlg"); d.classList.add("large"); d.onclose = () => { d.classList.remove("large"); clearInterval(suivi); }; d.innerHTML = `<p class="hint">…</p>`; d.showModal(); return d; };

// ---------- Dépouillement d'un texte ----------
export async function assistantDepouillement(episodeId) {
  const dlg = ouvrir(), e = ep(episodeId);
  if (!(await verifierCle(dlg))) return;
  const d = await derniereDemande("depouillement", episodeId);
  if (d?.statut === "en_cours") return attendreDep(dlg, e, d);
  if (d?.statut === "pret") return propositionDep(dlg, e, d);
  formulaireDep(dlg, e, d?.statut === "erreur" ? d : null);
}

function formulaireDep(dlg, e, echec) {
  const V = S.versions.filter(v => v.episode_id === e.id && v.type === "script").sort((a, b) => a.numero - b.numero), dep = depDe(e.id);
  const vDef = V.find(v => v.id === dep?.version_id) || V.at(-1);
  dlg.innerHTML = `<form id="iaD"><h2>Assistant · dépouillement</h2><p class="hint">${esc(e.code)} · ${esc(e.titre)}</p>
    ${echec ? `<div class="warn">La dernière demande a échoué : ${esc(echec.erreur || "erreur inconnue")}</div>` : ""}
    <span class="lab">Texte à lire</span>
    ${V.length ? `<select id="iaV">${V.map(v => `<option value="${v.id}"${v === vDef ? " selected" : ""}>V${v.numero}${v.fichier ? " · fichier déposé" : v.lien ? " · Google Doc" : ""}</option>`).join("")}</select>` : `<p class="hint">Aucune version de script déposée${e.lien_gdoc ? " : l'assistant lira le Google Doc de la fiche" : ""}.</p>`}
    <p class="hint">Un Google Doc doit être partagé « Tous les utilisateurs disposant du lien » pour que l'assistant puisse le lire. Sinon, colle le texte :</p>
    <textarea id="iaT" rows="5" class="resume" placeholder="(facultatif) Coller ici le texte du script : il remplace le document ci-dessus"></textarea>
    <label class="lab" for="iaC">Consigne <span class="hint">(facultatif)</span></label>
    <input type="text" id="iaC" style="width:100%" placeholder="Ex. : tout sera tourné sur fond vert ; détaille les accessoires">
    ${sequencesDe(e.id).length ? `<p class="hint">Ce texte a déjà ${sequencesDe(e.id).length} séquence(s) : tu choisiras de remplacer ou d'ajouter après avoir vu la proposition.</p>` : ""}
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="iaX">Annuler</button><button class="btn">✨ Lancer l'assistant</button></form>`;
  $("iaX").onclick = () => dlg.close();
  $("iaD").onsubmit = async ev => {
    ev.preventDefault(); ev.submitter && (ev.submitter.disabled = true);
    const d = await demanderAssistant("depouillement", e.id, { version_id: +($("iaV")?.value || 0) || null, texte: $("iaT").value.trim() || null, consigne: $("iaC").value.trim() || null });
    if (d) attendreDep(dlg, e, d);
  };
}
function attendreDep(dlg, e, d) {
  dlg.innerHTML = `<h2>Assistant · dépouillement</h2><p class="hint">${esc(e.code)} · ${esc(e.titre)}</p>${attente("lit le texte et prépare le dépouillement", Math.round((Date.now() - new Date(d.cree_le)) / 1000))}
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="iaF">Fermer</button></div>`;
  $("iaF").onclick = () => dlg.close();
  suivre(d.id, f => !dlg.open ? null : f?.statut === "pret" ? propositionDep(dlg, e, f) : formulaireDep(dlg, e, f || { erreur: "La demande a disparu" }));
}

function propositionDep(dlg, e, d) {
  const r = d.resultat || { sequences: [] }, deja = sequencesDe(e.id).length, total = r.sequences.reduce((t, q) => t + q.duree_secondes, 0);
  dlg.innerHTML = `<h2>Proposition de dépouillement</h2><p class="hint">${esc(e.code)} · ${esc(e.titre)} · ${r.sequences.length} séquence(s) · ${mmss(total)} · ${fdt(d.fini_le || d.cree_le)}${d.usage ? " · coût " + cout(d.usage) : ""}</p>
    <p class="hint">Décoche ce qui ne va pas. Tu pourras tout retoucher ensuite dans le dépouillement.</p>
    <div class="ia-seqs">${r.sequences.map((q, i) => `<label class="ia-seq"><input type="checkbox" data-s="${i}" checked><div>
      <b>Séq. ${esc(q.numero)}</b> · ${esc(q.int_ext)} ${esc(q.jour_nuit)} · ${esc(q.decor)}${q.famille_decor ? ` <span class="hint">(${esc(q.famille_decor)})</span>` : ""}${q.lieu_tournage ? " · " + esc(q.lieu_tournage) : ""} · ${mmss(q.duree_secondes)}
      <p>${esc(q.resume)}</p>
      <div class="ia-els">${Object.keys(CAT).filter(c => q.elements.some(x => x.categorie === c)).map(c => `<span><i>${esc(CAT[c])}</i> ${q.elements.filter(x => x.categorie === c).map(x => esc(x.libelle) + (x.comedien ? ` (${esc(x.comedien)})` : "") + (x.quantite > 1 ? " ×" + x.quantite : "") + (x.mineur ? " · mineur·e" : "")).join(", ")}</span>`).join("")}</div></div></label>`).join("")}</div>
    ${r.vigilance.length ? `<h3>Points de vigilance</h3><ul class="ia-vig">${r.vigilance.map(v => `<li>${esc(v)}</li>`).join("")}</ul>` : ""}
    ${r.casting ? `<h3>Casting</h3><p>${esc(r.casting)}</p>` : ""}${r.remarques ? `<h3>Remarques</h3><p class="hint">${esc(r.remarques)}</p>` : ""}
    <div class="ia-opts">${deja ? `<label class="case"><input type="radio" name="iaM" value="ajouter" checked> Ajouter à la suite des ${deja} séquence(s) existante(s)</label>
      <label class="case"><input type="radio" name="iaM" value="remplacer"> Remplacer le dépouillement actuel</label>` : ""}
      ${r.vigilance.length ? `<label class="case"><input type="checkbox" id="iaVg" checked> Ajouter les points de vigilance aux notes du dépouillement</label>` : ""}
      ${r.casting && !depDe(e.id)?.casting ? `<label class="case"><input type="checkbox" id="iaCs" checked> Reprendre la suggestion de casting</label>` : ""}</div>
    <div class="row" style="justify-content:flex-end;margin-top:16px;gap:8px"><button class="btn ghost red-t" id="iaE">Écarter</button><button class="btn ghost" id="iaN">Relancer</button><button class="btn" id="iaA">Appliquer</button></div>`;
  $("iaE").onclick = async () => { await majDemande(d.id, { statut: "ecarte" }); dlg.close(); };
  $("iaN").onclick = async () => { await majDemande(d.id, { statut: "ecarte" }); formulaireDep(dlg, e); };
  $("iaA").onclick = async ev => {
    ev.target.disabled = true;
    const choix = r.sequences.filter((q, i) => dlg.querySelector(`[data-s="${i}"]`).checked);
    if (!choix.length) { ev.target.disabled = false; return toast("Aucune séquence cochée", true); }
    if (dlg.querySelector('[name=iaM]:checked')?.value === "remplacer") for (const q of sequencesDe(e.id)) await supprSequence(q.id);
    const restants = sequencesDe(e.id).filter(() => dlg.querySelector('[name=iaM]:checked')?.value !== "remplacer");
    const pris = new Set(restants.map(q => q.numero)), base = restants.length;
    const lignes = choix.map((q, i) => ({ episode_id: e.id, numero: pris.has(q.numero) ? String(base + i + 1) : q.numero, int_ext: q.int_ext, jour_nuit: q.jour_nuit,
      decor: q.decor || null, famille_decor: q.famille_decor || null, lieu_tournage: q.lieu_tournage || null, resume: q.resume || null, duree: q.duree_secondes ? `${q.duree_secondes} seconds` : null, ordre: base + i + 1 }));
    const crees = await insererSequences(lignes);
    if (!crees) { ev.target.disabled = false; return; }
    const els = choix.flatMap((q, i) => q.elements.map(x => ({ sequence_id: crees[i].id, categorie: x.categorie, libelle: x.libelle, comedien: x.comedien || null, quantite: x.quantite, mineur: x.mineur, notes: x.notes || null })));
    for (const n of new Set(els.map(x => x.comedien).filter(Boolean))) await connaitreComedien(n);
    await insererElements(els);
    const dep = depDe(e.id) || {}, patch = {};
    if (!dep.version_id && d.parametres?.version_id && !d.parametres?.texte) patch.version_id = d.parametres.version_id;
    if ($("iaVg")?.checked) patch.notes = [dep.notes, ...r.vigilance].filter(Boolean).join(" · ");
    if ($("iaCs")?.checked) patch.casting = r.casting;
    if (Object.keys(patch).length) await majDep(e.id, patch);
    await majDemande(d.id, { statut: "applique" });
    toast(`${crees.length} séquence(s) ajoutée(s) au dépouillement`); dlg.close(); app.refresh();
  };
}

// ---------- Plan de travail ----------
export async function assistantPlanning({ session = "", maxJour = 600, libelleSession = "" } = {}) {
  const dlg = ouvrir();
  if (!(await verifierCle(dlg))) return;
  const d = await derniereDemande("planning");
  if (d?.statut === "en_cours") return attendrePdt(dlg, d);
  if (d?.statut === "pret") return propositionPdt(dlg, d);
  formulairePdt(dlg, { session, maxJour, libelleSession }, d?.statut === "erreur" ? d : null);
}
function formulairePdt(dlg, o, echec) {
  const J = joursPDT();
  dlg.innerHTML = `<form id="iaP"><h2>Assistant · plan de travail</h2>
    ${echec ? `<div class="warn">La dernière demande a échoué : ${esc(echec.erreur || "erreur inconnue")}</div>` : ""}
    <p class="hint">${J.length} jour(s) de tournage · ${esc(o.libelleSession || "Toutes les sessions")} · ${mmss(o.maxJour)} conseillé par jour. L'assistant tient compte des lieux, décors, comédien·nes, indisponibilités et mineurs.</p>
    ${J.length ? "" : `<div class="warn">Crée d'abord les jours de tournage.</div>`}
    <label class="case"><input type="radio" name="iaPo" value="a_placer" checked> Placer les séquences qui ne sont pas encore dans un jour</label>
    <label class="case"><input type="radio" name="iaPo" value="tout"> Tout réorganiser (les séquences déjà placées peuvent bouger)</label>
    <label class="lab" for="iaC">Consigne <span class="hint">(facultatif)</span></label>
    <input type="text" id="iaC" style="width:100%" placeholder="Ex. : garder le jour 1 pour le studio ; Johann ne peut venir que le matin">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="iaX">Annuler</button><button class="btn"${J.length ? "" : " disabled"}>✨ Lancer l'assistant</button></div></form>`;
  $("iaX").onclick = () => dlg.close();
  $("iaP").onsubmit = async ev => {
    ev.preventDefault(); ev.submitter && (ev.submitter.disabled = true);
    const d = await demanderAssistant("planning", null, { portee: dlg.querySelector("[name=iaPo]:checked").value, session: o.session, max_jour: o.maxJour, consigne: $("iaC").value.trim() || null });
    if (d) attendrePdt(dlg, d);
  };
}
function attendrePdt(dlg, d) {
  dlg.innerHTML = `<h2>Assistant · plan de travail</h2>${attente("prépare une proposition de plan de travail", Math.round((Date.now() - new Date(d.cree_le)) / 1000))}
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="iaF">Fermer</button></div>`;
  $("iaF").onclick = () => dlg.close();
  suivre(d.id, f => !dlg.open ? null : f?.statut === "pret" ? propositionPdt(dlg, f) : formulairePdt(dlg, d.parametres || {}, f || { erreur: "La demande a disparu" }));
}
function propositionPdt(dlg, d) {
  const r = d.resultat || { placements: [] }, J = joursPDT();
  const seq = id => S.sequences.find(q => q.id === id), code = q => `${ep(q.episode_id)?.code?.replace("SPL-", "") || "?"}-${q.numero}`;
  const P = r.placements.filter(x => seq(x.sequence_id));
  const parJour = J.map(j => [j, P.filter(x => x.jour_id === j.id).sort((a, b) => a.ordre - b.ordre)]).filter(([, L]) => L.length);
  dlg.innerHTML = `<h2>Proposition de plan de travail</h2><p class="hint">${P.length} séquence(s) placée(s) · ${fdt(d.fini_le || d.cree_le)}${d.usage ? " · coût " + cout(d.usage) : ""}</p>
    ${r.resume ? `<p>${esc(r.resume)}</p>` : ""}
    ${r.alertes.length ? `<ul class="ia-vig">${r.alertes.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
    ${parJour.map(([j, L]) => `<h3>${esc(j.date ? new Date(j.date + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "Jour " + j.id)} · ${esc(j.lieu || "")}</h3>
      <div class="ia-seqs">${L.map(x => { const q = seq(x.sequence_id), deja = placement(q.id);
        return `<label class="ia-seq"><input type="checkbox" data-p="${q.id}" checked><div><b>${esc(code(q))}</b> · ${esc(ep(q.episode_id)?.titre || "")} · ${esc(q.decor || "")}${x.horaire ? ` · <b>${esc(x.horaire)}</b>` : ""}${deja && deja.jour_id !== j.id ? ` <span class="chip cE">déplacée</span>` : ""}
          <p class="hint">${esc(x.raison)}</p></div></label>`; }).join("")}</div>`).join("")}
    ${r.non_places.length ? `<h3>Non placées</h3><ul class="ia-vig">${r.non_places.filter(x => seq(x.sequence_id)).map(x => `<li><b>${esc(code(seq(x.sequence_id)))}</b> · ${esc(x.raison)}</li>`).join("")}</ul>` : ""}
    <div class="row" style="justify-content:flex-end;margin-top:16px;gap:8px"><button class="btn ghost red-t" id="iaE">Écarter</button><button class="btn ghost" id="iaN">Relancer</button><button class="btn" id="iaA">Appliquer au plan de travail</button></div>`;
  $("iaE").onclick = async () => { await majDemande(d.id, { statut: "ecarte" }); dlg.close(); };
  $("iaN").onclick = async () => { await majDemande(d.id, { statut: "ecarte" }); formulairePdt(dlg, d.parametres || {}); };
  $("iaA").onclick = async ev => {
    ev.target.disabled = true;
    const rows = P.filter(x => dlg.querySelector(`[data-p="${x.sequence_id}"]`)?.checked).map(x => ({ sequence_id: x.sequence_id, jour_id: x.jour_id, ordre: x.ordre, horaire: x.horaire || null }));
    if (!rows.length) { ev.target.disabled = false; return toast("Aucune séquence cochée", true); }
    if (!(await placerPlusieurs(rows))) { ev.target.disabled = false; return; }
    await majDemande(d.id, { statut: "applique" }); dlg.close(); app.refresh();
  };
}
