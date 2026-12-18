import {
  S, ep, isProd, isAuteur, isFtv, auteurNom, profilNom, estMien, envoisDe, enAttente, dernierEnvoi, versionsDe, notesDe,
  tournageDe, session, interv, flags, prochaineVersion, sequencesDe, majEpisode, deposer, ouvrirVersion, envoyer, decider, ajouterNote,
  historique, programmer,
} from "../store.js";
import { M4, FTV, ETAPE, VIS, FTV_DECISIONS } from "../labels.js";
import { $, esc, chip, fd, fdl, fdt, days } from "../ui.js";
import { app } from "../app.js";

let cur = null, hist = [];
export const ficheOuverte = () => cur;
export function fermerFiche() { cur = null; $("dr").classList.remove("on"); $("scrim").classList.remove("on"); }
$("scrim").onclick = fermerFiche;
addEventListener("keydown", e => { if (e.key === "Escape" && cur && !$("dlg").open) fermerFiche(); });

const seg = (k, dict, val, on) => `<div class="seg full" role="group" data-seg="${k}">${Object.entries(dict).filter(([v]) => v !== "a_definir" && v !== "envoye")
  .map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === val}"${on ? "" : " disabled"}>${t}</button>`).join("")}</div>`;
const NOTE_PAR = n => n.par ? profilNom(n.par) : n.source === "ftv" ? "FTV (import)" : "M4 (import)";

export async function fiche(id, keepScroll) {
  const e = ep(id);
  if (!e) return fermerFiche();
  const nouveau = cur !== id;
  cur = id;
  if (nouveau) hist = [];
  const dr = $("dr"), y = dr.scrollTop;
  const peutDeposer = isProd() || (isAuteur() && estMien(e));
  const peutLiens = peutDeposer;
  const V = versionsDe(id), E = envoisDe(id), N = notesDe(id), T = S.tournages.find(t => t.episode_id === id), last = dernierEnvoi(id);
  const typeDepot = e.etape === "idee" || (e.etape === "pitch" && e.statut_ftv !== "accepte") ? "pitch" : "script";
  const nV = prochaineVersion(e, typeDepot);
  const reals = S.intervenants.filter(i => i.fonction === "realisation");

  dr.innerHTML = `<div class="top"><span>${esc(e.code)} · ${ETAPE[e.etape]} · ${esc(S.rounds.find(r => r.id === e.round_id)?.nom || "")}</span><button class="x" id="dx" aria-label="Fermer">×</button></div>
  ${isProd() ? `<input type="text" id="fT" value="${esc(e.titre)}" aria-label="Titre" style="width:100%;font-size:22px;font-weight:700;margin:6px 0">` : `<h2>${esc(e.titre)}</h2>`}
  <div class="meta">${esc(auteurNom(e.auteur_id))}${e.qui_retravaille && e.qui_retravaille !== e.auteur_id ? " · retravaillé par " + esc(auteurNom(e.qui_retravaille)) : ""}</div>
  ${peutLiens ? `<textarea id="fL" rows="2" style="width:100%" aria-label="Logline" placeholder="Logline">${esc(e.logline || "")}</textarea>` : e.logline ? `<p style="margin:0">${esc(e.logline)}</p>` : ""}
  ${(isProd() ? flags(e) : []).map(f => `<div class="warn">⚠ ${esc(f)}</div>`).join("")}
  ${isFtv() && enAttente(e) ? `<div class="info">M4 attend votre retour${last.version_id ? " sur la V" + (V.find(v => v.id === last.version_id)?.numero || "") : ""}${last.envoye_le ? ", envoyée le " + fd(last.envoye_le) : ""}.</div>` : ""}

  <div class="sec"><h3>Statuts ${isProd() ? "" : "<small>modifiables par la prod</small>"}</h3>
    ${isFtv() ? "" : `<span class="lab">M4</span>${seg("statut_m4", M4, e.statut_m4, isProd())}`}
    <span class="lab">FTV</span>${seg("statut_ftv", FTV, e.statut_ftv, isProd())}
    ${isProd() ? `<div class="grid2" style="margin-top:10px">
      <div><label class="lab" for="fQ">Qui retravaille</label><select id="fQ" style="width:100%"><option value="">Personne</option>${S.auteurs.map(a => `<option value="${a.id}"${a.id === e.qui_retravaille ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="fE">Étape</label><select id="fE" style="width:100%">${Object.entries(ETAPE).map(([k, t]) => `<option value="${k}"${k === e.etape ? " selected" : ""}>${t}</option>`).join("")}</select></div>
      <div><label class="lab" for="fA">Signature</label><select id="fA" style="width:100%">${S.auteurs.map(a => `<option value="${a.id}"${a.id === e.auteur_id ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="fR">Round</label><select id="fR" style="width:100%">${S.rounds.map(r => `<option value="${r.id}"${r.id === e.round_id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></div></div>` : ""}
    ${isFtv() && enAttente(e) ? `<span class="lab">Votre décision</span><textarea id="decC" rows="2" style="width:100%;margin-bottom:8px" placeholder="Votre retour (visible par M4 et l'auteur·e)"></textarea>
      <div class="row">${FTV_DECISIONS.map(k => `<button class="btn ${k === "accepte" ? "" : "ghost"}" data-dec="${k}">${FTV[k]}</button>`).join("")}</div>` : ""}
  </div>

  <div class="sec"><h3>Versions <small>${e.version_courante ? "script actuel : V" + e.version_courante : "aucun script"}</small></h3>
    <ul class="vl">${V.slice().reverse().map(v => `<li><b>${v.type === "pitch" ? "P" : "V"}${v.numero}</b><span class="f">${esc(v.fichier ? v.fichier.split("/").pop() : "Lien Google Doc")}${v.commentaire ? " · " + esc(v.commentaire) : ""}<br>déposée le ${fdt(v.depose_le)}${v.depose_par ? " par " + esc(profilNom(v.depose_par)) : ""}</span><button class="btn ghost mini" data-open="${v.id}">Ouvrir</button></li>`).join("")}
      ${e.version_courante && !V.some(v => v.type === "script" && v.numero === e.version_courante) ? `<li><b>V${e.version_courante}</b><span class="f">Importée du Sheet${e.lien_gdoc ? "" : " · pas de fichier"}</span></li>` : ""}</ul>
    ${peutLiens ? `<div class="grid2" style="margin-top:8px">
      <div><label class="lab" for="fLP">Lien du pitch</label><input type="url" id="fLP" value="${esc(e.lien_pitch || "")}" placeholder="https://docs.google.com/…" style="width:100%"></div>
      <div><label class="lab" for="fLG">Doc de travail du script</label><input type="url" id="fLG" value="${esc(e.lien_gdoc || "")}" placeholder="https://docs.google.com/…" style="width:100%"></div></div>`
      : `<div class="row" style="margin-top:8px">${e.lien_pitch ? `<a class="lnk" href="${esc(e.lien_pitch)}" target="_blank" rel="noopener">Pitch ↗</a>` : ""}${e.lien_gdoc && !isFtv() ? `<a class="lnk" href="${esc(e.lien_gdoc)}" target="_blank" rel="noopener">Doc de travail ↗</a>` : ""}</div>`}
    ${peutDeposer ? `<div class="drop" id="drop"><input type="file" id="file" accept=".pdf,.docx,.odt,.fdx,.txt" hidden>
      Déposer la <b>${typeDepot === "pitch" ? "version " + nV + " du pitch" : "V" + nV + " du script"}</b> : glisse le PDF ici ou <label for="file">choisis un fichier</label>
      <div class="row" style="margin-top:10px"><input type="url" id="vLink" placeholder="…ou colle le lien de l'onglet Google Doc" style="flex:1 1 200px"><button class="btn ghost" id="vAdd">Déposer</button></div>
      <input type="text" id="vCom" placeholder="Commentaire (facultatif) : ce qui change dans cette version" style="width:100%;margin-top:8px"></div>
      <p class="ro">Une version déposée est figée : on ne l'écrase pas, on en dépose une nouvelle.${typeDepot === "script" && e.etape === "pitch" ? " Le pitch passera en étape Script." : ""}</p>` : ""}
  </div>

  <div class="sec"><h3>Envois à FTV <small>${E.length} envoi${E.length > 1 ? "s" : ""}</small></h3>
    <ul class="tl">${E.slice().reverse().map(o => {
      const vv = V.find(v => v.id === o.version_id);
      return `<li><span class="dt">${o.envoye_le ? fd(o.envoye_le) : "import"}${o.retour_le ? " → " + fd(o.retour_le) : ""}</span><span>${vv ? (vv.type === "pitch" ? "Pitch P" : "V") + vv.numero + " · " : ""}${esc(o.lot || "")} ${o.decision ? chip(o.decision) : chip("en_lecture")}${o.envoye_le ? ` <span class="ex" style="font-style:normal">${o.retour_le ? "réponse en " + days(o.envoye_le, o.retour_le) + " j" : "depuis " + days(o.envoye_le) + " j"}</span>` : ""}${o.commentaire ? `<br><span class="hint">${esc(o.commentaire)}</span>` : ""}</span></li>`;
    }).join("") || `<li><span class="dt">—</span><span class="hint">Jamais envoyé.</span></li>`}</ul>
    ${isProd() && e.etape !== "idee" ? `<div class="row" style="margin-top:10px">
      <select id="sV" aria-label="Version à envoyer">${V.slice().reverse().map(v => `<option value="${v.id}">${v.type === "pitch" ? "Pitch P" : "Script V"}${v.numero}</option>`).join("")}<option value="">${V.length ? "Sans version déposée" : "Aucune version déposée"}</option></select>
      <input type="text" id="sLot" placeholder="Lot (ex. Round 3 · 3e batch)" style="flex:1 1 160px">
      <button class="btn" id="send"${enAttente(e) ? " disabled" : ""}>Envoyer aujourd'hui</button></div>
      ${enAttente(e) ? `<p class="ro">Déjà chez FTV, en attente de retour.</p>` : ""}` : ""}
    ${e.etape === "pitch" && e.statut_ftv === "accepte" && peutDeposer ? `<div class="info">Pitch accepté : dépose la V1 du script ci-dessus.</div>` : ""}
  </div>

  ${!isFtv() && (T || (isProd() && e.statut_ftv === "accepte")) ? `<div class="sec"><h3>Tournage</h3>
    ${isProd() ? `<div class="grid2">
      <div><label class="lab" for="tS">Session</label><select id="tS" style="width:100%"><option value="">Pas de session</option>${S.sessions.map(s => `<option value="${s.id}"${T?.session_id === s.id ? " selected" : ""}>${esc(s.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="tJ">Jour</label><input type="date" id="tJ" value="${T?.jour || ""}" style="width:100%"${T ? "" : " disabled"}></div>
      <div><label class="lab" for="tR">Réal</label><select id="tR" style="width:100%"${T ? "" : " disabled"}><option value="">Celui de la session${T && session(T.session_id)?.realisateur_id ? " (" + esc(interv(session(T.session_id).realisateur_id)?.nom) + ")" : ""}</option>${reals.map(r => `<option value="${r.id}"${T?.realisateur_id === r.id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="tO">Ordre dans la journée</label><input type="text" inputmode="numeric" id="tO" value="${T?.ordre ?? ""}" style="width:100%"${T ? "" : " disabled"}></div></div>
      ${T ? `<p class="ro">${sequencesDe(id).length ? sequencesDe(id).length + " séquences dépouillées · " : "Pas encore dépouillé · "}<a href="#depouillement" class="lnk" data-dep="${id}">Ouvrir le dépouillement</a></p>` : ""}`
      : T ? `<p style="margin:0"><b>${esc(session(T.session_id)?.nom)}</b><br>${T.jour ? fdl(T.jour) : "Jour à fixer"} · réal : ${esc(interv(T.realisateur_id || session(T.session_id)?.realisateur_id)?.nom || "à confirmer")}</p>` : ""}
  </div>` : ""}

  <div class="sec"><h3>Notes <small>${N.length}</small></h3>
    <ul class="notes">${N.map(n => `<li><div class="by"><span><b class="${n.source === "ftv" ? "ftv" : ""}">${esc(NOTE_PAR(n))}</b> · ${fdt(n.le)}</span>${isProd() ? `<span>${{ interne: "interne M4", auteur: "visible auteur·e", tous: "visible FTV" }[n.visibilite]}</span>` : ""}</div>${esc(n.texte)}</li>`).join("") || `<li style="color:var(--mute)">Aucune note.</li>`}</ul>
    <div class="addn"><textarea id="nTx" rows="1" placeholder="Ajouter une note…" aria-label="Nouvelle note"></textarea>
      ${isProd() ? `<select id="nVis" aria-label="Visible par">${Object.entries(VIS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>` : isAuteur() ? `<select id="nVis" aria-label="Visible par"><option value="auteur">Prod seulement</option><option value="tous">Prod + FTV</option></select>` : ""}
      <button class="btn" id="nAdd">Ajouter</button></div>
    ${isFtv() ? `<p class="ro">Vos notes sont visibles par M4 et l'auteur·e.</p>` : isAuteur() ? `<p class="ro">Les notes internes M4 ne te sont pas montrées.</p>` : ""}
  </div>
  ${isFtv() ? "" : `<div class="sec"><h3>Historique</h3><ul class="hist" id="hist"><li>…</li></ul></div>`}`;

  dr.classList.add("on"); $("scrim").classList.add("on");
  if (keepScroll) dr.scrollTop = y; else dr.scrollTop = 0;
  if (!isFtv()) historique(id).then(h => { hist = h; if (cur === id && $("hist")) $("hist").innerHTML = h.map(x => `<li>${fdt(x.le)} · ${esc(x.quoi)}${x.avant || x.apres ? " : " + esc(x.avant ? (FTV[x.avant] || M4[x.avant] || ETAPE[x.avant] || x.avant) + " → " : "") + esc(FTV[x.apres] || M4[x.apres] || ETAPE[x.apres] || x.apres || "") : ""}${x.par ? " · " + esc(profilNom(x.par)) : ""}</li>`).join("") || "<li>Rien encore.</li>"; });

  // ---------- actions ----------
  const done = async r => { if (r) await app.refresh(); };
  dr.onclick = async ev => {
    const t = ev.target;
    if (t.id === "dx") return fermerFiche();
    const b = t.closest("[data-seg] button");
    if (b && !b.disabled) { const k = b.parentElement.dataset.seg; if (e[k] !== b.dataset.v) done(await majEpisode(id, { [k]: b.dataset.v }, "Statut mis à jour")); return; }
    if (t.dataset.dec) { t.disabled = true; return done(await decider(dernierEnvoi(id).id, t.dataset.dec, $("decC").value.trim())); }
    if (t.dataset.open) return ouvrirVersion(V.find(v => v.id === +t.dataset.open));
    if (t.id === "vAdd") { const l = $("vLink").value.trim(); if (!l) return $("vLink").focus(); t.disabled = true; return done(await deposer(e, { lien: l, type: typeDepot, commentaire: $("vCom").value.trim() })); }
    if (t.id === "send") { t.disabled = true; return done(await envoyer(e, $("sV").value ? +$("sV").value : null, $("sLot").value.trim())); }
    if (t.id === "nAdd") { const x = $("nTx").value.trim(); if (!x) return; t.disabled = true; return done(await ajouterNote(id, x, $("nVis")?.value || "tous")); }
    if (t.dataset.dep) { sessionStorage.setItem("dep", t.dataset.dep); fermerFiche(); }
  };
  dr.onchange = async ev => {
    const t = ev.target;
    const champs = { fT: "titre", fL: "logline", fLP: "lien_pitch", fLG: "lien_gdoc", fE: "etape" };
    if (champs[t.id]) { const v = t.value.trim(); return done(await majEpisode(id, { [champs[t.id]]: t.id === "fT" ? v.toUpperCase() : v || null }, "Enregistré")); }
    if (t.id === "fQ" || t.id === "fA" || t.id === "fR") return done(await majEpisode(id, { [{ fQ: "qui_retravaille", fA: "auteur_id", fR: "round_id" }[t.id]]: t.value ? +t.value : null }, "Enregistré"));
    if (t.id === "tS") return done(await programmer(id, { session_id: t.value ? +t.value : null }));
    if (t.id === "tJ") return done(await programmer(id, { jour: t.value || null }));
    if (t.id === "tR") return done(await programmer(id, { realisateur_id: t.value ? +t.value : null }));
    if (t.id === "tO") return done(await programmer(id, { ordre: t.value ? parseInt(t.value, 10) || null : null }));
    if (t.id === "file" && t.files[0]) return done(await deposer(e, { file: t.files[0], type: typeDepot, commentaire: $("vCom").value.trim() }));
  };
  const dz = $("drop");
  if (dz) {
    dz.ondragover = ev => { ev.preventDefault(); dz.classList.add("on"); };
    dz.ondragleave = () => dz.classList.remove("on");
    dz.ondrop = async ev => { ev.preventDefault(); dz.classList.remove("on"); const f = ev.dataTransfer.files[0]; if (f) done(await deposer(e, { file: f, type: typeDepot, commentaire: $("vCom").value.trim() })); };
  }
}
