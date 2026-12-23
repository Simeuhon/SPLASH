import {
  S, ep, isProd, isAuteur, isFtv, auteurNom, auteursDe, nomsAuteurs, attacherAuteur, detacherAuteur, profilNom, estMien, envoisDe, enAttente, dernierEnvoi, versionsDe, notesDe,
  session, interv, flags, prochaineVersion, majEpisode, deposer, ouvrirVersion, envoyer, decider, ajouterNote,
  historique, programmer, realDe, deadlineEnCours, etatDep } from "../store.js";
import { M4, FTV, ETAPE, ETAPES, VIS, FTV_DECISIONS } from "../labels.js";
import { $, esc, chip, chipDep, fd, fdl, fdt, days, boutonsDoc, toast } from "../ui.js";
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
  const typeDepot = e.etape === "idee" || (e.etape === "pitch" && e.statut_ftv !== "accepte") || (e.etape === "refuse" && !e.version_courante && !e.lien_gdoc && !V.some(v => v.type === "script")) ? "pitch" : "script";
  const nV = prochaineVersion(e, typeDepot);
  const reals = S.intervenants.filter(i => i.fonction === "realisation"), monteurs = S.intervenants.filter(i => i.fonction === "montage");

  dr.innerHTML = `<div class="top"><span>${esc(e.code)} · ${ETAPE[e.etape]} · ${esc(S.rounds.find(r => r.id === e.round_id)?.nom || "")}</span><button class="x" id="dx" aria-label="Fermer">×</button></div>
  ${isProd() ? `<input type="text" id="fT" value="${esc(e.titre)}" aria-label="Titre" style="width:100%;font-size:22px;font-weight:700;margin:6px 0">` : `<h2>${esc(e.titre)}</h2>`}
  <div class="meta">${isProd() ? "" : esc(nomsAuteurs(e))}${e.qui_retravaille && !auteursDe(e).some(a => a.id === e.qui_retravaille) ? " · retravaillé par " + esc(auteurNom(e.qui_retravaille)) : ""}</div>
  <span class="lab">Pitch${e.lien_pitch ? ` <a class="hint" href="${esc(e.lien_pitch)}" target="_blank" rel="noopener">doc des pitchs ↗</a>` : ""}</span>
  ${peutLiens ? `<textarea id="fPi" rows="4" class="resume" aria-label="Pitch" placeholder="Le pitch tel que présenté (quelques lignes)">${esc(e.pitch || "")}</textarea>` : `<p class="resume-lu">${e.pitch ? esc(e.pitch) : `<span class="hint">Pas de pitch saisi.</span>`}</p>`}
  <span class="lab">Résumé</span>
  ${peutLiens ? `<textarea id="fL" rows="6" class="resume" aria-label="Résumé" placeholder="Résumé du script">${esc(e.logline || "")}</textarea>` : `<p class="resume-lu">${e.logline ? esc(e.logline) : `<span class="hint">Pas de résumé.</span>`}</p>`}
  ${(isProd() ? flags(e) : []).map(f => `<div class="warn">⚠ ${esc(f)}</div>`).join("")}
  ${isFtv() && enAttente(e) ? `<div class="info">M4 attend votre retour${last.version_id ? " sur la V" + (V.find(v => v.id === last.version_id)?.numero || "") : ""}${last.envoye_le ? ", envoyée le " + fd(last.envoye_le) : ""}.</div>` : ""}
  ${isAuteur() && !estMien(e) ? `<div class="info">Tu n'es pas auteur·e de ce texte : lecture seule.</div>` : ""}

  ${isProd() ? `<div class="auts"><span class="lab" style="margin:0">Auteur·es</span>${auteursDe(e).map(a => `<span class="tagx">${esc(a.nom)}<button class="x-del" data-det="${a.id}" aria-label="Retirer ${esc(a.nom)}">×</button></span>`).join("") || `<span class="flag">Aucun·e</span>`}
    <select id="fAj" aria-label="Ajouter un·e auteur·e" style="max-width:14em;min-height:36px"><option value="">+ ajouter…</option>${S.auteurs.filter(a => !auteursDe(e).some(x => x.id === a.id)).map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select></div>` : ""}
  <div class="sec"><h3>Statuts ${isProd() ? "" : isFtv() ? "<small>votre décision</small>" : "<small>modifiables par la prod</small>"}</h3>
    ${isFtv() ? "" : `<span class="lab">M4</span>${seg("statut_m4", M4, e.statut_m4, isProd())}`}
    ${!isFtv() && etatDep(e.id) ? `<span class="lab">Dépouillement</span><div>${chipDep(etatDep(e.id))}</div>` : ""}
    <span class="lab">FTV</span>${isFtv() ? seg("ftv_dec", Object.fromEntries(FTV_DECISIONS.map(k => [k, FTV[k]])), e.statut_ftv, !!last)
      + `<textarea id="decC" rows="2" class="resume" style="margin-top:8px" placeholder="Votre retour (facultatif, envoyé avec le statut)"></textarea>` : seg("statut_ftv", FTV, e.statut_ftv, isProd())}
    ${isProd() ? `<div class="grid2" style="margin-top:10px">
      <div><label class="lab" for="fQ">Qui retravaille</label><select id="fQ" style="width:100%"><option value="">Personne</option>${S.auteurs.map(a => `<option value="${a.id}"${a.id === e.qui_retravaille ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="fE">Étape</label><select id="fE" style="width:100%">${ETAPES.map(k => `<option value="${k}"${k === e.etape ? " selected" : ""}>${ETAPE[k]}</option>`).join("")}</select></div>
      <div><label class="lab" for="fD">Deadline · étape ${ETAPE[e.etape] || ""}</label><input type="date" id="fD" value="${deadlineEnCours(e) || ""}" style="width:100%"></div>
      <div><label class="lab" for="fRe">Réal</label><select id="fRe" style="width:100%"><option value="">${T?.session_id && session(T.session_id)?.realisateur_id ? "Celui de la session (" + esc(interv(session(T.session_id).realisateur_id)?.nom) + ")" : "À définir"}</option>${reals.map(r => `<option value="${r.id}"${T?.realisateur_id === r.id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="fM">Monteur·se</label><select id="fM" style="width:100%"><option value="">À définir</option>${monteurs.map(r => `<option value="${r.id}"${e.monteur_id === r.id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></div>

      <div><label class="lab" for="fR">Round</label><select id="fR" style="width:100%">${S.rounds.map(r => `<option value="${r.id}"${r.id === e.round_id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></div></div>` : ""}
    ${!isProd() && (realDe(e) || interv(e.monteur_id) || deadlineEnCours(e)) ? `<p class="ro">${[realDe(e) && "Réal : " + esc(realDe(e).nom), interv(e.monteur_id) && "Montage : " + esc(interv(e.monteur_id).nom), deadlineEnCours(e) && "Deadline : " + fd(deadlineEnCours(e))].filter(Boolean).join(" · ")}</p>` : ""}
  </div>

  <div class="sec"><h3>Versions <small>${e.version_courante ? "script actuel : V" + e.version_courante : "aucun script"}</small></h3>
    <ul class="vl">${V.slice().reverse().map(v => `<li><b>${v.type === "pitch" ? "P" : "V"}${v.numero}</b><span class="f">${esc(v.fichier ? v.fichier.split("/").pop() : "Lien Google Doc")}${v.commentaire ? " · " + esc(v.commentaire) : ""}<br>déposée le ${fdt(v.depose_le)}${v.depose_par ? " par " + esc(profilNom(v.depose_par)) : ""}</span>${v.lien && !v.fichier ? `<span class="row" style="gap:6px">${boutonsDoc(v.lien, "Ouvrir")}</span>` : `<button class="btn ghost mini" data-open="${v.id}">Ouvrir</button>`}</li>`).join("")}
      ${e.version_courante && !V.some(v => v.type === "script" && v.numero === e.version_courante) ? `<li><b>V${e.version_courante}</b><span class="f">Importée du Sheet${e.lien_gdoc ? "" : " · pas de lien"}</span></li>` : ""}</ul>
    ${peutLiens ? `<div class="grid2" style="margin-top:8px">
      <div><label class="lab" for="fLP">Lien du pitch</label><input type="url" id="fLP" value="${esc(e.lien_pitch || "")}" placeholder="https://docs.google.com/…" style="width:100%"></div>
      <div><label class="lab" for="fLG">Script (Google Doc)</label><input type="url" id="fLG" value="${esc(e.lien_gdoc || "")}" placeholder="https://docs.google.com/…" style="width:100%"></div></div>` : ""}
    ${e.lien_pitch || (e.lien_gdoc && !isFtv()) ? `<div class="row" style="margin-top:8px;gap:6px">${e.lien_pitch ? `<a class="btn ghost mini" href="${esc(e.lien_pitch)}" target="_blank" rel="noopener">Pitch ↗</a>` : ""}${isFtv() ? "" : boutonsDoc(e.lien_gdoc, "Script")}</div>` : ""}
    ${peutDeposer ? `<div class="drop">Déposer la <b>${typeDepot === "pitch" ? "version " + nV + " du pitch" : "V" + nV + " du script"}</b> : colle le lien du Google Doc (ou de son onglet)
      <div class="row" style="margin-top:10px"><input type="url" id="vLink" placeholder="https://docs.google.com/document/d/…" style="flex:1 1 200px"><button class="btn ghost" id="vAdd">Déposer</button></div>
      <input type="text" id="vCom" placeholder="Commentaire (facultatif) : ce qui change dans cette version" style="width:100%;margin-top:8px"></div>
      <p class="ro">Chaque version garde son lien : on ne l'écrase pas, on en dépose une nouvelle. « PDF ↓ » télécharge l'état actuel du doc.${typeDepot === "script" && e.etape === "pitch" ? " Le pitch passera en étape Script." : ""}</p>` : ""}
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

  ${!isFtv() && (T?.session_id || (isProd() && e.statut_ftv === "accepte")) ? `<div class="sec"><h3>Tournage</h3>
    ${isProd() ? `<div class="grid2">
      <div><label class="lab" for="tS">Session</label><select id="tS" style="width:100%"><option value="">Pas de session</option>${S.sessions.map(s => `<option value="${s.id}"${T?.session_id === s.id ? " selected" : ""}>${esc(s.nom)}</option>`).join("")}</select></div>
      <div><label class="lab" for="tJ">Jour</label><input type="date" id="tJ" value="${T?.jour || ""}" style="width:100%"${T?.session_id ? "" : " disabled"}></div>
      <div><label class="lab" for="tO">Ordre dans la journée</label><input type="text" inputmode="numeric" id="tO" value="${T?.ordre ?? ""}" style="width:100%"${T?.session_id ? "" : " disabled"}></div></div>
`
      : T ? `<p style="margin:0"><b>${esc(session(T.session_id)?.nom)}</b><br>${T.jour ? fdl(T.jour) : "Jour à fixer"} · réal : ${esc(interv(T.realisateur_id || session(T.session_id)?.realisateur_id)?.nom || "à confirmer")}</p>` : ""}
  </div>` : ""}

  ${isProd() && (S.sequences.some(q => q.episode_id === id) || ["script", "a_tourner", "montage", "diffuse"].includes(e.etape)) ? `<div class="sec"><h3>Dépouillement <small>${(n => n ? n + " séquence" + (n > 1 ? "s" : "") : "pas encore fait")(S.sequences.filter(q => q.episode_id === id).length)}</small></h3>
    <button class="btn ghost mini" id="goDep">${S.sequences.some(q => q.episode_id === id) ? "Ouvrir le dépouillement" : "Dépouiller ce texte"} →</button></div>` : ""}
  <div class="sec"><h3>Notes <small>${N.length}</small></h3>
    <ul class="notes">${N.map(n => `<li><div class="by"><span><b class="${n.source === "ftv" ? "ftv" : ""}">${esc(NOTE_PAR(n))}</b> · ${fdt(n.le)}</span>${isProd() ? `<span>${n.source === "ftv" ? "de FTV" : n.visibilite === "interne" ? "interne M4" : "visible auteur·e"}</span>` : ""}</div>${esc(n.texte)}</li>`).join("") || `<li style="color:var(--mute)">Aucune note.</li>`}</ul>
    ${isAuteur() && !estMien(e) ? `<p class="ro">Les notes ne sont visibles que sur tes fiches.</p>` : `<div class="addn"><textarea id="nTx" rows="1" placeholder="Ajouter un commentaire…" aria-label="Nouveau commentaire"></textarea>
      ${isProd() ? `<select id="nVis" aria-label="Visible par">${Object.entries(VIS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>` : ""}
      <button class="btn" id="nAdd">Ajouter</button></div>
    ${isFtv() ? `<p class="ro">Vos commentaires sont visibles par M4 et l'auteur·e.</p>` : isAuteur() ? `<p class="ro">Tes commentaires sont lus par la prod.</p>` : `<p class="ro">FTV ne voit jamais les commentaires de la prod ni des auteur·es.</p>`}`}
  </div>
  ${isFtv() || (isAuteur() && !estMien(e)) ? "" : `<div class="sec"><h3>Historique</h3><ul class="hist" id="hist"><li>…</li></ul></div>`}`;

  dr.classList.add("on"); $("scrim").classList.add("on");
  if (keepScroll) dr.scrollTop = y; else dr.scrollTop = 0;
  if ($("hist")) historique(id).then(h => { hist = h; if (cur === id && $("hist")) $("hist").innerHTML = h.map(x => `<li>${fdt(x.le)} · ${esc(x.quoi)}${x.avant || x.apres ? " : " + esc(x.avant ? (FTV[x.avant] || M4[x.avant] || ETAPE[x.avant] || x.avant) + " → " : "") + esc(FTV[x.apres] || M4[x.apres] || ETAPE[x.apres] || x.apres || "") : ""}${x.par ? " · " + esc(profilNom(x.par)) : ""}</li>`).join("") || "<li>Rien encore.</li>"; });

  // ---------- actions ----------
  const done = async r => { if (r) await app.refresh(); };
  dr.onclick = async ev => {
    if (ev.target.id === "goDep") { sessionStorage.setItem("dep", id); fermerFiche(); location.hash = "depouillement"; return app.rerender(); }
    const t = ev.target;
    if (t.id === "dx") return fermerFiche();
    if (t.dataset.det) { t.disabled = true; return done(await detacherAuteur(id, +t.dataset.det)); }
    const b = t.closest("[data-seg] button");
    if (b && !b.disabled) {
      const k = b.parentElement.dataset.seg;
      if (k === "ftv_dec") { if (e.statut_ftv !== b.dataset.v || $("decC").value.trim()) done(await decider(dernierEnvoi(id).id, b.dataset.v, $("decC").value.trim())); return; }
      if (e[k] !== b.dataset.v) done(await majEpisode(id, { [k]: b.dataset.v }, "Statut mis à jour")); return;
    }

    if (t.dataset.open) return ouvrirVersion(V.find(v => v.id === +t.dataset.open));
    if (t.id === "vAdd") { const l = $("vLink").value.trim(); if (!l) return $("vLink").focus();
      if (!/^https:\/\/docs\.google\.com\//.test(l)) return toast("Colle un lien Google Docs (https://docs.google.com/…)", true); t.disabled = true; return done(await deposer(e, { lien: l, type: typeDepot, commentaire: $("vCom").value.trim() })); }
    if (t.id === "send") { t.disabled = true; return done(await envoyer(e, $("sV").value ? +$("sV").value : null, $("sLot").value.trim())); }
    if (t.id === "nAdd") { const x = $("nTx").value.trim(); if (!x) return; t.disabled = true; return done(await ajouterNote(id, x, $("nVis")?.value || (isFtv() ? "tous" : "auteur"))); }
  };
  dr.onchange = async ev => {
    const t = ev.target;
    const champs = { fT: "titre", fPi: "pitch", fL: "logline", fLP: "lien_pitch", fLG: "lien_gdoc", fE: "etape" };
    if (champs[t.id]) { const v = t.value.trim(); return done(await majEpisode(id, { [champs[t.id]]: t.id === "fT" ? v.toUpperCase() : v || null }, "Enregistré")); }
    if (t.id === "fQ" || t.id === "fR") return done(await majEpisode(id, { [{ fQ: "qui_retravaille", fR: "round_id" }[t.id]]: t.value ? +t.value : null }, "Enregistré"));
    if (t.id === "fAj" && t.value) return done(await attacherAuteur(id, +t.value));
    if (t.id === "tS") return done(await programmer(id, { session_id: t.value ? +t.value : null }));
    if (t.id === "tJ") return done(await programmer(id, { jour: t.value || null }));
    if (t.id === "fRe") return done(await programmer(id, { realisateur_id: t.value ? +t.value : null }));
    if (t.id === "fM") return done(await majEpisode(id, { monteur_id: t.value ? +t.value : null }, "Enregistré"));
    if (t.id === "fD") return done(await majEpisode(id, { deadline: t.value || null, deadline_etape: t.value ? e.etape : null }, "Deadline enregistrée"));
    if (t.id === "tO") return done(await programmer(id, { ordre: t.value ? parseInt(t.value, 10) || null : null }));
  };
}
