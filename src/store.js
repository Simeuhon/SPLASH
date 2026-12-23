import { sb } from "./supabase.js";
import { run, today } from "./ui.js";

// Tout ce que l'utilisateur a le droit de voir est chargé d'un coup (quelques
// centaines de lignes) ; la base filtre selon le profil (RLS).
export const S = {
  me: null, profils: [], auteurs: [], liens: [], rounds: [], episodes: [], envois: [], notes: [], versions: [],
  tournages: [], sessions: [], intervenants: [], sequences: [], elements: [], invitations: [],
  depouillements: [], jours: [], plan: [], indispos: [], equipeTech: [], comediens: [], fds: [], documents: [], contactsInterv: [],
};
const TABLES = {
  profils: ["profils", "nom"], auteurs: ["auteurs", "nom"], liens: ["episode_auteurs"], rounds: ["rounds", "id"],
  episodes: ["episodes", "id"], envois: ["envois", "id"], notes: ["notes", "le"], versions: ["versions", "numero"],
  tournages: ["tournages"], sessions: ["sessions_tournage", "date_debut"], intervenants: ["intervenants", "nom"],
  sequences: ["sequences", "numero"], elements: ["elements", "id"], invitations: ["invitations", "id"],
  depouillements: ["depouillements"], jours: ["jours_tournage", "date"], plan: ["plan_sequences", "ordre"], indispos: ["indispos"],
  equipeTech: ["equipe_tech", "ordre"], comediens: ["comediens", "nom"], fds: ["fds"], documents: ["documents", "numero"],
  contactsInterv: ["intervenant_contacts"],
};
// Tables réservées à la prod : on ne les demande pas pour les autres profils.
const PROD_SEULE = ["jours", "plan", "indispos", "comediens", "equipeTech", "fds", "documents", "contactsInterv"];

export async function loadMe() {
  const { data: { session } } = await sb.auth.getSession();
  const user = session?.user;
  if (!user) return (S.me = null);
  const { data } = await sb.from("profils").select("*").eq("id", user.id).maybeSingle();
  S.me = data || { id: user.id, email: user.email, nom: user.email, actif: false };
  return S.me;
}

export async function loadAll() {
  await Promise.all(Object.entries(TABLES).filter(([k]) => isProd() || !PROD_SEULE.includes(k)).map(async ([k, [t, o]]) => {
    let q = sb.from(t).select("*");
    if (o) q = q.order(o, { ascending: true, nullsFirst: false });
    const { data, error } = await q;
    if (error) { console.warn(t, error.message); S[k] = []; } else S[k] = data;
  }));
}

// ---------- Lecture ----------
export const role = () => S.me?.role;
export const isAdmin = () => role() === "admin";
export const isProd = () => role() === "prod" || isAdmin();  // l'admin a tous les droits de la prod
export const isAuteur = () => role() === "auteur";
export const isFtv = () => role() === "ftv";
export const ep = id => S.episodes.find(e => e.id === id);
export const auteurNom = id => S.auteurs.find(a => a.id === id)?.nom || "—";
export const profilNom = id => S.profils.find(p => p.id === id)?.nom || "";
export const interv = id => S.intervenants.find(i => i.id === id);
export const session = id => S.sessions.find(s => s.id === id);
// Auteur·es d'un texte (plusieurs possibles) et profil d'auteur·e lié à mon compte.
export const auteursDe = e => S.liens.filter(l => l.episode_id === e.id).map(l => S.auteurs.find(a => a.id === l.auteur_id)).filter(Boolean)
  .sort((a, b) => a.nom.localeCompare(b.nom));
export const nomsAuteurs = e => auteursDe(e).map(a => a.nom).join(", ") || "—";
export const monAuteur = () => S.auteurs.find(a => a.profil_id === S.me?.id);
export const estMien = e => { const m = monAuteur(); return !!m && (auteursDe(e).some(a => a.id === m.id) || e.qui_retravaille === m.id); };
export const envoisDe = id => S.envois.filter(v => v.episode_id === id).sort((a, b) => a.id - b.id);
export const dernierEnvoi = id => envoisDe(id).at(-1);
export const enAttente = e => { const v = dernierEnvoi(e.id); return !!v && !v.decision; };
export const versionsDe = id => S.versions.filter(v => v.episode_id === id).sort((a, b) => a.numero - b.numero || a.id - b.id);
export const notesDe = id => S.notes.filter(n => n.episode_id === id);
export const tournageDe = id => S.tournages.find(t => t.episode_id === id && t.session_id);
// Numéros de séquence en texte (« 1 », « 1a », « 9b ») : tri naturel.
export const triNum = (a, b) => String(a).localeCompare(String(b), "fr", { numeric: true });
export const sequencesDe = id => S.sequences.filter(s => s.episode_id === id).sort((a, b) => (a.ordre ?? 1e9) - (b.ordre ?? 1e9) || triNum(a.numero, b.numero));
export const depDe = id => S.depouillements.find(d => d.episode_id === id);
export const versionScript = id => S.versions.find(v => v.id === depDe(id)?.version_id);
// Statut de dépouillement d'un texte : « V2 dépouillé », et s'il existe une version plus récente.
export function etatDep(id) {
  if (!S.sequences.some(q => q.episode_id === id)) return null;
  const v = versionScript(id), der = S.versions.filter(x => x.episode_id === id && x.type === "script").sort((a, b) => b.numero - a.numero)[0];
  return { libelle: (v ? "V" + v.numero + " " : "") + "dépouillé", aRevoir: !!(v && der && der.numero > v.numero), derniere: der?.numero };
}
export const placement = sid => S.plan.find(p => p.sequence_id === sid);
export const seqDe = id => S.sequences.find(s => s.id === id);
// Jours du PDT dans l'ordre (date, puis création) ; numéro = rang.
export const joursPDT = () => S.jours.slice().sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.id - b.id);
export const sequencesDuJour = jid => S.plan.filter(p => p.jour_id === jid).sort((a, b) => a.ordre - b.ordre).map(p => ({ ...seqDe(p.sequence_id), horaire: p.horaire })).filter(s => s.id);
export const documentsDe = cle => S.documents.filter(d => d.cle === cle).sort((a, b) => a.numero - b.numero);
export const elementsDe = sid => S.elements.filter(x => x.sequence_id === sid);
export const tournageEp = id => S.tournages.find(t => t.episode_id === id);
export const realDe = e => { const t = tournageEp(e.id); return interv(t?.realisateur_id || session(t?.session_id)?.realisateur_id); };
export const monteurDe = e => interv(e.monteur_id);
// La deadline ne vaut que pour l'étape où elle a été posée.
export const deadlineEnCours = e => e.deadline && (!e.deadline_etape || e.deadline_etape === e.etape) ? e.deadline : null;
export const transmis = e => e.statut_ftv !== "pas_envoye" || S.envois.some(v => v.episode_id === e.id);
const ECRITURE = ["idee", "pitch", "script"];
// Qui peut glisser cette fiche vers cette étape ?
export const peutDeplacer = (e, vers) => isProd() || (isAuteur() && estMien(e) && ECRITURE.includes(e.etape) && (!vers || ECRITURE.includes(vers)));
export const flags = e => {
  if (e.etape === "refuse") return [];
  const f = [];
  if (e.etape !== "idee" && e.statut_m4 === "a_definir") f.push("Statut M4 à définir");
  if (e.etape === "script" && !e.lien_gdoc && !versionsDe(e.id).length) f.push("Script sans lien Google Doc");
  return f;
};
export const prochaineVersion = (e, type = "script") =>
  Math.max(type === "script" ? e.version_courante || 0 : 0, ...versionsDe(e.id).filter(v => v.type === type).map(v => v.numero), 0) + 1;

// ---------- Écritures ----------
export const majEpisode = (id, patch, msg) => run(sb.from("episodes").update(patch).eq("id", id), msg);
export async function creerEpisode(row, auteurs = []) {
  const e = await run(sb.from("episodes").insert(row).select().single(), "Pitch créé");
  if (e && auteurs.length) await run(sb.from("episode_auteurs").insert(auteurs.map(auteur_id => ({ episode_id: e.id, auteur_id }))));
  return e;
}
export const attacherAuteur = (episode_id, auteur_id) => run(sb.from("episode_auteurs").insert({ episode_id, auteur_id }), "Auteur·e ajouté·e");
export const detacherAuteur = (episode_id, auteur_id) => run(sb.from("episode_auteurs").delete().match({ episode_id, auteur_id }), "Auteur·e retiré·e");
export const proposerPitch = (titre, logline, lien) => run(sb.rpc("proposer_pitch", { p_titre: titre, p_logline: logline, p_lien: lien || null }), "Pitch proposé");

const propre = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").slice(-80);
export async function deposer(e, { file, lien, type, commentaire }) {
  const n = prochaineVersion(e, type);
  let fichier = null;
  if (file) {
    fichier = `${e.id}/${type === "pitch" ? "pitch-" : ""}v${n}-${propre(file.name)}`;
    const up = await run(sb.storage.from("scripts").upload(fichier, file, { upsert: false, contentType: file.type || undefined }));
    if (!up) return null;
  }
  return run(sb.from("versions").insert({ episode_id: e.id, numero: n, type, fichier, lien: lien || null, commentaire: commentaire || null }),
    `${type === "pitch" ? "Pitch" : "Script"} V${n} déposé`);
}
export async function ouvrirVersion(v) {
  if (v.lien && !v.fichier) return window.open(v.lien, "_blank", "noopener");
  const w = window.open("", "_blank");
  const r = await run(sb.storage.from("scripts").createSignedUrl(v.fichier, 120));
  if (r?.signedUrl && w) w.location = r.signedUrl; else w?.close();
}
export const envoyer = (e, version_id, lot) => run(sb.from("envois").insert({ episode_id: e.id, version_id, lot: lot || null, envoye_le: today() }), "Envoyé à FTV");
export const decider = (envoi, decision, commentaire) => run(sb.rpc("decision_ftv", { p_envoi: envoi, p_decision: decision, p_commentaire: commentaire || null }), "Décision enregistrée");
export const ajouterNote = (episode_id, texte, visibilite) =>
  run(sb.from("notes").insert({ episode_id, texte, visibilite, source: isProd() ? "prod" : role(), par: S.me.id }), "Note ajoutée");
export const historique = async id => (await sb.from("historique").select("*").eq("episode_id", id).order("le", { ascending: false }).limit(50)).data || [];

export async function programmer(episode_id, patch) {
  const cur = S.tournages.find(t => t.episode_id === episode_id);
  if (patch.session_id === null && cur) return cur.realisateur_id  // garde le réal choisi
    ? run(sb.from("tournages").update({ session_id: null, jour: null, ordre: null }).eq("episode_id", episode_id), "Retiré du planning")
    : run(sb.from("tournages").delete().eq("episode_id", episode_id), "Retiré du planning");
  return run(sb.from("tournages").upsert({ ...(cur || {}), episode_id, ...patch }), "Planning mis à jour");
}
export const creerSession = row => run(sb.from("sessions_tournage").insert(row), "Session créée");
export const majSession = (id, patch) => run(sb.from("sessions_tournage").update(patch).eq("id", id), "Session mise à jour");
export const creerSequence = row => run(sb.from("sequences").insert(row), "Séquence ajoutée");
export const majSequence = (id, patch) => run(sb.from("sequences").update(patch).eq("id", id));
export const majElement = (id, patch) => run(sb.from("elements").update(patch).eq("id", id), "Enregistré");
export const majDep = (episode_id, patch) => run(sb.from("depouillements").upsert({ episode_id, ...patch }, { onConflict: "episode_id" }), "Enregistré");
export const creerJour = row => run(sb.from("jours_tournage").insert(row), "Jour ajouté");
export const majJour = (id, patch) => run(sb.from("jours_tournage").update(patch).eq("id", id), "Enregistré");
export const supprJour = id => run(sb.from("jours_tournage").delete().eq("id", id), "Jour supprimé");
export const placer = (sequence_id, jour_id, ordre) => run(sb.from("plan_sequences").upsert({ sequence_id, jour_id, ordre }, { onConflict: "sequence_id" }));
export const majPlacement = (sequence_id, patch) => run(sb.from("plan_sequences").update(patch).eq("sequence_id", sequence_id), "Enregistré");
export const retirer = sequence_id => run(sb.from("plan_sequences").delete().eq("sequence_id", sequence_id));
export const basculerIndispo = (comedien, date, on) => run(on ? sb.from("indispos").insert({ comedien, date }) : sb.from("indispos").delete().match({ comedien, date }));
export const creerTech = row => run(sb.from("equipe_tech").insert(row), "Ajouté");
export const majTech = (id, patch) => run(sb.from("equipe_tech").update(patch).eq("id", id), "Enregistré");
export const creerComedien = row => run(sb.from("comediens").insert(row), "Comédien·ne ajouté·e");
export const majComedien = (id, patch) => run(sb.from("comediens").update(patch).eq("id", id), "Enregistré");
export const supprComedien = id => run(sb.from("comediens").delete().eq("id", id), "Retiré de la liste");
// Ajoute à la liste un nom saisi au dépouillement s'il n'y est pas encore.
export async function connaitreComedien(nom) {
  const n = (nom || "").trim(); if (!n || S.comediens.some(c => c.nom.toLowerCase() === n.toLowerCase())) return true;
  return run(sb.from("comediens").insert({ nom: n }));
}
export const supprTech = id => run(sb.from("equipe_tech").delete().eq("id", id), "Retiré");
export const majFds = (jour_id, patch) => run(sb.from("fds").upsert({ jour_id, ...patch }, { onConflict: "jour_id" }), "Enregistré");
export const enregistrerVersion = row => run(sb.from("documents").insert({ ...row, numero: 0 }).select().single(), "Version enregistrée");
export const supprSequence = id => run(sb.from("sequences").delete().eq("id", id), "Séquence supprimée");
export const creerElement = row => run(sb.from("elements").insert(row));
export const supprElement = id => run(sb.from("elements").delete().eq("id", id));

export const majProfil = (id, patch, msg = "Profil mis à jour") => run(sb.from("profils").update(patch).eq("id", id), msg);
export const lierCompte = (auteur_id, profil_id) => run(sb.from("auteurs").update({ profil_id }).eq("id", auteur_id), profil_id ? "Compte lié" : "Compte délié");
export const creerAuteur = nom => run(sb.from("auteurs").insert({ nom }), "Profil d'auteur·e créé");
export const renommerAuteur = (id, nom) => run(sb.from("auteurs").update({ nom }).eq("id", id), "Enregistré");
export const creerIntervenant = row => run(sb.from("intervenants").insert(row).select().single(), "Ajouté");
export const majIntervenant = (id, patch) => run(sb.from("intervenants").update(patch).eq("id", id), "Enregistré");
export const supprIntervenant = id => run(sb.from("intervenants").delete().eq("id", id)
  .then(r => r.error?.code === "23503" ? { error: new Error("cette personne est réal d'une session ou d'un texte : retire-la d'abord") } : r), "Retiré");
// Coordonnées d'un réal / intervenant (table réservée à la prod) ; recopiées dans l'équipe technique si la personne y est.
export const contactInterv = id => S.contactsInterv.find(c => c.intervenant_id === id) || {};
export const majContactInterv = (intervenant_id, patch) => run(sb.from("intervenant_contacts").upsert({ intervenant_id, ...contactInterv(intervenant_id), ...patch }, { onConflict: "intervenant_id" }), "Enregistré");
// Le « même » : fiche d'équipe liée à un réal, réal lié à un·e auteur·e.
export const techDe = intervId => S.equipeTech.find(t => t.intervenant_id === intervId);
export const intervDeAuteur = auteurId => S.intervenants.find(i => i.auteur_id === auteurId);
export const creerTechRetour = row => run(sb.from("equipe_tech").insert(row).select().single(), "Ajouté à l'équipe technique");
export const creerAuteurRetour = nom => run(sb.from("auteurs").insert({ nom }).select().single(), "Profil d'auteur·e créé");

// ---------- Invitations ----------
// Admin : tous profils ; prod : auteur·es et FTV (fonction Netlify « inviter »).
export const demanderInvitation = row => run(sb.from("invitations").insert({ ...row, demande_par: S.me.id }).select().single()
  .then(r => r.error?.code === "23505" ? { error: new Error("une invitation est déjà en cours pour cet email") } : r));
export const majInvitation = (id, patch, msg) => run(sb.from("invitations").update(patch).eq("id", id), msg);
async function fonction(nom, corps, okMsg) {
  const { data: { session } } = await sb.auth.getSession();
  return run((async () => {
    const r = await fetch("/.netlify/functions/" + nom, {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + session?.access_token }, body: JSON.stringify(corps),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || `Erreur ${r.status}`);
    return { data: body };
  })(), okMsg);
}
// Appel brut d'une fonction Netlify (GET, DELETE…) : renvoie { ok, body }.
export async function appelFonction(nom, method = "GET", corps) {
  const { data: { session } } = await sb.auth.getSession();
  try {
    const r = await fetch("/.netlify/functions/" + nom, { method, headers: { "content-type": "application/json", authorization: "Bearer " + session?.access_token }, body: corps ? JSON.stringify(corps) : undefined });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  } catch (e) { return { ok: false, body: { error: e.message } }; }
}
// ---------- Assistant IA (propose, la prod valide) ----------
export const iaEnregistrerCle = cle => fonction("ia-cle", { cle }, "Clé enregistrée et vérifiée");
export async function demanderAssistant(type, episode_id, parametres) {
  const d = await run(sb.from("assistant_demandes").insert({ type, episode_id: episode_id || null, parametres }).select().single());
  if (!d) return null;
  const { data: { session } } = await sb.auth.getSession();
  // Fonction d'arrière-plan : réponse 202 immédiate, le résultat arrive dans la demande.
  fetch("/.netlify/functions/assistant-background", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + session?.access_token }, body: JSON.stringify({ demande: d.id }) })
    .then(r => { if (!r.ok && r.status !== 202) majDemande(d.id, { statut: "erreur", erreur: "Fonction assistant injoignable (" + r.status + ")" }); });
  return d;
}
export const lireDemande = async id => (await sb.from("assistant_demandes").select("*").eq("id", id).maybeSingle()).data;
export async function derniereDemande(type, episode_id) {
  let q = sb.from("assistant_demandes").select("*").eq("type", type).in("statut", ["en_cours", "pret", "erreur"]).eq("cree_par", S.me.id);
  if (episode_id) q = q.eq("episode_id", episode_id);
  return (await q.order("cree_le", { ascending: false }).limit(1)).data?.[0] || null;
}
export const majDemande = (id, patch) => run(sb.from("assistant_demandes").update(patch).eq("id", id));
export const insererSequences = rows => run(sb.from("sequences").insert(rows).select());
export const insererElements = rows => rows.length ? run(sb.from("elements").insert(rows)) : true;
export const placerPlusieurs = rows => rows.length ? run(sb.from("plan_sequences").upsert(rows, { onConflict: "sequence_id" }), "Plan de travail mis à jour") : true;

export const envoyerInvitation = id => fonction("inviter", { id }, "Invitation envoyée");
export const prevenirAdmins = id => fonction("demande", { id }, "Demande transmise aux admins");
export const supprimerCompte = id => fonction("supprimer", { id }, "Compte supprimé");
export const signaler = corps => fonction("signaler", corps, "Merci, le signalement est parti");

// ---------- Temps réel : on recharge quand quelqu'un d'autre écrit ----------
export function ecouter(onChange) {
  let t;
  const ch = sb.channel("splash").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(t); t = setTimeout(onChange, 300); });
  ch.subscribe(status => document.body.dataset.live = status === "SUBSCRIBED" ? "1" : "");
  return ch;
}
