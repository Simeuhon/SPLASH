// Plan de travail : jours de tournage, séquences placées, comédien·nes × jours, équipe technique.
// Les feuilles de service partent d'un jour (vue fds.js).
import { S, ep, interv, sequencesDe, depDe, placement, joursPDT, sequencesDuJour, creerJour, majJour, supprJour, placer, retirer, majPlacement,
  basculerIndispo, creerTech, majTech, supprTech, creerComedien, majComedien, supprComedien } from "../store.js";
import { POSTES } from "../labels.js";
import { $, esc, fdl, toast } from "../ui.js";
import { app } from "../app.js";
import { blocVersions, brancherVersions } from "../versions.js";
import { secondes, minutage, personnages, presents, effet, codeSeq, textesDep, dansSession, optionsSessions, nomSession, nomsComediens, libelleSession } from "./commun-prod.js";
import { fdsVue } from "./fds.js";
import { assistantPlanning } from "../assistant.js";

let vue = "pdt", filtreSes = "", jourFds = null;
const VUES = [["pdt", "Plan de travail"], ["fds", "Feuilles de service"], ["comediens", "Liste comédien·nes"], ["equipe", "Liste équipe"]];
const maxJour = () => +(localStorage.getItem("splash_max_jour") || 600);  // minutage max conseillé par jour, en secondes
const hm = t => t ? String(t).slice(0, 5).replace(":", "h") : "";

export const numJour = j => joursPDT().findIndex(x => x.id === j.id) + 1;
export const titreJour = j => `J${numJour(j)}${j.date ? " · " + fdl(j.date) : ""}`;

// Ce qu'il faut savoir d'un jour : minutage, décors, comédien·nes, alertes.
export function bilanJour(j) {
  const Q = sequencesDuJour(j.id), duree = Q.reduce((t, q) => t + secondes(q.duree), 0);
  const decors = [...new Set(Q.map(q => q.decor).filter(Boolean))], gens = [...new Set(Q.flatMap(q => presents(q.id)))];
  const alertes = [];
  if (duree > maxJour()) alertes.push(`Journée chargée : ${minutage(duree)} pour ${minutage(maxJour())} conseillées`);
  if (j.date) gens.filter(g => S.indispos.some(i => i.comedien === g && i.date === j.date)).forEach(g => alertes.push(`${g} n'est pas disponible ce jour-là`));
  return { Q, duree, decors, gens, alertes };
}
const comediens = () => [...new Set([...S.comediens.map(c => c.nom), ...S.sequences.filter(q => placement(q.id) || depDe(q.episode_id)).flatMap(q => presents(q.id))])].sort((a, b) => a.localeCompare(b));

function contenuPDT() {
  const J = joursPDT();
  return { titre: "Plan de travail · Splash", nom_fichier: "plan-de-travail", sous_titre: `${J.length} jour(s) de tournage`,
    sections: [
      { titre: "Jours", colonnes: ["Jour", "Date", "Lieu", "Réal", "PAT", "Fin", "Horaire", "Code", "Texte", "Séq.", "Effet", "Décor", "Personnages (comédien·nes)", "Minutage"],
        lignes: J.flatMap(j => sequencesDuJour(j.id).map((q, i) => [i ? "" : "J" + numJour(j), i ? "" : j.date || "", i ? "" : j.lieu || "", i ? "" : interv(j.realisateur_id)?.nom || "", i ? "" : hm(j.pat), i ? "" : hm(j.fin),
          q.horaire || "", ep(q.episode_id)?.code || "", ep(q.episode_id)?.titre || "", q.numero, effet(q), q.decor || "", personnages(q.id), minutage(secondes(q.duree))])) },
      { titre: "Comédien·nes", colonnes: ["Comédien·ne", ...J.map(j => "J" + numJour(j)), "Jours"],
        lignes: comediens().map(c => { const L = J.map(j => bilanJour(j).gens.includes(c) ? "●" : S.indispos.some(i => i.comedien === c && i.date === j.date) ? "indispo" : "");
          return [c, ...L, L.filter(x => x === "●").length]; }) },
    ] };
}

export function planning(el) {
  el.onclick = el.onchange = el.onkeydown = el.ondragstart = el.ondragover = el.ondrop = null;
  if (vue === "fds" && jourFds && S.jours.some(j => j.id === jourFds)) return fdsVue(el, jourFds, () => { jourFds = null; planning(el); });
  el.innerHTML = `<header><h1>Planning<small>Le plan de travail se construit à partir du dépouillement ; les feuilles de service à partir du plan de travail.</small></h1>
    <div class="tools"><div class="seg" role="tablist">${VUES.map(([k, t]) => `<button data-vue="${k}" aria-pressed="${k === vue}">${t}</button>`).join("")}</div></div></header><div id="plC"></div>`;
  el.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => { vue = b.dataset.vue; jourFds = null; planning(el); });
  const C = $("plC");
  ({ pdt: vuePDT, comediens: vueComediens, fds: vueListeFds, equipe: vueEquipe })[vue](C, el);
}

// ---------- Plan de travail ----------
function vuePDT(C, el) {
  const J = joursPDT();
  const pool = textesDep().filter(e => dansSession(e, filtreSes))
    .map(e => ({ e, Q: sequencesDe(e.id).filter(q => !placement(q.id)) })).filter(x => x.Q.length);
  const carte = q => { const e = ep(q.episode_id);
    return `<div class="pc" draggable="true" data-seq="${q.id}" tabindex="0" title="Cliquer pour l'horaire ou changer de jour">
      <div class="pc1"><b>${esc(codeSeq(q))}</b><span>${esc(minutage(secondes(q.duree)))}</span></div>
      <div class="pc2">${esc(e?.titre || "")}</div>
      <div class="pc3">${esc(effet(q))}${q.decor ? " · " + esc(q.decor) : ""}</div>
      ${presents(q.id).length ? `<div class="pc3">${esc(presents(q.id).join(", "))}</div>` : ""}${q.horaire ? `<span class="chip cE">${esc(q.horaire)}</span>` : ""}</div>`; };
  C.innerHTML = blocVersions({ type: "pdt", cle: "pdt", contenu: contenuPDT }) + `
    <div class="tools" style="margin:8px 0 12px"><button class="btn" id="addJ">+ Jour de tournage</button><button class="btn ia" id="pIA" title="L'assistant propose une répartition des séquences dans les jours">✨ Proposer avec l'assistant</button>
      <label class="hint">Minutage conseillé par jour <input type="text" id="maxJ" value="${minutage(maxJour())}" style="width:70px"></label>
      <span class="hint">Glisse les séquences dans les jours, ou clique une séquence pour la placer.</span></div>
    <div class="pdt"><section class="pool" data-drop="pool"><h3>À placer <small>${pool.reduce((t, x) => t + x.Q.length, 0)} séq.</small></h3>
      <select id="pEns" aria-label="Session de tournage">${optionsSessions(filtreSes)}</select>
      ${pool.map(({ e, Q }) => `<div class="pg"><div class="pgt">${esc(e.code)} · ${esc(e.titre)}<span class="hint">${esc(nomSession(e.id))}</span></div>${Q.map(carte).join("")}</div>`).join("")
        || `<p class="hint">Tout est placé. Les textes apparaissent ici une fois dépouillés.</p>`}</section>
    <div class="jours">${J.map(j => { const b = bilanJour(j);
      return `<section class="jour" data-drop="${j.id}"><div class="jt"><h3>${esc(titreJour(j))}</h3><button class="btn ghost mini" data-editj="${j.id}">Modifier</button></div>
        <div class="hint">${esc(j.lieu || "Lieu à fixer")}${interv(j.realisateur_id) ? " · " + esc(interv(j.realisateur_id).nom) : ""}${j.pat ? ` · PAT ${hm(j.pat)}${j.fin ? "–" + hm(j.fin) : ""}` : ""}</div>
        <div class="need"><span><b>${b.Q.length}</b> séq.</span><span><b>${minutage(b.duree) || "0'00\""}</b></span><span><b>${b.decors.length}</b> décor${b.decors.length > 1 ? "s" : ""}</span><span><b>${b.gens.length}</b> comédien·nes</span></div>
        ${b.alertes.map(a => `<div class="warn">⚠ ${esc(a)}</div>`).join("")}
        <div class="jl">${b.Q.map(carte).join("") || `<p class="hint vide">Dépose des séquences ici</p>`}</div>
        <button class="btn ghost mini" data-fds="${j.id}" style="width:100%;margin-top:8px">Feuille de service →</button></section>`; }).join("")}
      ${J.length ? "" : `<p class="hint">Ajoute un premier jour de tournage.</p>`}</div></div>`;
  brancherVersions(C, { type: "pdt", cle: "pdt", contenu: contenuPDT });
  const done = async r => { if (r) await app.refresh(); };
  $("addJ").onclick = () => editerJour(null, done);
  $("pIA").onclick = () => assistantPlanning({ session: filtreSes, maxJour: maxJour(), libelleSession: libelleSession(filtreSes) });
  $("pEns").onchange = ev => { filtreSes = ev.target.value; planning(el); };
  $("maxJ").onchange = ev => { const m = /^(\d+)\s*['’:]?\s*(\d{1,2})?/.exec(ev.target.value); if (m) { localStorage.setItem("splash_max_jour", +m[1] * 60 + +(m[2] || 0)); planning(el); } };
  C.onclick = ev => {
    const t = ev.target;
    if (t.dataset.editj) return editerJour(S.jours.find(j => j.id === +t.dataset.editj), done);
    if (t.dataset.fds) { vue = "fds"; jourFds = +t.dataset.fds; return planning(el); }
    const c = t.closest(".pc"); if (c) return editerPlacement(+c.dataset.seq, done);
  };
  // Glisser-déposer
  let drag = null;
  C.ondragstart = ev => { const c = ev.target.closest(".pc"); if (!c) return; drag = +c.dataset.seq; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", drag); c.classList.add("drag"); };
  C.ondragend = () => C.querySelectorAll(".drag,.over").forEach(x => x.classList.remove("drag", "over"));
  C.ondragover = ev => { const z = ev.target.closest("[data-drop]"); if (!z || !drag) return; ev.preventDefault(); C.querySelectorAll(".over").forEach(x => x !== z && x.classList.remove("over")); z.classList.add("over"); };
  C.ondrop = async ev => {
    const z = ev.target.closest("[data-drop]"); if (!z || !drag) return; ev.preventDefault();
    const id = drag; drag = null;
    if (z.dataset.drop === "pool") return done(await retirer(id));
    const jid = +z.dataset.drop, cartes = [...z.querySelectorAll(".pc")].filter(c => +c.dataset.seq !== id);
    const apres = cartes.findIndex(c => ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    const ordre = cartes.map(c => +c.dataset.seq); ordre.splice(apres < 0 ? ordre.length : apres, 0, id);
    await placer(id, jid, ordre.indexOf(id));
    for (const [i, sid] of ordre.entries()) if (sid !== id && placement(sid)?.ordre !== i) await placer(sid, jid, i);
    done(true);
  };
}

export function editerJour(j, done) {
  const dlg = $("dlg"), reals = S.intervenants.filter(i => i.fonction === "realisation");
  dlg.innerHTML = `<form id="jf"><h2>${j ? esc(titreJour(j)) : "Nouveau jour de tournage"}</h2><div class="grid2">
    <label class="lab">Date<input type="date" id="jD" value="${j?.date || ""}"></label>
    <label class="lab">Réal<select id="jR"><option value="">—</option>${reals.map(r => `<option value="${r.id}"${r.id === j?.realisateur_id ? " selected" : ""}>${esc(r.nom)}</option>`).join("")}</select></label>
    <label class="lab">Lieu<input type="text" id="jL" value="${esc(j?.lieu || "")}" placeholder="39 cité industrielle"></label>
    <label class="lab">Adresse<input type="text" id="jA" value="${esc(j?.adresse || "")}" placeholder="39 cité industrielle, 75011 Paris"></label>
    <label class="lab">PAT (prêt à tourner)<input type="time" id="jP" value="${j?.pat?.slice(0, 5) || ""}"></label>
    <label class="lab">Fin prévue<input type="time" id="jF" value="${j?.fin?.slice(0, 5) || ""}"></label>
    <label class="lab">Repas<input type="text" id="jRe" value="${esc(j?.repas || "")}" placeholder="13h00 · sur place"></label>
    <label class="lab">Notes<input type="text" id="jN" value="${esc(j?.notes || "")}"></label></div>
    <div class="row" style="justify-content:space-between;margin-top:16px">${j ? `<button type="button" class="btn red ghost" id="jS">Supprimer ce jour</button>` : "<span></span>"}
      <span class="row"><button type="button" class="btn ghost" id="jX">Annuler</button><button class="btn">Enregistrer</button></span></div></form>`;
  dlg.showModal();
  $("jX").onclick = () => dlg.close();
  if ($("jS")) $("jS").onclick = async () => { const n = sequencesDuJour(j.id).length; if (n && !confirm(`Ce jour contient ${n} séquence(s), qui retourneront dans « À placer ». Supprimer ?`)) return; dlg.close(); done(await supprJour(j.id)); };
  $("jf").onsubmit = async ev => {
    ev.preventDefault();
    const row = { date: $("jD").value || null, realisateur_id: +$("jR").value || null, lieu: $("jL").value.trim() || null, adresse: $("jA").value.trim() || null,
      pat: $("jP").value || null, fin: $("jF").value || null, repas: $("jRe").value.trim() || null, notes: $("jN").value.trim() || null };
    dlg.close(); done(await (j ? majJour(j.id, row) : creerJour(row)));
  };
}

function editerPlacement(sid, done) {
  const q = S.sequences.find(x => x.id === sid), p = placement(sid), dlg = $("dlg");
  dlg.innerHTML = `<form id="pf"><h2>${esc(codeSeq(q))} · ${esc(ep(q.episode_id)?.titre || "")}</h2>
    <p class="hint">${esc(effet(q))}${q.decor ? " · " + esc(q.decor) : ""} · ${esc(minutage(secondes(q.duree)) || "durée à saisir")}<br>${esc(q.resume || "")}</p>
    <label class="lab" for="pJ">Jour</label><select id="pJ"><option value="">À placer (aucun jour)</option>${joursPDT().map(j => `<option value="${j.id}"${j.id === p?.jour_id ? " selected" : ""}>${esc(titreJour(j))}</option>`).join("")}</select>
    <label class="lab" for="pH">Horaire</label><input type="text" id="pH" value="${esc(p?.horaire || "")}" placeholder="09h00-11h00">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="pX">Annuler</button><button class="btn">Enregistrer</button></div></form>`;
  dlg.showModal();
  $("pX").onclick = () => dlg.close();
  $("pf").onsubmit = async ev => {
    ev.preventDefault(); dlg.close();
    const jid = +$("pJ").value || null, h = $("pH").value.trim() || null;
    if (!jid) return done(p ? await retirer(sid) : true);
    if (p?.jour_id !== jid) await placer(sid, jid, sequencesDuJour(jid).length);
    done(await majPlacement(sid, { horaire: h }));
  };
}

// ---------- Comédien·nes × jours ----------
function vueComediens(C, el) {
  const J = joursPDT(), G = comediens(), B = new Map(J.map(j => [j.id, bilanJour(j)]));
  const roles = c => [...new Set(S.sequences.flatMap(q => [...presents(q.id).includes(c) ? [ep(q.episode_id)?.titre] : []]))].filter(Boolean);
  const fiche = c => S.comediens.find(x => x.nom === c);
  const champ = (c, f, type = "text") => { const x = fiche(c); return `<td class="ed"><input type="${type}" data-c="${esc(c)}" data-f="${f}" value="${esc(x?.[f] || "")}" aria-label="${f}"></td>`; };
  C.innerHTML = `<p class="hint">● = tourne ce jour-là · ✕ = pas disponible (clique une case vide pour noter une indisponibilité). Une case rouge = convoqué·e alors qu'indisponible.</p>
    <div class="tbl large-tbl"><table class="doc cj"><thead><tr><th>Comédien·ne</th><th>Téléphone</th><th>Email</th><th>Agent</th><th>Textes</th>${J.map(j => `<th title="${esc(j.lieu || "")}">${esc(titreJour(j))}</th>`).join("")}<th>Jours</th><th></th></tr></thead><tbody>
    ${G.map(c => { let n = 0; const x = fiche(c); return `<tr><td><b>${esc(c)}</b></td>${champ(c, "telephone", "tel")}${champ(c, "email", "email")}${champ(c, "agent")}<td class="hint">${esc(roles(c).join(", "))}</td>${J.map(j => {
      const la = B.get(j.id).gens.includes(c), ind = j.date && S.indispos.some(i => i.comedien === c && i.date === j.date); if (la) n++;
      return `<td class="cjc${la && ind ? " ko" : ""}"${j.date && !la ? ` data-ind="${esc(c)}" data-date="${j.date}" data-on="${ind ? "" : 1}" title="${ind ? "Retirer l'indisponibilité" : "Noter une indisponibilité"}"` : ""}>${la ? "●" : ind ? "✕" : ""}</td>`; }).join("")}<td><b>${n}</b></td>
      <td>${x && !roles(c).length ? `<button class="x-del" data-delc="${x.id}" aria-label="Retirer de la liste" title="Retirer de la liste">×</button>` : ""}</td></tr>`; }).join("")
      || `<tr><td colspan="${J.length + 7}" class="hint">Aucun·e comédien·ne pour l'instant.</td></tr>`}</tbody></table></div>
    <button class="btn" id="cAdd" style="margin-top:12px">+ Ajouter un·e comédien·ne</button>`;
  const done = async r => { if (r) await app.refresh(); };
  C.onclick = async ev => {
    const t = ev.target.closest("[data-ind]"); if (t) return done(await basculerIndispo(t.dataset.ind, t.dataset.date, !!t.dataset.on));
    if (ev.target.dataset.delc) return done(await supprComedien(+ev.target.dataset.delc));
    if (ev.target.id === "cAdd") nouveauComedien(done);
  };
  C.onchange = async ev => {
    const t = ev.target; if (!t.dataset.c) return;
    const x = fiche(t.dataset.c), v = t.value.trim() || null;
    done(x ? await majComedien(x.id, { [t.dataset.f]: v }) : await creerComedien({ nom: t.dataset.c, [t.dataset.f]: v }));
  };
}
function nouveauComedien(done) {
  const dlg = $("dlg");
  dlg.innerHTML = `<form id="cf"><h2>Ajouter un·e comédien·ne</h2>
    <label class="lab" for="cN">Nom</label><input type="text" id="cN" style="width:100%" required>
    <label class="lab" for="cT">Téléphone</label><input type="tel" id="cT" style="width:100%">
    <label class="lab" for="cE">Email</label><input type="email" id="cE" style="width:100%">
    <label class="lab" for="cA">Agent</label><input type="text" id="cA" style="width:100%">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="cX">Annuler</button><button class="btn">Ajouter</button></div></form>`;
  dlg.showModal(); $("cN").focus();
  $("cX").onclick = () => dlg.close();
  $("cf").onsubmit = async ev => {
    ev.preventDefault(); const nom = $("cN").value.trim();
    if (nomsComediens().some(n => n.toLowerCase() === nom.toLowerCase())) return toast("Ce nom est déjà dans la liste", true);
    const r = await creerComedien({ nom, telephone: $("cT").value.trim() || null, email: $("cE").value.trim() || null, agent: $("cA").value.trim() || null });
    dlg.close(); done(r);
  };
}

// ---------- Liste des feuilles de service ----------
function vueListeFds(C, el) {
  const J = joursPDT();
  C.innerHTML = `<p class="hint">Une feuille de service par jour du plan de travail. Elle reprend les séquences, les comédien·nes et les besoins du dépouillement.</p>
    <div class="tiles">${J.map(j => { const b = bilanJour(j), docs = S.documents.filter(d => d.cle === "fds:" + j.id);
      return `<button class="tile" data-fds="${j.id}"><b>${esc(titreJour(j))}</b><span>${esc(j.lieu || "Lieu à fixer")}</span><span>${b.Q.length} séq. · ${minutage(b.duree) || "0'00\""} · ${b.gens.length} comédien·nes</span>
        <span class="chip ${docs.length ? "cA" : "c_"}">${docs.length ? "V" + docs.at(-1).numero + " enregistrée" : "Aucune version"}</span></button>`; }).join("") || `<p class="hint">Crée d'abord des jours dans le plan de travail.</p>`}</div>`;
  C.onclick = ev => { const t = ev.target.closest("[data-fds]"); if (t) { jourFds = +t.dataset.fds; planning(el); } };
}

// ---------- Équipe technique (contacts des FDS) ----------
function vueEquipe(C) {
  const L = S.equipeTech.slice().sort((a, b) => POSTES.indexOf(a.service) - POSTES.indexOf(b.service) || a.ordre - b.ordre || a.nom.localeCompare(b.nom));
  const opt = v => POSTES.map(p => `<option${p === v ? " selected" : ""}>${p}</option>`).join("");
  C.innerHTML = `<p class="hint">Les contacts qui apparaissent sur les feuilles de service. Visible par la prod uniquement.</p>
    <div class="tbl"><table class="doc"><thead><tr><th>Nom</th><th>Poste</th><th>Service</th><th>Téléphone</th><th>Email</th><th title="Même personne que dans Admin › Réals et intervenants">Fiche réal / intervenant</th><th></th></tr></thead><tbody>
    ${L.map(t => `<tr><td><input type="text" data-t="${t.id}" data-f="nom" value="${esc(t.nom)}"></td><td><input type="text" data-t="${t.id}" data-f="poste" value="${esc(t.poste)}"></td>
      <td><select data-t="${t.id}" data-f="service"><option value="">—</option>${opt(t.service)}</select></td><td><input type="tel" data-t="${t.id}" data-f="telephone" value="${esc(t.telephone || "")}"></td>
      <td><input type="email" data-t="${t.id}" data-f="email" value="${esc(t.email || "")}"></td>
      <td><select data-t="${t.id}" data-f="intervenant_id" aria-label="Fiche réal ou intervenant liée"><option value="">—</option>${S.intervenants.filter(i => i.id === t.intervenant_id || !S.equipeTech.some(x => x.intervenant_id === i.id)).map(i => `<option value="${i.id}"${i.id === t.intervenant_id ? " selected" : ""}>${esc(i.nom)}</option>`).join("")}</select></td><td><button class="x-del" data-del="${t.id}" aria-label="Retirer">×</button></td></tr>`).join("")}
    ${L.length ? "" : `<tr><td colspan="7" class="hint">Personne pour l'instant.</td></tr>`}</tbody></table></div>
    <button class="btn" id="tAdd" style="margin-top:12px">+ Ajouter une personne</button>`;
  const done = async r => { if (r) await app.refresh(); };
  $("tAdd").onclick = () => {
    const dlg = $("dlg");
    dlg.innerHTML = `<form id="tf"><h2>Ajouter à l'équipe</h2>
      <label class="lab" for="tN">Nom</label><input type="text" id="tN" style="width:100%" required>
      <label class="lab" for="tP">Poste</label><input type="text" id="tP" style="width:100%" required placeholder="Régisseur général">
      <label class="lab" for="tS">Service</label><select id="tS"><option value="">—</option>${opt("")}</select>
      <label class="lab" for="tT">Téléphone</label><input type="tel" id="tT" style="width:100%">
      <label class="lab" for="tE">Email</label><input type="email" id="tE" style="width:100%">
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="tX">Annuler</button><button class="btn">Ajouter</button></div></form>`;
    dlg.showModal(); $("tN").focus();
    $("tX").onclick = () => dlg.close();
    $("tf").onsubmit = async ev => { ev.preventDefault();
      const r = await creerTech({ nom: $("tN").value.trim(), poste: $("tP").value.trim(), service: $("tS").value || null, telephone: $("tT").value.trim() || null, email: $("tE").value.trim() || null, ordre: L.length });
      dlg.close(); done(r); };
  };
  C.onchange = async ev => { const t = ev.target; if (!t.dataset.t) return;
    const v = t.dataset.f === "intervenant_id" ? (+t.value || null) : t.value.trim() || null;
    // Lier une ligne à une fiche : la ligne prend le nom de la fiche, et les coordonnées remplies de part et d'autre se complètent.
    if (t.dataset.f === "intervenant_id" && v) { const i = S.intervenants.find(x => x.id === v), x = S.equipeTech.find(y => y.id === +t.dataset.t), c = S.contactsInterv.find(y => y.intervenant_id === v) || {};
      return done(await majTech(x.id, { intervenant_id: v, nom: i.nom, telephone: x.telephone || c.telephone || null, email: x.email || c.email || null })); }
    done(await majTech(+t.dataset.t, { [t.dataset.f]: v })); };
  C.onclick = async ev => { if (ev.target.dataset.del) done(await supprTech(+ev.target.dataset.del)); };
}
