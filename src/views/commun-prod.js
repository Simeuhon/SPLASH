// Calculs partagés par Dépouillement, Plan de travail et Feuilles de service.
import { S, ep, sequencesDe, elementsDe, depDe, versionScript, triNum } from "../store.js";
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

// Textes concernés : script ou plus loin, ou déjà dépouillés.
export const textesDep = () => S.episodes.filter(e => !e.archive && (["script", "a_tourner", "montage", "diffuse"].includes(e.etape) || sequencesDe(e.id).length))
  .sort((a, b) => { const x = depDe(a.id)?.ensemble, y = depDe(b.id)?.ensemble; return (!x) - (!y) || (x || "").localeCompare(y || "") || a.id - b.id; });
export const ensembles = () => [...new Set(S.depouillements.map(d => d.ensemble).filter(Boolean))].sort();
export const famillesDecor = () => [...new Set(S.sequences.map(q => q.famille_decor).filter(Boolean))].sort();
export const lieux = () => [...new Set(S.sequences.map(q => q.lieu_tournage).filter(Boolean))].sort();
export { triNum };
