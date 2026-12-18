import { S, ep, isProd } from "../store.js";
import { $, esc, chip, fd, days } from "../ui.js";
import { app } from "../app.js";

export function envois(el) {
  const L = S.envois.map(v => ({ v, e: ep(v.episode_id) })).filter(o => o.e);
  const dates = L.filter(o => o.v.envoye_le), rep = dates.filter(o => o.v.retour_le), wait = L.filter(o => !o.v.decision);
  const moy = rep.length ? Math.round(rep.reduce((s, o) => s + days(o.v.envoye_le, o.v.retour_le), 0) / rep.length) : null;
  L.sort((a, b) => (b.v.envoye_le || "").localeCompare(a.v.envoye_le || "") || b.v.id - a.v.id);
  const ver = id => S.versions.find(x => x.id === id);
  el.innerHTML = `<header><h1>Envois à FTV<small>Chaque envoi est daté, le retour aussi : le délai de réponse se calcule seul.</small></h1></header>
    <div class="board">
      <section class="col hot"><h3>En attente de retour<b>${wait.length}</b></h3><p class="hint">${wait.filter(o => o.v.envoye_le).sort((a, b) => a.v.envoye_le.localeCompare(b.v.envoye_le)).map(o => `${esc(o.e.titre)} · ${days(o.v.envoye_le)} j`).join("<br>") || "—"}</p></section>
      <section class="col"><h3>Délai moyen de réponse<b>${moy === null ? "—" : moy + " j"}</b></h3><p class="hint">Calculé sur les envois datés.${L.length - dates.length ? ` Les ${L.length - dates.length} envois importés du Sheet n'ont pas de date.` : ""}</p></section>
      <section class="col"><h3>Envois au total<b>${L.length}</b></h3><p class="hint">${isProd() ? "Pour envoyer : ouvre la fiche d'un épisode." : "Un envoi = une version précise d'un texte, à une date."}</p></section>
    </div>
    <div class="tbl" style="margin-bottom:48px"><table class="stack"><thead><tr><th>Envoyé le</th><th>Épisode</th><th>Version</th><th>Lot</th><th>Retour</th><th>Délai</th><th>Décision</th></tr></thead><tbody>
    ${L.map(({ v, e }) => { const x = ver(v.version_id); return `<tr data-ep="${e.id}" tabindex="0"><td>${v.envoye_le ? fd(v.envoye_le) : `<span class="ex">import</span>`}</td>
      <td><div class="t">${esc(e.titre)}</div><span class="hint">${esc(e.code)}</span></td><td>${x ? (x.type === "pitch" ? "P" : "V") + x.numero : "—"}</td><td>${esc(v.lot || "")}</td>
      <td>${v.retour_le ? fd(v.retour_le) : ""}</td><td>${v.envoye_le ? days(v.envoye_le, v.retour_le) + " j" : ""}</td><td>${chip(v.decision || "en_lecture")}</td></tr>`; }).join("")
      || `<tr><td colspan="7" style="padding:24px;color:var(--mute)">Aucun envoi.</td></tr>`}</tbody></table></div>`;
  el.onclick = e => { const c = e.target.closest("[data-ep]"); if (c) app.openFiche(+c.dataset.ep); };
  el.onkeydown = e => { if (e.key === "Enter" && e.target.dataset?.ep) app.openFiche(+e.target.dataset.ep); };
}
