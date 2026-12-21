import { S, role as monRole, isAdmin, isProd, majProfil, lierCompte, creerAuteur, renommerAuteur, creerIntervenant, majIntervenant, supprIntervenant,
  contactInterv, majContactInterv, techDe, intervDeAuteur, creerTechRetour, creerAuteurRetour, supprTech, majTech,
  demanderInvitation, majInvitation, envoyerInvitation, prevenirAdmins, supprimerCompte, profilNom, auteurNom } from "../store.js";
import { ROLE, INVIT, POSTES } from "../labels.js";
import { $, esc, fdt, toast } from "../ui.js";
import { app } from "../app.js";
import { blocCleIA, brancherCleIA } from "../assistant.js";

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

  el.innerHTML = `<header><h1>Admin<small>Qui a accès, avec quel profil. ${isAdmin() ? "Les admins gèrent tous les comptes." : "La prod gère les accès des auteur·es et de FTV ; les profils et les comptes prod / admin restent aux admins."}</small></h1></header>
    <div class="grid2" style="margin:24px 0">
      <section class="col"><h3>Inviter quelqu'un</h3>
        <p class="hint">La personne reçoit un mail, choisit son nom et son mot de passe, et arrive avec ce profil.${isAdmin() ? "" : " Pour un compte prod, la demande part aux admins par mail."}</p>
        ${formInvitation()}</section>
      ${listeInvitations()}</div>
    <div style="margin:0 0 24px">${blocCleIA()}</div>
    <div class="tbl eq" style="margin-bottom:16px"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Profil d'auteur·e</th><th>Accès</th></tr></thead>
      <tbody>${act.map(ligne).join("")}</tbody></table></div>
    ${att.length ? `<details class="desact" id="desact"${desactOuvert ? " open" : ""}><summary>Désactivés <b>${att.length}</b></summary>
      <p class="hint">Ces comptes ne peuvent plus se connecter.${isAdmin() ? " « Supprimer » efface le compte de la base ; ses notes et envois restent, sans son nom." : ""}</p>
      <div class="tbl eq"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Profil d'auteur·e</th><th>Actions</th></tr></thead>
      <tbody>${att.map(ligneDesact).join("")}</tbody></table></div></details>` : ""}
    <p class="hint">Un compte lié à un <b>profil d'auteur·e</b> retrouve ses textes dans « Mes scripts » et peut les modifier.${isAdmin() ? "" : " Seul un admin fait ce lien."}</p>
    <div style="margin:24px 0">
      <section class="col"><h3>Auteur·es<b>${S.auteurs.length}</b></h3>
        <p class="hint">On les attache aux textes depuis la fiche (plusieurs par texte si besoin).</p>
        <ul class="hist auteurs">${S.auteurs.map(a => `<li class="row" style="gap:8px"><input type="text" value="${esc(a.nom)}" data-aut="${a.id}" aria-label="Nom de l'auteur·e" style="flex:1 1 160px;min-height:36px">
          <span class="hint">${a.profil_id ? "compte : " + esc(profilNom(a.profil_id) || "lié") : "pas de compte"} · ${S.liens.filter(l => l.auteur_id === a.id).length} texte(s)${intervDeAuteur(a.id) ? ` · <b>aussi ${esc(FONCTIONS[intervDeAuteur(a.id).fonction]?.toLowerCase() || "intervenant·e")}</b>` : ""}</span></li>`).join("")}</ul>
        <form class="row" id="fAu"><input type="text" id="aN" placeholder="Prénom Nom" required style="flex:1"><button class="btn ghost">Ajouter</button></form></section>
</div>
    ${sectionPersonnes()}`;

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
  brancherPersonnes(el, done);
  brancherForm(el, done);
  brancherCleIA(el);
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

// ---------- Réals et intervenants : une fiche par personne, liée à son profil d'auteur·e et à l'équipe technique ----------
const FONCTIONS = { realisation: "Réalisation", image: "Image", son: "Son", comedien: "Comédien·ne", montage: "Montage", regie: "Régie", autre: "Autre" };
const POSTE_DE = { realisation: ["Réalisateur·rice", "MISE EN SCÈNE"], image: ["Chef·fe opérateur·rice", "IMAGE"], son: ["Ingé son", "SON"], regie: ["Régisseur·se", "RÉGIE"], montage: ["Monteur·se", "PROD"], comedien: ["Comédien·ne", null], autre: ["", null] };
const egal = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

function sectionPersonnes() {
  const L = S.intervenants.slice().sort((a, b) => Object.keys(FONCTIONS).indexOf(a.fonction) - Object.keys(FONCTIONS).indexOf(b.fonction) || a.nom.localeCompare(b.nom));
  const optF = v => Object.entries(FONCTIONS).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join("");
  const optA = i => {
    const libres = S.auteurs.filter(a => !intervDeAuteur(a.id) || a.id === i.auteur_id);
    return `<option value="">—</option>${libres.map(a => `<option value="${a.id}"${a.id === i.auteur_id ? " selected" : ""}>${esc(a.nom)}</option>`).join("")}${S.auteurs.some(a => egal(a.nom, i.nom)) ? "" : `<option value="nouveau">+ Créer « ${esc(i.nom)} »</option>`}`;
  };
  const ligne = i => { const c = contactInterv(i.id), t = techDe(i.id);
    return `<tr><td><input type="text" data-i="${i.id}" data-f="nom" value="${esc(i.nom)}" aria-label="Nom"></td>
      <td><select data-i="${i.id}" data-f="fonction" aria-label="Fonction">${optF(i.fonction)}</select></td>
      <td><input type="tel" data-ic="${i.id}" data-f="telephone" value="${esc(c.telephone || "")}" aria-label="Téléphone"></td>
      <td><input type="email" data-ic="${i.id}" data-f="email" value="${esc(c.email || "")}" aria-label="Email"></td>
      <td><select data-ia="${i.id}" aria-label="Profil d'auteur·e">${optA(i)}</select></td>
      <td class="centre"><label class="case" title="${t ? esc(t.poste) + " · " + esc(t.service || "") : "Ajouter à la liste équipe (feuilles de service)"}"><input type="checkbox" data-it="${i.id}"${t ? " checked" : ""}></label></td>
      <td><button class="x-del" data-idel="${i.id}" aria-label="Retirer ${esc(i.nom)}">×</button></td></tr>`; };
  return `<section class="col" style="margin:0 0 48px" id="pers"><h3>Réals et intervenants<b>${S.intervenants.length}</b></h3>
    <p class="hint">Une seule fiche par personne : si elle écrit, réalise et/ou fait partie de l'équipe, lie-la à son profil d'auteur·e et coche « Équipe ». Le nom, le téléphone et l'email se mettent à jour partout. Coordonnées visibles par la prod uniquement.</p>
    <div class="tbl"><table class="doc pers"><thead><tr><th>Nom</th><th>Fonction</th><th>Téléphone</th><th>Email</th><th>Aussi auteur·e</th><th>Équipe tech</th><th></th></tr></thead>
      <tbody>${L.map(ligne).join("") || `<tr><td colspan="7" class="hint">Personne pour l'instant.</td></tr>`}</tbody></table></div>
    <button class="btn" id="iAdd" style="margin-top:12px">+ Ajouter une personne</button></section>`;
}

function brancherPersonnes(el, done) {
  const P = el.querySelector("#pers"); if (!P) return;
  P.addEventListener("change", async ev => {
    const t = ev.target, id = +(t.dataset.i || t.dataset.ic || t.dataset.ia || t.dataset.it);
    if (!id) return;
    ev.stopPropagation();
    const i = S.intervenants.find(x => x.id === id);
    if (t.dataset.i) return t.value.trim() && done(await majIntervenant(id, { [t.dataset.f]: t.value.trim() }));
    if (t.dataset.ic) return done(await majContactInterv(id, { [t.dataset.f]: t.value.trim() || null }));
    if (t.dataset.ia) {
      if (t.value === "nouveau") { const a = await creerAuteurRetour(i.nom); return done(a && await majIntervenant(id, { auteur_id: a.id })); }
      return done(await majIntervenant(id, { auteur_id: +t.value || null }));
    }
    if (t.dataset.it) {
      const tech = techDe(id);
      if (!t.checked) { if (tech && confirm(`Retirer ${i.nom} de la liste équipe (feuilles de service) ?`)) return done(await supprTech(tech.id)); t.checked = !!tech; return; }
      const c = contactInterv(id), [poste, service] = POSTE_DE[i.fonction] || ["", null];
      return done(await creerTechRetour({ nom: i.nom, poste: poste || FONCTIONS[i.fonction] || "", service, telephone: c.telephone || null, email: c.email || null, intervenant_id: id, ordre: S.equipeTech.length }));
    }
  });
  P.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.idel) { const i = S.intervenants.find(x => x.id === +b.dataset.idel);
      if (confirm(`Retirer ${i.nom} des réals et intervenants ?${techDe(i.id) ? " Sa ligne dans l'équipe technique est gardée." : ""}${i.auteur_id ? " Son profil d'auteur·e est gardé." : ""}`)) done(await supprIntervenant(i.id)); }
    if (b.id === "iAdd") nouvellePersonne(done);
  });
}

// Ajout : si le nom existe déjà comme auteur·e ou dans l'équipe, la fiche est liée au lieu d'être recréée.
function nouvellePersonne(done) {
  const d = $("dlg"), noms = [...new Set([...S.auteurs.map(a => a.nom), ...S.equipeTech.filter(t => !t.intervenant_id).map(t => t.nom)])];
  d.innerHTML = `<form id="pf"><h2>Ajouter un réal ou un intervenant</h2>
    <label class="lab" for="pN">Nom</label><input type="text" id="pN" list="pNl" style="width:100%" required autocomplete="off" placeholder="Prénom Nom">
    <datalist id="pNl">${noms.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <p class="hint" id="pLien"></p>
    <label class="lab" for="pF">Fonction</label><select id="pF">${Object.entries(FONCTIONS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
    <div class="grid2" style="gap:12px"><div><label class="lab" for="pT">Téléphone</label><input type="tel" id="pT" style="width:100%"></div>
      <div><label class="lab" for="pE">Email</label><input type="email" id="pE" style="width:100%"></div></div>
    <label class="case" style="margin-top:12px"><input type="checkbox" id="pEq"> Aussi dans la liste équipe (feuilles de service)</label>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" id="pX">Annuler</button><button class="btn">Ajouter</button></div></form>`;
  d.showModal(); $("pN").focus();
  const trouve = () => { const n = $("pN").value; return { a: S.auteurs.find(x => egal(x.nom, n) && !intervDeAuteur(x.id)), t: S.equipeTech.find(x => egal(x.nom, n) && !x.intervenant_id) }; };
  $("pN").oninput = () => { const { a, t } = trouve();
    $("pLien").textContent = [a && "sera lié·e à son profil d'auteur·e", t && `sera lié·e à sa ligne d'équipe (${t.poste})`].filter(Boolean).join(" · ");
    if (t) { $("pEq").checked = true; $("pEq").disabled = true; if (!$("pT").value) $("pT").value = t.telephone || ""; if (!$("pE").value) $("pE").value = t.email || ""; } else $("pEq").disabled = false; };
  $("pX").onclick = () => d.close();
  $("pf").onsubmit = async ev => {
    ev.preventDefault(); ev.submitter && (ev.submitter.disabled = true);
    const { a, t } = trouve(), nom = $("pN").value.trim(), fonction = $("pF").value, tel = $("pT").value.trim() || null, email = $("pE").value.trim() || null;
    const i = await creerIntervenant({ nom: a?.nom || nom, fonction, auteur_id: a?.id || null });
    if (!i) { ev.submitter && (ev.submitter.disabled = false); return; }
    if (tel || email) await majContactInterv(i.id, { telephone: tel, email });
    if (t) await majTech(t.id, { intervenant_id: i.id, telephone: tel ?? t.telephone, email: email ?? t.email });
    else if ($("pEq").checked) { const [poste, service] = POSTE_DE[fonction] || ["", null];
      await creerTechRetour({ nom: i.nom, poste: poste || FONCTIONS[fonction], service, telephone: tel, email, intervenant_id: i.id, ordre: S.equipeTech.length }); }
    d.close(); done(true);
  };
}
