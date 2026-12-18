import { sb } from "./supabase.js";
import { $, esc } from "./ui.js";
import { LOGO_PILE } from "./logo.js";

// ---------- Durée de la session ----------
// « Rester connecté·e » coché : 10 jours sur cet appareil, puis le mot de passe
// est redemandé. Non coché : la session s'arrête quand plus aucun onglet
// Splash n'est ouvert (les onglets ouverts se la partagent).
const CLE = "splash_connexion_le", MEMO = "splash_memoriser", ONGLET = "splash_onglet", DUREE = 10 * 864e5;
export const memorise = () => localStorage.getItem(MEMO) === "1";
export function marquer(memo) {
  localStorage.setItem(CLE, String(Date.now()));
  localStorage.setItem(MEMO, memo ? "1" : "0");
  sessionStorage.setItem(ONGLET, "1");
}
export const expiree = () => Date.now() - (+localStorage.getItem(CLE) || 0) > DUREE;
export async function deconnecter() { localStorage.removeItem(CLE); sessionStorage.removeItem(ONGLET); await sb.auth.signOut({ scope: "local" }); }

// Un autre onglet Splash de cette session est-il ouvert ?
const canal = "BroadcastChannel" in window ? new BroadcastChannel("splash-session") : null;
if (canal) canal.addEventListener("message", ev => { if (ev.data === "qui" && sessionStorage.getItem(ONGLET)) canal.postMessage("moi"); });
function ongletOuvert() {
  if (sessionStorage.getItem(ONGLET)) return Promise.resolve(true);
  if (!canal) return Promise.resolve(false);
  return new Promise(ok => {
    const fin = v => { clearTimeout(t); canal.removeEventListener("message", f); if (v) sessionStorage.setItem(ONGLET, "1"); ok(v); };
    const f = ev => { if (ev.data === "moi") fin(true); };
    const t = setTimeout(() => fin(false), 300);
    canal.addEventListener("message", f); canal.postMessage("qui");
  });
}
// null : la session continue ; sinon le message à afficher (vide = rien à dire).
export async function sessionTerminee() {
  if (expiree()) return "Session terminée après 10 jours : entre à nouveau ton mot de passe.";
  if (localStorage.getItem(MEMO) === "0" && !(await ongletOuvert())) return "";
  return null;
}
const caseMemo = () => `<label class="case"><input type="checkbox" id="mem"${memorise() ? " checked" : ""}> Rester connecté·e 10 jours sur cet appareil</label>`;

// ---------- Liens reçus par mail ----------
// Invitation : ?token_hash=…&type=invite ; mot de passe oublié : &type=recovery.
// Le jeton n'est utilisé qu'à la validation du formulaire : une messagerie qui
// « visite » le lien ne peut pas le consommer à la place de la personne.
// Modèles de mail par défaut de Supabase : la session arrive déjà ouverte dans
// l'adresse (#access_token=…&type=…). Lu au chargement, avant que Supabase ne l'efface.
let typeHash = new URLSearchParams(location.hash.slice(1)).get("type");
export function lienMail() {
  const q = new URLSearchParams(location.search), token_hash = q.get("token_hash"), type = q.get("type");
  if (token_hash && (type === "invite" || type === "recovery")) return { token_hash, type };
  const t = typeHash; typeHash = null;
  return t === "invite" || t === "recovery" ? { token_hash: null, type: t } : null;
}
// Ancien lien périmé renvoyé par Supabase : #error=…&error_code=otp_expired
export function erreurLien() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get("error")) return "";
  history.replaceState(null, "", location.pathname);
  return h.get("error_code") === "otp_expired" ? "Ce lien a expiré ou a déjà servi." : (h.get("error_description") || "Lien invalide.");
}
const nettoyer = () => history.replaceState(null, "", location.pathname);
const box = (cls, t) => `<div class="${cls}">${t}</div>`;
// Écran de connexion : fond bleu, logo au-dessus du formulaire.
export const ecran = form => `<div class="login"><div class="lg">${LOGO_PILE}</div>${form}</div>`;

// ---------- Connexion ----------
export function pageConnexion(onOk, msg = "") {
  $("app").innerHTML = ecran(`<form id="lf">
    <h1>Connexion</h1><p class="hint" style="font-size:15px">Suivi des pitchs, scripts et tournages.</p>
    ${msg}
    <label class="lab" for="em">Email</label><input type="email" id="em" required autocomplete="username" placeholder="prenom@exemple.fr">
    <label class="lab" for="pw">Mot de passe</label><input type="password" id="pw" required autocomplete="current-password">
    ${caseMemo()}
    <button class="btn">Se connecter</button>
    <button type="button" class="btn ghost" id="oubli">Mot de passe oublié</button>
    <p class="hint">L'accès se fait sur invitation : demande-la à la prod.</p></form>`);
  $("oubli").onclick = () => pageOubli(onOk, $("em").value.trim());
  $("lf").onsubmit = async ev => {
    ev.preventDefault();
    const b = ev.submitter; b.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $("em").value.trim(), password: $("pw").value });
    b.disabled = false;
    if (error) return pageConnexion(onOk, box("err", error.code === "invalid_credentials" ? "Email ou mot de passe incorrect." : esc(error.message)));
    marquer($("mem").checked); onOk();
  };
}

function pageOubli(onOk, email = "") {
  $("app").innerHTML = ecran(`<form id="lf">
    <h1>Mot de passe oublié</h1><p class="hint" style="font-size:15px">Tu reçois un lien pour choisir un nouveau mot de passe.</p>
    <label class="lab" for="em">Email</label><input type="email" id="em" required autocomplete="username" value="${esc(email)}">
    <button class="btn">Recevoir le lien</button>
    <button type="button" class="btn ghost" id="ret">Retour</button></form>`);
  $("ret").onclick = () => pageConnexion(onOk);
  $("lf").onsubmit = async ev => {
    ev.preventDefault();
    const em = $("em").value.trim(), b = ev.submitter; b.disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
    pageConnexion(onOk, error ? box("err", esc(error.message))
      : box("ok", `Si un compte existe pour <b>${esc(em)}</b>, un lien vient de partir. Ouvre-le depuis ce navigateur.`));
  };
}

// ---------- Bienvenue (invitation) et nouveau mot de passe ----------
export function pageLien({ token_hash, type }, onOk) {
  const invit = type === "invite";
  const msg = html => { $("msg").innerHTML = html; };
  const rendu = () => {
    $("app").innerHTML = ecran(`<form id="lf">
      <h1>${invit ? "Bienvenue !" : "Nouveau mot de passe"}</h1>
      <p class="hint" style="font-size:15px">${invit ? "Indique ton nom et choisis ton mot de passe : tu arrives ensuite directement sur le site." : "Choisis ton nouveau mot de passe."}</p>
      <div id="msg"></div>
      ${invit ? `<div class="row"><div style="flex:1 1 140px"><label class="lab" for="pr">Prénom</label><input type="text" id="pr" required autocomplete="given-name"></div>
        <div style="flex:1 1 140px"><label class="lab" for="no">Nom</label><input type="text" id="no" required autocomplete="family-name"></div></div>` : ""}
      <label class="lab" for="pw">Mot de passe <span class="hint">(8 caractères minimum)</span></label><input type="password" id="pw" required minlength="8" autocomplete="new-password">
      <label class="lab" for="pw2">Confirmer le mot de passe</label><input type="password" id="pw2" required minlength="8" autocomplete="new-password">
      ${caseMemo()}
      <button class="btn">${invit ? "Entrer sur Splash" : "Enregistrer"}</button></form>`);
    $("lf").onsubmit = valider;
  };
  const valider = async ev => {
    ev.preventDefault();
    const pw = $("pw").value, nom = invit ? `${$("pr").value.trim()} ${$("no").value.trim()}`.trim() : null;
    if (pw !== $("pw2").value) return msg(box("err", "Les deux mots de passe ne sont pas identiques."));
    const b = ev.submitter; b.disabled = true;
    // Le jeton ne sert qu'une fois : si un premier essai l'a déjà utilisé, la session est ouverte.
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.verifyOtp({ token_hash, type });
      if (error) {
        nettoyer();
        return pageConnexion(onOk, box("err", invit
          ? "Ce lien d'invitation a expiré ou a déjà servi. Demande à un admin de te renvoyer l'invitation."
          : "Ce lien a expiré ou a déjà servi. Redemande un lien avec « Mot de passe oublié »."));
      }
    }
    marquer($("mem").checked);
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) { b.disabled = false; return msg(box("err", esc(error.message))); }
    if (invit) await sb.rpc("finaliser_inscription", { p_nom: nom });
    nettoyer(); onOk();
  };
  rendu();
}
