import { S, isAdmin, isProd, majProfil, lierSignature, delierSignature, creerAuteur, creerIntervenant,
  demanderInvitation, majInvitation, envoyerInvitation, profilNom, auteurNom } from "../store.js";
import { ROLE, INVIT } from "../labels.js";
import { esc, fdt, toast } from "../ui.js";
import { app } from "../app.js";

const EN_COURS = ["demandee", "envoyee"];

// Formulaire d'invitation : l'admin envoie directement, les autres demandent.
function formInvitation() {
  const roles = Object.entries(ROLE).filter(([k]) => isAdmin() || k !== "admin");
  return `<section class="col"><h3>${isAdmin() ? "Inviter quelqu'un" : "Demander une invitation"}</h3>
    <p class="hint">${isAdmin() ? "La personne reçoit un mail, choisit son nom et son mot de passe, et arrive avec ce profil."
      : "Ta demande part chez les admins : ce sont eux qui envoient l'invitation."}</p>
    <form id="fInv">
      <label class="lab" for="ivE">Email</label><input type="email" id="ivE" required style="width:100%">
      <label class="lab" for="ivN">Prénom et nom <span class="hint">(facultatif)</span></label><input type="text" id="ivN" style="width:100%">
      <div class="row">
        <div style="flex:1 1 140px"><label class="lab" for="ivR">Profil</label><select id="ivR" style="width:100%">${roles.map(([k, t]) => `<option value="${k}"${k === "auteur" ? " selected" : ""}>${t}</option>`).join("")}</select></div>
        <div style="flex:1 1 160px"><label class="lab" for="ivA">Signature d'auteur·e</label><select id="ivA" style="width:100%"><option value="">Aucune</option>${S.auteurs.map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select></div>
      </div>
      ${isAdmin() ? "" : `<label class="lab" for="ivM">Précisions pour les admins <span class="hint">(facultatif)</span></label><input type="text" id="ivM" style="width:100%">`}
      <div class="row" style="margin-top:12px"><button class="btn">${isAdmin() ? "Envoyer l'invitation" : "Demander"}</button></div>
    </form></section>`;
}

function listeInvitations() {
  const L = S.invitations.filter(i => isProd() || i.demande_par === S.me.id);
  const cours = L.filter(i => EN_COURS.includes(i.statut)), faites = L.filter(i => !EN_COURS.includes(i.statut)).slice(-10).reverse();
  const ligne = i => `<li><b style="color:var(--ink)">${esc(i.nom || i.email)}</b>${i.nom ? ` · ${esc(i.email)}` : ""} · ${ROLE[i.role] || i.role}${i.auteur_id ? ` · ${esc(auteurNom(i.auteur_id))}` : ""}
      <br><span class="hint">${INVIT[i.statut]}${i.statut === "envoyee" && i.envoyee_le ? " le " + fdt(i.envoyee_le) : ""} · demandée par ${esc(profilNom(i.demande_par) || "—")} le ${fdt(i.demande_le)}${i.message ? ` · « ${esc(i.message)} »` : ""}</span>
      ${isAdmin() && EN_COURS.includes(i.statut) ? `<div class="row" style="margin-top:6px">
        <button class="btn mini" data-env="${i.id}">${i.statut === "demandee" ? "Envoyer" : "Renvoyer"}</button>
        <button class="btn ghost mini" data-fin="${i.id}" data-v="${i.statut === "demandee" ? "refusee" : "annulee"}">${i.statut === "demandee" ? "Refuser" : "Annuler"}</button></div>` : ""}</li>`;
  return `<section class="col"><h3>Invitations en cours<b>${cours.length}</b></h3>
    <ul class="hist">${cours.map(ligne).join("") || "<li>Aucune.</li>"}</ul>
    ${faites.length ? `<span class="lab">Dernières traitées</span><ul class="hist">${faites.map(ligne).join("")}</ul>` : ""}</section>`;
}

export function equipe(el) {
  const done = async r => { if (r) await app.refresh(); };

  // Auteur·e et FTV : seulement les demandes d'invitation.
  if (!isProd()) {
    el.innerHTML = `<header><h1>Inviter<small>Quelqu'un doit avoir accès à Splash ? Fais la demande, un admin l'envoie.</small></h1></header>
      <div class="grid2" style="margin:24px 0 48px">${formInvitation()}${listeInvitations()}</div>`;
    el.onchange = null;
    return brancherInvitation(el, done);
  }

  const att = S.profils.filter(p => !p.actif), act = S.profils.filter(p => p.actif);
  const sig = p => S.membres.filter(m => m.profil_id === p.id).map(m => S.auteurs.find(a => a.id === m.auteur_id)).filter(Boolean);
  const ligne = p => `<tr><td><input type="text" value="${esc(p.nom)}" data-nom="${p.id}" aria-label="Nom"><br><span class="hint">${esc(p.email || "")}</span></td>
    <td>${isAdmin() && !p.protege ? `<select data-role="${p.id}" aria-label="Profil">${Object.entries(ROLE).map(([k, t]) => `<option value="${k}"${k === p.role ? " selected" : ""}>${t}</option>`).join("")}</select>` : esc(ROLE[p.role] || p.role) + (p.protege ? ` <span class="hint" title="Profil et accès verrouillés">🔒</span>` : "")}</td>
    <td>${sig(p).map(a => `<span class="tagx">${esc(a.nom)}<button class="x-del" data-unl="${a.id}" data-p="${p.id}" aria-label="Retirer">×</button></span>`).join("")}
      <select data-lier="${p.id}" aria-label="Lier une signature" style="max-width:12em"><option value="">+ signature…</option>${S.auteurs.filter(a => !sig(p).includes(a)).map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select></td>
    <td>${p.id === S.me.id ? `<span class="hint">toi</span>` : p.protege ? `<span class="hint">Protégé</span>` : isAdmin() ? `<button class="btn ${p.actif ? "ghost" : ""} mini" data-actif="${p.id}" data-v="${p.actif ? "" : "1"}">${p.actif ? "Désactiver" : "Activer"}</button>` : `<span class="hint">${p.actif ? "Actif" : "Inactif"}</span>`}</td></tr>`;

  el.innerHTML = `<header><h1>Équipe<small>Qui a accès, avec quel profil. ${isAdmin() ? "Les admins invitent et gèrent les accès." : "Les profils et les accès sont gérés par les admins."}</small></h1></header>
    <div class="grid2" style="margin:24px 0">${formInvitation()}${listeInvitations()}</div>
    ${att.length ? `<h2 style="color:var(--brick)">Comptes inactifs (${att.length})</h2>` : ""}
    <div class="tbl eq" style="margin-bottom:24px"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Signatures d'auteur·e</th><th>Accès</th></tr></thead>
      <tbody>${[...att, ...act].map(ligne).join("")}</tbody></table></div>
    <p class="hint">Une <b>signature</b> est le nom qui signe les textes (« Babor / Emma »). Lier un compte à une signature lui donne accès à ces textes.</p>
    <div class="grid2" style="margin:24px 0 48px">
      <section class="col"><h3>Signatures<b>${S.auteurs.length}</b></h3>
        <div>${S.auteurs.map(a => `<span class="tagx" style="padding-right:8px">${esc(a.nom)}</span>`).join("")}</div>
        <form class="row" id="fAu"><input type="text" id="aN" placeholder="Nouvelle signature" required style="flex:1"><button class="btn ghost">Ajouter</button></form></section>
      <section class="col"><h3>Réals et intervenants<b>${S.intervenants.length}</b></h3>
        <ul class="hist">${S.intervenants.map(i => `<li><b style="color:var(--ink)">${esc(i.nom)}</b> · ${esc(i.fonction)}${i.contact ? " · " + esc(i.contact) : ""}</li>`).join("") || "<li>Personne pour l'instant.</li>"}</ul>
        <form class="row" id="fIn"><input type="text" id="iN" placeholder="Nom" required style="flex:1 1 140px">
          <select id="iF" aria-label="Fonction"><option value="realisation">Réalisation</option><option value="image">Image</option><option value="son">Son</option><option value="comedien">Comédien·ne</option><option value="regie">Régie</option><option value="autre">Autre</option></select>
          <input type="text" id="iC" placeholder="Contact" style="flex:1 1 140px"><button class="btn ghost">Ajouter</button></form></section></div>`;

  el.onchange = async ev => {
    const t = ev.target;
    if (t.dataset.nom) return done(await majProfil(t.dataset.nom, { nom: t.value.trim() }));
    if (t.dataset.role) return done(await majProfil(t.dataset.role, { role: t.value }));
    if (t.dataset.lier && t.value) return done(await lierSignature(+t.value, t.dataset.lier));
  };
  el.querySelector("#fAu").onsubmit = async ev => { ev.preventDefault(); done(await creerAuteur(el.querySelector("#aN").value.trim())); };
  el.querySelector("#fIn").onsubmit = async ev => {
    ev.preventDefault();
    done(await creerIntervenant({ nom: el.querySelector("#iN").value.trim(), fonction: el.querySelector("#iF").value, contact: el.querySelector("#iC").value.trim() || null }));
  };
  brancherInvitation(el, done, async t => {
    if (t.dataset.actif) return done(await majProfil(t.dataset.actif, { actif: !!t.dataset.v }));
    if (t.dataset.unl) return done(await delierSignature(+t.dataset.unl, t.dataset.p));
  });
}

function brancherInvitation(el, done, autresClics) {
  const q = s => el.querySelector(s);
  q("#fInv").onsubmit = async ev => {
    ev.preventDefault();
    const email = q("#ivE").value.trim().toLowerCase();
    if (S.invitations.some(i => EN_COURS.includes(i.statut) && i.email.toLowerCase() === email)) return toast("Une invitation est déjà en cours pour cet email.", true);
    if (S.profils.some(p => p.actif && (p.email || "").toLowerCase() === email)) return toast("Cette personne a déjà un compte actif.", true);
    const b = ev.submitter; b.disabled = true;
    const inv = await demanderInvitation({ email, nom: q("#ivN").value.trim() || null, role: q("#ivR").value,
      auteur_id: q("#ivA").value ? +q("#ivA").value : null, message: q("#ivM")?.value.trim() || null });
    if (inv && isAdmin()) await envoyerInvitation(inv.id);
    b.disabled = false;
    done(inv);
  };
  el.onclick = async ev => {
    const t = ev.target.closest("button");
    if (!t) return;
    if (t.dataset.env) { t.disabled = true; await envoyerInvitation(+t.dataset.env); return done(true); }
    if (t.dataset.fin) return done(await majInvitation(+t.dataset.fin, { statut: t.dataset.v, traite_par: S.me.id }, INVIT[t.dataset.v]));
    if (autresClics) return autresClics(t);
  };
}
