import { S, majProfil, lierSignature, delierSignature, creerAuteur, creerIntervenant } from "../store.js";
import { ROLE } from "../labels.js";
import { esc } from "../ui.js";
import { app } from "../app.js";

export function equipe(el) {
  const att = S.profils.filter(p => !p.actif), act = S.profils.filter(p => p.actif);
  const sig = p => S.membres.filter(m => m.profil_id === p.id).map(m => S.auteurs.find(a => a.id === m.auteur_id)).filter(Boolean);
  const ligne = p => `<tr><td><input type="text" value="${esc(p.nom)}" data-nom="${p.id}" aria-label="Nom"><br><span class="hint">${esc(p.email || "")}</span></td>
    <td><select data-role="${p.id}" aria-label="Rôle">${Object.entries(ROLE).map(([k, t]) => `<option value="${k}"${k === p.role ? " selected" : ""}>${t}</option>`).join("")}</select></td>
    <td>${sig(p).map(a => `<span class="tagx">${esc(a.nom)}<button class="x-del" data-unl="${a.id}" data-p="${p.id}" aria-label="Retirer">×</button></span>`).join("")}
      <select data-lier="${p.id}" aria-label="Lier une signature" style="max-width:12em"><option value="">+ signature…</option>${S.auteurs.filter(a => !sig(p).includes(a)).map(a => `<option value="${a.id}">${esc(a.nom)}</option>`).join("")}</select></td>
    <td>${p.id === S.me.id ? `<span class="hint">toi</span>` : `<button class="btn ${p.actif ? "ghost" : ""} mini" data-actif="${p.id}" data-v="${p.actif ? "" : "1"}">${p.actif ? "Désactiver" : "Activer"}</button>`}</td></tr>`;

  el.innerHTML = `<header><h1>Équipe<small>Qui a accès, avec quel profil. Les nouveaux comptes arrivent ici, inactifs, après leur première connexion.</small></h1></header>
    ${att.length ? `<h2 style="color:var(--brick)">En attente d'activation (${att.length})</h2>` : ""}
    <div class="tbl eq" style="margin-bottom:24px"><table class="stack"><thead><tr><th>Personne</th><th>Profil</th><th>Signatures d'auteur·e</th><th>Accès</th></tr></thead>
      <tbody>${[...att, ...act].map(ligne).join("")}</tbody></table></div>
    <p class="hint">Une <b>signature</b> est le nom qui signe les textes (« Babor / Emma »). Lier un compte à une signature lui donne accès à ces textes. Pour inviter quelqu'un : envoie-lui l'adresse du site, il se connecte avec son email, puis tu l'actives ici.</p>
    <div class="grid2" style="margin:24px 0 48px">
      <section class="col"><h3>Signatures<b>${S.auteurs.length}</b></h3>
        <div>${S.auteurs.map(a => `<span class="tagx" style="padding-right:8px">${esc(a.nom)}</span>`).join("")}</div>
        <form class="row" id="fAu"><input type="text" id="aN" placeholder="Nouvelle signature" required style="flex:1"><button class="btn ghost">Ajouter</button></form></section>
      <section class="col"><h3>Réals et intervenants<b>${S.intervenants.length}</b></h3>
        <ul class="hist">${S.intervenants.map(i => `<li><b style="color:var(--ink)">${esc(i.nom)}</b> · ${esc(i.fonction)}${i.contact ? " · " + esc(i.contact) : ""}</li>`).join("") || "<li>Personne pour l'instant.</li>"}</ul>
        <form class="row" id="fIn"><input type="text" id="iN" placeholder="Nom" required style="flex:1 1 140px">
          <select id="iF" aria-label="Fonction"><option value="realisation">Réalisation</option><option value="image">Image</option><option value="son">Son</option><option value="comedien">Comédien·ne</option><option value="regie">Régie</option><option value="autre">Autre</option></select>
          <input type="text" id="iC" placeholder="Contact" style="flex:1 1 140px"><button class="btn ghost">Ajouter</button></form></section></div>`;

  const done = async r => { if (r) await app.refresh(); };
  el.onchange = async ev => {
    const t = ev.target;
    if (t.dataset.nom) return done(await majProfil(t.dataset.nom, { nom: t.value.trim() }));
    if (t.dataset.role) return done(await majProfil(t.dataset.role, { role: t.value }));
    if (t.dataset.lier && t.value) return done(await lierSignature(+t.value, t.dataset.lier));
  };
  el.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.actif) return done(await majProfil(t.dataset.actif, { actif: !!t.dataset.v }));
    if (t.dataset.unl) return done(await delierSignature(+t.dataset.unl, t.dataset.p));
  };
  el.querySelector("#fAu").onsubmit = async ev => { ev.preventDefault(); done(await creerAuteur(el.querySelector("#aN").value.trim())); };
  el.querySelector("#fIn").onsubmit = async ev => {
    ev.preventDefault();
    done(await creerIntervenant({ nom: el.querySelector("#iN").value.trim(), fonction: el.querySelector("#iF").value, contact: el.querySelector("#iC").value.trim() || null }));
  };
}
