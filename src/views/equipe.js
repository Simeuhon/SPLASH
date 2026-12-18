import { S, role as monRole, isAdmin, isProd, majProfil, lierCompte, creerAuteur, renommerAuteur, creerIntervenant,
  demanderInvitation, majInvitation, envoyerInvitation, prevenirAdmins, supprimerCompte, profilNom, auteurNom } from "../store.js";
import { ROLE, INVIT } from "../labels.js";
import { $, esc, fdt, toast } from "../ui.js";
import { app } from "../app.js";

const EN_COURS = ["demandee", "envoyee"];
let desactOuvert = false;  // section « Désactivés » repliée par défaut

// Admin : envoie toutes les invitations. Prod : envoie celles des auteur·es et de FTV.
// Le reste devient une demande, et les admins reçoivent un mail.
const peutEnvoyer = r => isAdmin() || (isProd() && ["auteur", "ftv"].includes(r));

export function formInvitation() {
  // admin et prod : auteur·e, FTV, prod ; auteur·e : auteur·e ; FTV : FTV.
  const permis = isProd() ? ["auteur", "ftv", "prod"] : [monRole()];
  const roles = Object.entries(ROLE).filter(([k]) => permis.includes(k));
  const libres = S.auteurs.filter(a => !a.profil_id);
  return `<form id="fInv">
      <label class="lab" for="ivE">Email</label><input type="email" id="ivE" required style="width:100%">
      <label class="lab" for="ivN">Prénom et nom <span class="hint">(facultatif)</span></label><input type="text" id="ivN" style="width:100%">
      <div class="row">
        <div style="flex:1 1 140px"><label class="lab" for="ivR">Profil</label><select id="ivR" style="width:100%">${roles.map(([k, t]) => `<option value="${k}"${k === "auteur" ? " selected" : ""}>${t}</option>`).join("")}</select></div>
        ${isAdmin() ? `<div style="flex:1 1 160px"><label class="lab" for="ivA">Profil d'auteur·e</label><select id="ivA" style="width:100%"><option value="">Aucun</option>${libres.map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select></div>` : ""}
      </div>
      ${isAdmin() ? "" : `<label class="lab" for="ivM">Précisions pour les admins <span class="hint">(facultatif)</span></label><input type="text" id="ivM" style="width:100%">`}
      <div class="row" style="margin-top:12px"><button class="btn" id="ivB">${peutEnvoyer("auteur") ? "Envoyer l'invitation" : "Demander"}</button></div>
    </form>`;
}

// Branche le formulaire (page Équipe ou fenêtre « Demander une invitation »).
export function brancherForm(racine, apres) {
  const q = s => racine.querySelector(s);
  q("#ivR").onchange = () => { q("#ivB").textContent = peutEnvoyer(q("#ivR").value) ? "Envoyer l'invitation" : "Demander aux admins"; };
  q("#fInv").onsubmit = async ev => {
    ev.preventDefault();
    const email = q("#ivE").value.trim().toLowerCase(), role = q("#ivR").value;
    if (S.invitations.some(i => EN_COURS.includes(i.statut) && i.email.toLowerCase() === email)) return toast("Une invitation est déjà en cours pour cet email.", true);
    if (S.profils.some(p => p.actif && (p.email || "").toLowerCase() === email)) return toast("Cette personne a déjà un compte actif.", true);
    const b = ev.submitter; b.disabled = true;
    const inv = await demanderInvitation({ email, nom: q("#ivN").value.trim() || null, role,
      auteur_id: q("#ivA")?.value ? +q("#ivA").value : null, message: q("#ivM")?.value.trim() || null });
    if (inv) await (peutEnvoyer(role) ? envoyerInvitation(inv.id) : prevenirAdmins(inv.id));
    b.disabled = false;
    apres(inv);
  };
}

function listeInvitations() {
  const L = S.invitations;
  const cours = L.filter(i => EN_COURS.includes(i.statut)), faites = L.filter(i => !EN_COURS.includes(i.statut)).slice(-10).reverse();
  const ligne = i => `<li><b style="color:var(--ink)">${esc(i.nom || i.email)}</b>${i.nom ? ` · ${esc(i.email)}` : ""} · ${ROLE[i.role] || i.role}${i.auteur_id ? ` · ${esc(auteurNom(i.auteur_id))}` : ""}
      <br><span class="hint">${INVIT[i.statut]}${i.statut === "envoyee" && i.envoyee_le ? " le " + fdt(i.envoyee_le) : ""} · demandée par ${esc(profilNom(i.demande_par) || "—")} le ${fdt(i.demande_le)}${i.message ? ` · « ${esc(i.message)} »` : ""}</span>
      ${peutEnvoyer(i.role) && EN_COURS.includes(i.statut) ? `<div class="row" style="margin-top:6px">
        <button class="btn mini" data-env="${i.id}">${i.statut === "demandee" ? "Envoyer" : "Renvoyer"}</button>
        <button class="btn ghost mini" data-fin="${i.id}" data-v="${i.statut === "demandee" ? "refusee" : "annulee"}">${i.statut === "demandee" ? "Refuser" : "Annuler"}</button></div>` : ""}</li>`;
  return `<section class="col"><h3>Invitations en cours<b>${cours.length}</b></h3>
    <ul class="hist">${cours.map(ligne).join("") || "<li>Aucune.</li>"}</ul>
    ${faites.length ? `<span class="lab">Dernières traitées</span><ul class="hist">${faites.map(ligne).join("")}</ul>` : ""}</section>`;
}

export function equipe(el) {
  const done = async r => { if (r) await app.refresh(); };
  if (!isProd()) { el.innerHTML = ""; return; }  // page réservée à la prod et aux admins

  const att = S.profils.filter(p => !p.actif), act = S.profils.filter(p => p.actif);
  const aut = p => S.auteurs.find(a => a.profil_id === p.id);
  const gereAcces = p => isAdmin() || ["auteur", "ftv"].includes(p.role || "auteur");
  const ligneDesact = p => `<tr><td><b>${esc(p.nom)}</b><br><span class="hint">${esc(p.email || "")}</span></td><td>${esc(ROLE[p.role] || p.role || "—")}</td><td>${esc(aut(p)?.nom || "—")}</td>
    <td><div class="row" style="gap:6px">${p.protege ? `<span class="hint">Protégé</span>` : gereAcces(p) ? `<button class="btn mini" data-actif="${p.id}" data-v="1">Réactiver</button>` : `<span class="hint">Réactivation par un admin</span>`}
      ${isAdmin() && !p.protege ? `<button class="btn red mini" data-suppr="${p.id}">Supprimer</button>` : ""}</div></td></tr>`;
  const ligne = p => `<tr><td><input type="text" value="${esc(p.nom)}" data-nom="${p.id}" aria-label="Nom"><br><span class="hint">${esc(p.email || "")}</span></td>
    <td>${isAdmin() && !p.protege ? `<select data-role="${p.id}" aria-label="Profil">${Object.entries(ROLE).map(([k, t]) => `<option value="${k}"${k === p.role ? " selected" : ""}>${t}</option>`).join("")}</select>` : esc(ROLE[p.role] || p.role) + (p.protege ? ` <span class="hint" title="Profil et accès verrouillés">🔒</span>` : "")}</td>
    <td>${isAdmin() ? `<select data-lier="${p.id}" aria-label="Profil d'auteur·e" style="max-width:14em"><option value="">Aucun</option>${S.auteurs.filter(a => !a.profil_id || a.profil_id === p.id).map(a => `<option value="${a.id}"${a.profil_id === p.id ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}</select>`
      : esc(aut(p)?.nom || "—")}</td>
    <td>${p.id === S.me.id ? `<span class="hint">toi</span>` : p.protege ? `<span class="hint">Protégé</span>` : isAdmin() || ["auteur", "ftv"].includes(p.role || "auteur") ? `<button class="btn ${p.actif ? "ghost" : ""} mini" data-actif="${p.id}" data-v="${p.actif ? "" : "1"}">${p.actif ? "Désactiver" : "Activer"}</button>` : `<span class="hint">${p.actif ? "Actif" : "Inactif"}</span>`}</td></tr>`;

  el.innerHTML = `<header><h1>Équipe<small>Qui a accès, avec quel profil. ${isAdmin() ? "Les admins gèrent tous les comptes." : "La prod gère les accès des auteur·es et de FTV ; les profils et les comptes prod / admin restent aux admins."}</small></h1></header>
    <div class="grid2" style="margin:24px 0">
      <section class="col"><h3>Inviter quelqu'un</h3>
        <p class="hint">La personne reçoit un mail, choisit son nom et son mot de passe, et arrive avec ce profil.${isAdmin() ? "" : " Pour un compte prod, la demande part aux admins par mail."}</p>
        ${formInvitation()}</section>
      ${listeInvitations()}</div>
    <div class="tbl eq" style="margin-bottom:16px"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Profil d'auteur·e</th><th>Accès</th></tr></thead>
      <tbody>${act.map(ligne).join("")}</tbody></table></div>
    ${att.length ? `<details class="desact" id="desact"${desactOuvert ? " open" : ""}><summary>Désactivés <b>${att.length}</b></summary>
      <p class="hint">Ces comptes ne peuvent plus se connecter.${isAdmin() ? " « Supprimer » efface le compte de la base ; ses notes et envois restent, sans son nom." : ""}</p>
      <div class="tbl eq"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Profil d'auteur·e</th><th>Actions</th></tr></thead>
      <tbody>${att.map(ligneDesact).join("")}</tbody></table></div></details>` : ""}
    <p class="hint">Un compte lié à un <b>profil d'auteur·e</b> retrouve ses textes dans « Mes scripts » et peut les modifier.${isAdmin() ? "" : " Seul un admin fait ce lien."}</p>
    <div class="grid2" style="margin:24px 0 48px">
      <section class="col"><h3>Auteur·es<b>${S.auteurs.length}</b></h3>
        <p class="hint">On les attache aux textes depuis la fiche (plusieurs par texte si besoin).</p>
        <ul class="hist">${S.auteurs.map(a => `<li class="row" style="gap:8px"><input type="text" value="${esc(a.nom)}" data-aut="${a.id}" aria-label="Nom de l'auteur·e" style="flex:1 1 160px;min-height:36px">
          <span class="hint">${a.profil_id ? "compte : " + esc(profilNom(a.profil_id) || "lié") : "pas de compte"} · ${S.liens.filter(l => l.auteur_id === a.id).length} texte(s)</span></li>`).join("")}</ul>
        <form class="row" id="fAu"><input type="text" id="aN" placeholder="Prénom Nom" required style="flex:1"><button class="btn ghost">Ajouter</button></form></section>
      <section class="col"><h3>Réals et intervenants<b>${S.intervenants.length}</b></h3>
        <ul class="hist">${S.intervenants.map(i => `<li><b style="color:var(--ink)">${esc(i.nom)}</b> · ${esc(i.fonction)}${i.contact ? " · " + esc(i.contact) : ""}</li>`).join("") || "<li>Personne pour l'instant.</li>"}</ul>
        <form class="row" id="fIn"><input type="text" id="iN" placeholder="Nom" required style="flex:1 1 140px">
          <select id="iF" aria-label="Fonction"><option value="realisation">Réalisation</option><option value="image">Image</option><option value="son">Son</option><option value="comedien">Comédien·ne</option><option value="montage">Montage</option><option value="regie">Régie</option><option value="autre">Autre</option></select>
          <input type="text" id="iC" placeholder="Contact" style="flex:1 1 140px"><button class="btn ghost">Ajouter</button></form></section></div>`;

  el.onchange = async ev => {
    const t = ev.target;
    if (t.dataset.nom) return done(await majProfil(t.dataset.nom, { nom: t.value.trim() }));
    if (t.dataset.role) return done(await majProfil(t.dataset.role, { role: t.value }));
    if (t.dataset.aut) return t.value.trim() && done(await renommerAuteur(+t.dataset.aut, t.value.trim()));
    if (t.dataset.lier !== undefined) {
      const avant = S.auteurs.find(a => a.profil_id === t.dataset.lier);
      if (avant && !(await lierCompte(avant.id, null))) return done(true);
      return done(t.value ? await lierCompte(+t.value, t.dataset.lier) : true);
    }
  };
  el.querySelector("#fAu").onsubmit = async ev => { ev.preventDefault(); done(await creerAuteur(el.querySelector("#aN").value.trim())); };
  el.querySelector("#fIn").onsubmit = async ev => {
    ev.preventDefault();
    done(await creerIntervenant({ nom: el.querySelector("#iN").value.trim(), fonction: el.querySelector("#iF").value, contact: el.querySelector("#iC").value.trim() || null }));
  };
  brancherForm(el, done);
  const det = el.querySelector("#desact"); if (det) det.ontoggle = () => { desactOuvert = det.open; };
  el.onclick = async ev => {
    const t = ev.target.closest("button");
    if (!t) return;
    if (t.dataset.env) { t.disabled = true; await envoyerInvitation(+t.dataset.env); return done(true); }
    if (t.dataset.fin) return done(await majInvitation(+t.dataset.fin, { statut: t.dataset.v, traite_par: S.me.id }, INVIT[t.dataset.v]));
    if (t.dataset.actif) return done(await majProfil(t.dataset.actif, { actif: !!t.dataset.v }, t.dataset.v ? "Compte réactivé" : "Compte désactivé"));
    if (t.dataset.suppr) return confirmerSuppression(S.profils.find(p => p.id === t.dataset.suppr), done);
  };
}

function confirmerSuppression(p, done) {
  if (!p) return;
  const d = $("dlg");
  d.innerHTML = `<form id="cf"><h2>Supprimer ce compte ?</h2>
    <p><b>${esc(p.nom)}</b> · ${esc(p.email || "")}</p>
    <p class="hint">C'est définitif : le compte est effacé de la base et la personne ne pourra plus se connecter. Ses notes, envois et l'historique restent, sans son nom. Pour revenir, il faudra une nouvelle invitation.</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="cC">Annuler</button><button class="btn red" id="cO">Supprimer définitivement</button></div></form>`;
  d.showModal();
  $("cC").onclick = () => d.close();
  $("cf").onsubmit = async ev => { ev.preventDefault(); $("cO").disabled = true; const r = await supprimerCompte(p.id); d.close(); done(r); };
}

// Fenêtre « Demander une invitation » pour les auteur·es et FTV (barre du haut).
export function fenetreInvitation() {
  const d = $("dlg");
  d.innerHTML = `<div><h2>Demander une invitation</h2><p class="hint">Les admins reçoivent ta demande par mail et envoient l'invitation.</p>${formInvitation()}
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button type="button" class="btn ghost" id="ivX">Fermer</button></div></div>`;
  d.showModal();
  $("ivX").onclick = () => d.close();
  brancherForm(d, async inv => { if (inv) { d.close(); await app.refresh(); } });
}
