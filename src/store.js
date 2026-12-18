import { sb } from "./supabase.js";
import { run, today } from "./ui.js";

// Tout ce que l'utilisateur a le droit de voir est chargé d'un coup (quelques
// centaines de lignes) ; la base filtre selon le profil (RLS).
export const S = {
  me: null, profils: [], auteurs: [], membres: [], rounds: [], episodes: [], envois: [], notes: [], versions: [],
  tournages: [], sessions: [], intervenants: [], sequences: [], elements: [], invitations: [],
};
const TABLES = {
  profils: ["profils", "nom"], auteurs: ["auteurs", "nom"], membres: ["auteur_membres"], rounds: ["rounds", "id"],
  episodes: ["episodes", "id"], envois: ["envois", "id"], notes: ["notes", "le"], versions: ["versions", "numero"],
  tournages: ["tournages"], sessions: ["sessions_tournage", "date_debut"], intervenants: ["intervenants", "nom"],
  sequences: ["sequences", "numero"], elements: ["elements", "id"], invitations: ["invitations", "id"],
};

export async function loadMe() {
  const { data: { session } } = await sb.auth.getSession();
  const user = session?.user;
  if (!user) return (S.me = null);
  const { data } = await sb.from("profils").select("*").eq("id", user.id).maybeSingle();
  S.me = data || { id: user.id, email: user.email, nom: user.email, actif: false };
  return S.me;
}

export async function loadAll() {
  await Promise.all(Object.entries(TABLES).map(async ([k, [t, o]]) => {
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
export const mesSignatures = () => S.membres.filter(m => m.profil_id === S.me?.id).map(m => m.auteur_id);
export const estMien = e => mesSignatures().some(a => a === e.auteur_id || a === e.qui_retravaille);
export const envoisDe = id => S.envois.filter(v => v.episode_id === id).sort((a, b) => a.id - b.id);
export const dernierEnvoi = id => envoisDe(id).at(-1);
export const enAttente = e => { const v = dernierEnvoi(e.id); return !!v && !v.decision; };
export const versionsDe = id => S.versions.filter(v => v.episode_id === id).sort((a, b) => a.numero - b.numero || a.id - b.id);
export const notesDe = id => S.notes.filter(n => n.episode_id === id);
export const tournageDe = id => S.tournages.find(t => t.episode_id === id && t.session_id);
export const sequencesDe = id => S.sequences.filter(s => s.episode_id === id).sort((a, b) => a.numero - b.numero);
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
  const f = [];
  if (e.etape !== "idee" && e.statut_m4 === "a_definir") f.push("Statut M4 à définir");
  if (e.etape === "script" && !e.lien_gdoc && !versionsDe(e.id).length) f.push("Script sans lien Google Doc");
  return f;
};
export const prochaineVersion = (e, type = "script") =>
  Math.max(type === "script" ? e.version_courante || 0 : 0, ...versionsDe(e.id).filter(v => v.type === type).map(v => v.numero), 0) + 1;

// ---------- Écritures ----------
export const majEpisode = (id, patch, msg) => run(sb.from("episodes").update(patch).eq("id", id), msg);
export const creerEpisode = row => run(sb.from("episodes").insert(row).select().single(), "Pitch créé");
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
export const supprSequence = id => run(sb.from("sequences").delete().eq("id", id), "Séquence supprimée");
export const creerElement = row => run(sb.from("elements").insert(row));
export const supprElement = id => run(sb.from("elements").delete().eq("id", id));

export const majProfil = (id, patch) => run(sb.from("profils").update(patch).eq("id", id), "Profil mis à jour");
export const lierSignature = (auteur_id, profil_id) => run(sb.from("auteur_membres").insert({ auteur_id, profil_id }), "Signature liée");
export const delierSignature = (auteur_id, profil_id) => run(sb.from("auteur_membres").delete().match({ auteur_id, profil_id }), "Signature retirée");
export const creerAuteur = nom => run(sb.from("auteurs").insert({ nom }), "Signature créée");
export const creerIntervenant = row => run(sb.from("intervenants").insert(row), "Ajouté");

// ---------- Invitations ----------
// Admin : tous profils ; prod : auteur·es et FTV (fonction Netlify « inviter »).
export const demanderInvitation = row => run(sb.from("invitations").insert({ ...row, demande_par: S.me.id }).select().single()
  .then(r => r.error?.code === "23505" ? { error: new Error("une invitation est déjà en cours pour cet email") } : r), isProd() ? null : "Demande transmise");
export const majInvitation = (id, patch, msg) => run(sb.from("invitations").update(patch).eq("id", id), msg);
export async function envoyerInvitation(id) {
  const { data: { session } } = await sb.auth.getSession();
  return run((async () => {
    const r = await fetch("/.netlify/functions/inviter", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + session?.access_token }, body: JSON.stringify({ id }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || `Erreur ${r.status}`);
    return { data: body };
  })(), "Invitation envoyée");
}

// ---------- Temps réel : on recharge quand quelqu'un d'autre écrit ----------
export function ecouter(onChange) {
  let t;
  const ch = sb.channel("splash").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(t); t = setTimeout(onChange, 300); });
  ch.subscribe(status => document.body.dataset.live = status === "SUBSCRIBED" ? "1" : "");
  return ch;
}
