// Assistant IA de Splash. Il PROPOSE, la prod valide dans le site : cette fonction n'écrit que dans
// public.assistant_demandes (statut + proposition), jamais dans le dépouillement ou le planning.
//
// Appel : POST /.netlify/functions/assistant-background  { demande }  avec le jeton de la personne connectée (prod).
// La demande est créée par le site juste avant (type « depouillement » ou « planning »).
// Fonction d'arrière-plan (jusqu'à 15 min) : Netlify répond 202 tout de suite, le site suit la demande.
import { Anthropic, clientIA } from "../lib/ia.mjs";
import { appelant } from "../lib/commun.mjs";

export const config = { background: true };

const MODELE = "claude-opus-5-5";
const CATEGORIES = ["role", "silhouette", "voix_off", "figuration", "decor", "accessoire", "costume", "maquillage", "vehicule", "vfx", "effet", "son", "autre"];

export default async req => {
  if (req.method !== "POST") return;
  const { sb, moi, erreur } = await appelant(req);
  if (erreur || !["admin", "prod"].includes(moi.role)) return;
  let id;
  try { id = +(await req.json())?.demande; } catch { return; }
  const { data: d } = await sb.from("assistant_demandes").select("*").eq("id", id).maybeSingle();
  if (!d || d.statut !== "en_cours" || d.cree_par !== moi.id) return;

  // Toute erreur finit dans la demande, sans relancer la fonction (Netlify rejoue une fonction qui plante).
  const finir = patch => sb.from("assistant_demandes").update({ ...patch, fini_le: new Date().toISOString() }).eq("id", id);
  try {
    const { data: S } = await sb.from("secrets_serveur").select("nom, valeur").in("nom", ["anthropic", "anthropic_mode"]);
    const cle = S?.find(x => x.nom === "anthropic")?.valeur, mode = S?.find(x => x.nom === "anthropic_mode")?.valeur;
    if (!cle) throw new Error("Aucune clé API : un admin doit l'ajouter dans la page Admin.");
    const client = clientIA(cle, mode || "x_api_key");
    const { contenu, schema, systeme, verifier } = d.type === "depouillement" ? await preparerDepouillement(sb, d) : await preparerPlanning(sb, d);
    const r = await appeler(client, systeme, contenu, schema);
    await finir({ statut: "pret", resultat: verifier(r.resultat), usage: r.usage });
  } catch (e) {
    await finir({ statut: "erreur", erreur: messageErreur(e) });
  }
};

async function appeler(client, systeme, contenu, schema) {
  const m = await client.beta.messages.stream({
    model: MODELE,
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",               // si le modèle décline, l'API relance sur un modèle de repli
    output_config: { effort: "high", format: { type: "json_schema", schema } },
    system: [{ type: "text", text: systeme, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: contenu }],
  }).finalMessage();
  if (m.stop_reason === "refusal") throw new Error("L'assistant a refusé de traiter cette demande" + (m.stop_details?.explanation ? " : " + m.stop_details.explanation : "."));
  if (m.stop_reason === "max_tokens") throw new Error("Réponse trop longue, coupée avant la fin. Essaie sur un texte plus court ou avec une consigne plus ciblée.");
  const texte = m.content.filter(b => b.type === "text").map(b => b.text).join("");
  let resultat;
  try { resultat = JSON.parse(texte); } catch { throw new Error("Réponse de l'assistant illisible, relance la demande."); }
  const u = m.usage || {};
  return { resultat, usage: { modele: m.model, entree: u.input_tokens, sortie: u.output_tokens, cache_lu: u.cache_read_input_tokens, cache_ecrit: u.cache_creation_input_tokens } };
}

function messageErreur(e) {
  if (e instanceof Anthropic.AuthenticationError) return "La clé API est refusée par Anthropic : un admin doit la remplacer dans la page Admin.";
  if (e instanceof Anthropic.PermissionDeniedError) return "La clé API n'a pas les droits nécessaires.";
  if (e instanceof Anthropic.RateLimitError) return "Trop de demandes ou crédit épuisé côté Anthropic : réessaie plus tard ou vérifie la facturation.";
  if (e instanceof Anthropic.APIError) return `Erreur Anthropic (${e.status ?? "réseau"}) : ${e.message}`;
  return e?.message || String(e);
}

// ---------- Dépouillement d'un texte ----------
const SYSTEME_DEP = `Tu es l'assistant du directeur de production de « Splash », une série de courtes parodies humoristiques (quelques minutes chacune) produite par M4 Films pour France Télévisions.
Ton travail : le dépouillement d'un texte (script), exactement comme un·e assistant·e de production le ferait, pour préparer le plan de travail et les feuilles de service.

Découpe le texte en séquences (un changement de décor ou de moment = une nouvelle séquence ; garde la numérotation du script si elle existe, sinon 1, 2, 3…). Pour chaque séquence :
- int_ext : INT, EXT ou INT/EXT ; jour_nuit : JOUR, NUIT, SOIR ou MATIN.
- decor : le décor tel qu'à l'écran (« Cuisine Fast Mush », « Plateau télé »). famille_decor : regroupement utile pour tourner ensemble (« Plateau / studio », « Bureaux / entreprise », « Domicile », « Extérieur rue », « Fond vert »…), en reprenant de préférence une famille déjà utilisée.
- lieu_tournage : seulement si le texte ou les lieux déjà connus permettent de le dire, sinon chaîne vide.
- resume : une phrase factuelle sur ce qui se passe.
- duree_secondes : durée à l'écran estimée (environ 1 minute par page de script, ajustée au rythme : dialogue rapide, action, montage).
- elements : tout ce que chaque poste doit préparer. Catégories :
  role (personnage qui parle ou joue), silhouette (figurant identifié qui a une action ou une réplique minime), voix_off (voix sans personnage à l'image),
  figuration (figurants anonymes, avec quantité), decor (éléments de décor à installer), accessoire (objets manipulés ou visibles importants),
  costume, maquillage (maquillage / coiffure / effets de maquillage), vehicule, vfx (incrustations, écrans, motion design), effet (SFX : fumée, pluie, cascade, effets plateau),
  son (musique, playback, sons particuliers à prévoir au tournage), autre.
  Un élément par ligne, libellé court et concret. quantite = 1 sauf figuration ou objets multiples. comedien : seulement si le texte ou les propositions de casting le désignent, sinon chaîne vide ; reprends l'orthographe exacte des noms de la liste connue. mineur = true si le personnage est un enfant ou un·e ado. notes : précision utile ou chaîne vide.
Puis :
- vigilance : les points qui demandent une action de la prod (droits musicaux ou d'image, marques et logos visibles, personnes réelles parodiées, mineurs, cascades, animaux, nudité, armes, lieux à autoriser, effets coûteux). Phrases courtes. Liste vide si rien.
- casting : suggestions de casting à partir des comédien·nes connu·es si cela a du sens, sinon chaîne vide. N'invente pas de noms de comédien·nes.
- remarques : ce qui est ambigu dans le texte ou ce que tu as supposé, en une ou deux phrases (chaîne vide si rien).

Reste fidèle au texte : ne crée pas de séquence, de personnage ou d'élément qui n'y est pas. Écris en français.`;

const SCHEMA_DEP = {
  type: "object", additionalProperties: false, required: ["sequences", "vigilance", "casting", "remarques"],
  properties: {
    sequences: { type: "array", items: {
      type: "object", additionalProperties: false,
      required: ["numero", "int_ext", "jour_nuit", "decor", "famille_decor", "lieu_tournage", "resume", "duree_secondes", "elements"],
      properties: {
        numero: { type: "string" }, int_ext: { type: "string", enum: ["INT", "EXT", "INT/EXT"] }, jour_nuit: { type: "string", enum: ["JOUR", "NUIT", "SOIR", "MATIN"] },
        decor: { type: "string" }, famille_decor: { type: "string" }, lieu_tournage: { type: "string" }, resume: { type: "string" }, duree_secondes: { type: "integer" },
        elements: { type: "array", items: {
          type: "object", additionalProperties: false, required: ["categorie", "libelle", "comedien", "quantite", "mineur", "notes"],
          properties: { categorie: { type: "string", enum: CATEGORIES }, libelle: { type: "string" }, comedien: { type: "string" }, quantite: { type: "integer" }, mineur: { type: "boolean" }, notes: { type: "string" } } } },
      } } },
    vigilance: { type: "array", items: { type: "string" } },
    casting: { type: "string" }, remarques: { type: "string" },
  },
};

async function preparerDepouillement(sb, d) {
  const p = d.parametres || {};
  const { data: e } = await sb.from("episodes").select("id, code, titre, pitch, logline, lien_gdoc").eq("id", d.episode_id).maybeSingle();
  if (!e) throw new Error("Texte introuvable.");
  const source = await texteDuScript(sb, e, p);
  const [{ data: dep }, { data: seqs }, { data: com }, { data: toutes }] = await Promise.all([
    sb.from("depouillements").select("casting, notes").eq("episode_id", e.id).maybeSingle(),
    sb.from("sequences").select("id, numero").eq("episode_id", e.id),
    sb.from("comediens").select("nom"),
    sb.from("sequences").select("famille_decor, lieu_tournage"),
  ]);
  const uniques = k => [...new Set((toutes || []).map(x => x[k]).filter(Boolean))].join(", ") || "aucun pour l'instant";
  const contexte = [
    `Texte : ${e.code} · ${e.titre}`,
    e.pitch && `Pitch : ${e.pitch}`, e.logline && `Résumé : ${e.logline}`,
    dep?.casting && `Propositions de casting de la prod : ${dep.casting}`, dep?.notes && `Notes de la prod : ${dep.notes}`,
    `Comédien·nes connu·es : ${(com || []).map(c => c.nom).join(", ") || "aucun pour l'instant"}`,
    `Familles de décor déjà utilisées : ${uniques("famille_decor")}`, `Lieux de tournage déjà utilisés : ${uniques("lieu_tournage")}`,
    seqs?.length ? `Ce texte a déjà ${seqs.length} séquence(s) dépouillée(s) : propose le dépouillement complet, la prod choisira de remplacer ou d'ajouter.` : "",
    p.consigne && `Consigne de la prod : ${p.consigne}`,
    "Fais le dépouillement complet du script ci-dessous (ou joint).",
  ].filter(Boolean).join("\n");
  return { systeme: SYSTEME_DEP, schema: SCHEMA_DEP, contenu: [...source, { type: "text", text: contexte }], verifier: r => nettoyerDep(r) };
}

// Le script : texte collé par la prod, sinon fichier déposé (PDF ou texte), sinon Google Doc partagé par lien.
async function texteDuScript(sb, e, p) {
  if (p.texte?.trim()) return [{ type: "text", text: "<script>\n" + p.texte.trim() + "\n</script>" }];
  const { data: V } = await sb.from("versions").select("id, numero, fichier, lien, type").eq("episode_id", e.id).order("numero");
  const scripts = (V || []).filter(v => v.type === "script");
  const v = scripts.find(x => x.id === p.version_id) || scripts.at(-1);
  if (v?.fichier) {
    const { data: blob, error } = await sb.storage.from("scripts").download(v.fichier);
    if (error) throw new Error("Fichier du script illisible : " + error.message);
    const buf = Buffer.from(await blob.arrayBuffer());
    if (/\.pdf$/i.test(v.fichier) || blob.type === "application/pdf")
      return [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") }, title: `${e.titre} V${v.numero}` }];
    if (/\.(txt|md|fountain)$/i.test(v.fichier) || blob.type.startsWith("text/")) return [{ type: "text", text: "<script>\n" + buf.toString("utf8") + "\n</script>" }];
    throw new Error("Le script déposé n'est ni un PDF ni un texte : colle le texte dans la fenêtre de l'assistant.");
  }
  const lien = v?.lien || e.lien_gdoc;
  const doc = /docs\.google\.com\/document\/d\/([A-Za-z0-9_-]{20,})/.exec(lien || "");
  if (!doc) throw new Error("Pas de script lisible (ni fichier, ni Google Doc) : colle le texte dans la fenêtre de l'assistant.");
  const r = await fetch(`https://docs.google.com/document/d/${doc[1]}/export?format=txt`, { redirect: "follow" });
  const t = r.ok ? await r.text() : "";
  if (!r.ok || /^\s*<!doctype html|<html/i.test(t.slice(0, 200)))
    throw new Error("Le Google Doc n'est pas lisible par l'assistant (il faut le partage « Tous les utilisateurs disposant du lien »). Sinon, colle le texte dans la fenêtre de l'assistant.");
  return [{ type: "text", text: "<script>\n" + t.trim() + "\n</script>" }];
}

function nettoyerDep(r) {
  const txt = v => String(v ?? "").trim();
  return {
    sequences: (r.sequences || []).map((q, i) => ({
      numero: txt(q.numero) || String(i + 1), int_ext: q.int_ext, jour_nuit: q.jour_nuit, decor: txt(q.decor), famille_decor: txt(q.famille_decor),
      lieu_tournage: txt(q.lieu_tournage), resume: txt(q.resume), duree_secondes: Math.max(0, Math.round(+q.duree_secondes || 0)),
      elements: (q.elements || []).filter(x => CATEGORIES.includes(x.categorie) && txt(x.libelle)).map(x => ({
        categorie: x.categorie, libelle: txt(x.libelle), comedien: txt(x.comedien), quantite: Math.max(1, Math.round(+x.quantite || 1)), mineur: !!x.mineur, notes: txt(x.notes) })),
    })),
    vigilance: (r.vigilance || []).map(txt).filter(Boolean), casting: txt(r.casting), remarques: txt(r.remarques),
  };
}

// ---------- Proposition de plan de travail ----------
const SYSTEME_PDT = `Tu es l'assistant du directeur de production de « Splash », une série de courtes parodies humoristiques produite par M4 Films pour France Télévisions.
Ton travail : proposer un plan de travail, c'est-à-dire répartir des séquences dépouillées dans des jours de tournage et les ordonner dans chaque jour.

Règles, par ordre d'importance :
1. Un·e comédien·ne indisponible un jour ne peut pas tourner ce jour-là.
2. Ne dépasse pas le minutage conseillé par jour (somme des durées à l'écran) ; une séquence qui ne rentre nulle part va dans non_places avec la raison.
3. Regroupe par lieu de tournage puis par décor dans une même journée : chaque changement de lieu coûte une demi-journée, chaque changement de décor au même lieu environ une heure.
4. Regroupe les séquences d'un·e même comédien·ne pour limiter ses jours de présence ; préviens les jours isolés.
5. Dans une journée : ordre logique (installation la plus lourde d'abord, extérieurs jour en journée, nuit en fin de journée, mineurs le plus tôt possible et sur une durée courte), horaires indicatifs entre le PAT et la fin.
6. Respecte les jours existants (date, lieu) ; s'ils ne suffisent pas, dis-le dans alertes plutôt que d'inventer des jours.

Pour chaque séquence placée : jour_id, ordre (1, 2, 3… dans le jour), horaire indicatif (« 09h30-10h30 » ou chaîne vide) et une raison courte.
alertes : conflits, risques, journées trop chargées, besoins particuliers. resume : deux ou trois phrases sur la logique du plan. Écris en français.`;

const SCHEMA_PDT = {
  type: "object", additionalProperties: false, required: ["placements", "non_places", "alertes", "resume"],
  properties: {
    placements: { type: "array", items: { type: "object", additionalProperties: false, required: ["sequence_id", "jour_id", "ordre", "horaire", "raison"],
      properties: { sequence_id: { type: "integer" }, jour_id: { type: "integer" }, ordre: { type: "integer" }, horaire: { type: "string" }, raison: { type: "string" } } } },
    non_places: { type: "array", items: { type: "object", additionalProperties: false, required: ["sequence_id", "raison"],
      properties: { sequence_id: { type: "integer" }, raison: { type: "string" } } } },
    alertes: { type: "array", items: { type: "string" } }, resume: { type: "string" },
  },
};

const secondes = s => { const m = /^(\d+):(\d+):(\d+)/.exec(s || ""); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };

async function preparerPlanning(sb, d) {
  const p = d.parametres || {};
  const [{ data: J }, { data: Q }, { data: E }, { data: P }, { data: I }, { data: EP }, { data: T }] = await Promise.all([
    sb.from("jours_tournage").select("id, date, lieu, adresse, pat, fin, repas, notes").order("date"),
    sb.from("sequences").select("id, episode_id, numero, int_ext, jour_nuit, decor, famille_decor, lieu_tournage, resume, duree"),
    sb.from("elements").select("sequence_id, categorie, libelle, comedien, quantite, mineur"),
    sb.from("plan_sequences").select("sequence_id, jour_id, ordre, horaire"),
    sb.from("indispos").select("comedien, date"),
    sb.from("episodes").select("id, code, titre, archive"),
    sb.from("tournages").select("episode_id, session_id"),
  ]);
  if (!J?.length) throw new Error("Crée d'abord les jours de tournage dans le plan de travail.");
  const ep = new Map((EP || []).map(e => [e.id, e])), place = new Map((P || []).map(x => [x.sequence_id, x]));
  const session = new Map((T || []).map(t => [t.episode_id, t.session_id]));
  const dansSel = q => { const e = ep.get(q.episode_id); if (!e || e.archive) return false;
    const f = p.session || ""; return !f || (f === "0" ? !session.get(q.episode_id) : String(session.get(q.episode_id)) === f); };
  const cible = (Q || []).filter(dansSel).filter(q => p.portee === "tout" || !place.has(q.id));
  if (!cible.length) throw new Error("Aucune séquence à placer dans cette sélection.");
  const fixes = (Q || []).filter(q => place.has(q.id) && !cible.includes(q));
  const els = id => (E || []).filter(x => x.sequence_id === id);
  const decrire = q => { const e = ep.get(q.episode_id), L = els(q.id);
    const gens = L.filter(x => ["role", "silhouette"].includes(x.categorie)).map(x => (x.comedien || x.libelle + " (pas encore casté)") + (x.mineur ? " [mineur]" : ""));
    const fig = L.filter(x => x.categorie === "figuration").reduce((t, x) => t + x.quantite, 0);
    const lourds = L.filter(x => ["vehicule", "effet", "vfx"].includes(x.categorie)).map(x => x.libelle);
    return `- id ${q.id} · ${e.code}-${q.numero} « ${e.titre} » · ${q.int_ext || "?"} ${q.jour_nuit || "?"} · décor : ${q.decor || "?"} (${q.famille_decor || "sans famille"}) · lieu : ${q.lieu_tournage || "à définir"} · durée ${secondes(q.duree)} s`
      + `${gens.length ? " · comédien·nes : " + gens.join(", ") : ""}${fig ? " · figurants : " + fig : ""}${lourds.length ? " · à prévoir : " + lourds.join(", ") : ""}${q.resume ? " · " + q.resume : ""}`; };
  const texte = [
    `Minutage conseillé par jour : ${Math.round(+p.max_jour || 600)} secondes.`,
    "Jours de tournage :", ...J.map(j => `- jour_id ${j.id} · ${j.date || "date à fixer"} · ${j.lieu || "lieu à fixer"}${j.adresse ? " (" + j.adresse + ")" : ""} · PAT ${j.pat || "?"} · fin ${j.fin || "?"}${j.repas ? " · repas " + j.repas : ""}${j.notes ? " · " + j.notes : ""}`),
    "Indisponibilités des comédien·nes :", ...((I || []).length ? I.map(i => `- ${i.comedien} : ${i.date}`) : ["- aucune"]),
    fixes.length ? "Séquences déjà placées, à ne pas déplacer (elles comptent dans la charge des jours) :" : "",
    ...fixes.map(q => decrire(q) + ` → déjà au jour_id ${place.get(q.id).jour_id}`),
    `Séquences à ${p.portee === "tout" ? "répartir (tu peux toutes les déplacer)" : "placer"} :`, ...cible.map(decrire),
    p.consigne ? "Consigne de la prod : " + p.consigne : "",
  ].filter(Boolean).join("\n");
  const ids = new Set(cible.map(q => q.id)), jours = new Set(J.map(j => j.id));
  return { systeme: SYSTEME_PDT, schema: SCHEMA_PDT, contenu: [{ type: "text", text: texte }], verifier: r => ({
    placements: (r.placements || []).filter(x => ids.has(x.sequence_id) && jours.has(x.jour_id)),
    non_places: (r.non_places || []).filter(x => ids.has(x.sequence_id)),
    alertes: (r.alertes || []).filter(Boolean), resume: String(r.resume || "") }) };
}
