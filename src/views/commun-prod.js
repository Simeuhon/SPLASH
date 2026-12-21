// Calculs partagés par Dépouillement, Plan de travail et Feuilles de service.
import { S, ep, sequencesDe, elementsDe, depDe, versionScript, triNum, tournageEp } from "../store.js";
import { esc } from "../ui.js";
import { M4, FTV } from "../labels.js";

// Durées : la base renvoie « 00:01:30 » ; on saisit « 1'30 », « 1:30 », « 45" » ou « 2' ».
export const secondes = s => { if (!s) return 0; const m = /^(\d+):(\d+):(\d+)/.exec(s); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
export const minutage = t => t ? `${Math.floor(t / 60)}'${String(t % 60).padStart(2, "0")}"` : "";
export function versIntervalle(v) {
  const s = String(v || "").trim(); if (!s) return null;
  let m = /^(\d+)\s*['’:]\s*(\d{1,2})?\s*["”]?$/.exec(s); if (m) return `${+m[1] * 60 + +(m[2] || 0)} seconds`;
  m = /^(\d+)\s*(["”]|s|sec)?$/.exec(s); if (m) return `${+m[1]} seconds`;
  return undefined;  // saisie illisible
}

export const elts = (sid, cat) => elementsDe(sid).filter(x => x.categorie === cat);
export const libelles = (sid, cat) => elts(sid, cat).map(x => x.libelle + (x.quantite > 1 ? " ×" + x.quantite : "")).join(", ");
// « Lila (Camille Lavabre) »
export const personnages = sid => elts(sid, "role").map(x => x.libelle + (x.comedien ? ` (${x.comedien})` : "")).join(", ");
// Qui doit être là : le comédien s'il est connu, sinon le personnage.
export const presents = sid => [...elts(sid, "role"), ...elts(sid, "silhouette")].map(x => x.comedien || x.libelle);
export const effet = q => [q.int_ext, q.jour_nuit].filter(Boolean).join(" · ");
export const codeSeq = q => `${ep(q.episode_id)?.code?.replace("SPL-", "") || "?"}-${q.numero}`;
export const dureeTexte = id => sequencesDe(id).reduce((t, q) => t + secondes(q.duree), 0);
export const statuts = e => `${FTV[e.statut_ftv] || "—"} / ${M4[e.statut_m4] || "—"}`;
export const versionDep = id => { const v = versionScript(id); return v ? "V" + v.numero : ""; };

// Session de tournage d'un texte (déjà gérée dans la fiche et la page Scripts).
export const sessionDe = id => { const t = tournageEp(id); return t?.session_id ? S.sessions.find(x => x.id === t.session_id) : null; };
export const nomSession = id => sessionDe(id)?.nom || "";
// Filtre « session » : "" = toutes, "0" = sans session, sinon l'id.
export const dansSession = (e, f) => !f || (f === "0" ? !sessionDe(e.id) : String(sessionDe(e.id)?.id) === f);
export const libelleSession = f => !f ? "Toutes les sessions" : f === "0" ? "Sans session" : "Session : " + (S.sessions.find(x => String(x.id) === f)?.nom || "");
export const optionsSessions = f => `<option value="">Toutes les sessions</option>${S.sessions.map(x => `<option value="${x.id}"${String(x.id) === f ? " selected" : ""}>${esc(x.nom)}</option>`).join("")}<option value="0"${f === "0" ? " selected" : ""}>Sans session</option>`;
const rangSession = id => { const x = sessionDe(id); return x ? S.sessions.indexOf(x) : 1e6; };

// Textes concernés : script ou plus loin, ou déjà dépouillés ; rangés par session.
// Le dépouillement montre les scripts validés par FTV et par M4 (étape Script ou À tourner).
export const valideDep = e => !e.archive && ["script", "a_tourner"].includes(e.etape) && e.statut_ftv === "accepte" && e.statut_m4 === "accepte";
export const textesDep = (tri = "session") => S.episodes.filter(valideDep)
  .sort((a, b) => (tri === "session" ? rangSession(a.id) - rangSession(b.id) : 0) || a.id - b.id);
// Comédien·nes connu·es : la liste + les noms déjà saisis au dépouillement.
export const nomsComediens = () => [...new Set([...S.comediens.map(c => c.nom), ...S.elements.map(x => x.comedien).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
export const famillesDecor = () => [...new Set(S.sequences.map(q => q.famille_decor).filter(Boolean))].sort();
export const lieux = () => [...new Set(S.sequences.map(q => q.lieu_tournage).filter(Boolean))].sort();
export { triNum };
