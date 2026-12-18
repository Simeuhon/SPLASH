import { S, ep, session, sequencesDe, elementsDe, creerSequence, supprSequence, creerElement, supprElement } from "../store.js";
import { CAT } from "../labels.js";
import { $, esc } from "../ui.js";
import { besoins } from "./planning.js";
import { app } from "../app.js";

let courant = null;
const duree = s => { if (!s) return ""; const [h, m, x] = s.split(":").map(Number); const t = h * 3600 + m * 60 + Math.round(x || 0); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
const versInterval = s => { const m = /^(\d+):(\d{1,2})$/.exec(s.trim()); return m ? `${m[1]} minutes ${m[2]} seconds` : s.trim() ? `${parseInt(s, 10) || 0} minutes` : null; };

export function depouillement(el) {
  const choix = S.episodes.filter(e => e.statut_ftv === "accepte" && e.etape !== "pitch" && e.etape !== "idee")
    .sort((a, b) => (sequencesDe(b.id).length ? 1 : 0) - (sequencesDe(a.id).length ? 1 : 0) || a.id - b.id);
  const demande = +sessionStorage.getItem("dep"); sessionStorage.removeItem("dep");
  if (demande) courant = demande;
  if (!choix.some(e => e.id === courant)) courant = choix[0]?.id ?? null;
  const e = ep(courant), Q = courant ? sequencesDe(courant) : [];
  const T = S.tournages.find(t => t.episode_id === courant && t.session_id), s = T && session(T.session_id);
  const B = s ? besoins(S.tournages.filter(t => t.session_id === s.id).map(t => t.episode_id)) : [];

  el.innerHTML = `<header><h1>Dépouillement<small>Par séquence : décor, rôles, accessoires… Les besoins se cumulent par session.</small></h1>
    <div class="tools"><select id="depEp" aria-label="Épisode">${choix.map(x => `<option value="${x.id}"${x.id === courant ? " selected" : ""}>${esc(x.code)} · ${esc(x.titre)}${sequencesDe(x.id).length ? " ✓" : ""}</option>`).join("") || "<option>Aucun script accepté</option>"}</select></div></header>
    ${e ? `<div class="dep"><div class="tbl"><table class="stack"><thead><tr><th>Séq.</th><th>Décor</th><th>Résumé</th><th>Éléments</th><th>Durée</th><th></th></tr></thead><tbody>
      ${Q.map(q => `<tr><td><b>${q.numero}</b><br><span class="hint">${esc(q.int_ext || "")}${q.jour_nuit ? " · " + esc(q.jour_nuit) : ""}</span></td><td>${esc(q.decor || "")}</td><td>${esc(q.resume || "")}</td>
        <td>${elementsDe(q.id).map(x => `<span class="tagx cat k-${x.categorie}" title="${CAT[x.categorie]}">${esc(x.libelle)}${x.quantite > 1 ? " ×" + x.quantite : ""}<button class="x-del" data-del-el="${x.id}" aria-label="Retirer">×</button></span>`).join("")}
          <div class="elf"><select data-cat="${q.id}" aria-label="Catégorie">${Object.entries(CAT).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select><input type="text" data-lib="${q.id}" placeholder="Ajouter…" aria-label="Élément"></div></td>
        <td>${duree(q.duree)}</td><td><button class="x-del" data-del-seq="${q.id}" aria-label="Supprimer la séquence">×</button></td></tr>`).join("") || `<tr><td colspan="6" style="padding:24px;color:var(--mute)">Pas encore dépouillé : ajoute la première séquence ci-dessous.</td></tr>`}
      </tbody></table>
      <form class="seqf" id="seqf"><input type="text" id="qN" value="${(Q.at(-1)?.numero || 0) + 1}" aria-label="Numéro" inputmode="numeric">
        <input type="text" id="qD" placeholder="Décor" aria-label="Décor">
        <select id="qIE" aria-label="Intérieur / extérieur"><option>INT</option><option>EXT</option><option>INT/EXT</option></select>
        <select id="qJN" aria-label="Jour / nuit"><option>JOUR</option><option>NUIT</option><option>SOIR</option><option>MATIN</option></select>
        <textarea id="qR" rows="1" placeholder="Résumé de la séquence" aria-label="Résumé"></textarea>
        <input type="text" id="qT" placeholder="Durée (1:10)" aria-label="Durée">
        <button class="btn" style="grid-column:span 3">+ Ajouter la séquence</button></form></div>
      <div class="col"><h3>Besoins de la session</h3><p class="hint">${s ? esc(s.nom) + " · " + (n => n + " épisode" + (n > 1 ? "s" : ""))(S.tournages.filter(t => t.session_id === s.id).length) : "Cet épisode n'est dans aucune session (à faire dans le Planning)."}</p>
        ${B.length ? `<div class="need">${B.map(([k, n]) => `<span><b>${n}</b> ${esc(k)}</span>`).join("")}</div><p class="hint" style="margin-top:10px">Cumul des épisodes déjà dépouillés de la session : de quoi lancer casting, repérages et achats.</p>` : `<p class="hint">Rien à cumuler pour l'instant.</p>`}
        <p class="hint" style="margin-top:10px">Astuce : tape un élément puis Entrée. Les mêmes libellés d'un épisode à l'autre (ex. « Plateau interview ») sont comptés une seule fois.</p></div></div>` : `<p class="hint">Aucun script accepté par FTV pour l'instant.</p>`}`;

  const done = async r => { if (r) await app.refresh(); };
  if ($("depEp")) $("depEp").onchange = ev => { courant = +ev.target.value; depouillement(el); };
  if ($("seqf")) $("seqf").onsubmit = async ev => {
    ev.preventDefault();
    done(await creerSequence({ episode_id: courant, numero: parseInt($("qN").value, 10), decor: $("qD").value.trim() || null, int_ext: $("qIE").value, jour_nuit: $("qJN").value, resume: $("qR").value.trim() || null, duree: versInterval($("qT").value) }));
  };
  el.onclick = async ev => {
    const t = ev.target;
    if (t.dataset.delEl) return done(await supprElement(+t.dataset.delEl));
    if (t.dataset.delSeq && confirmer(t)) return done(await supprSequence(+t.dataset.delSeq));
  };
  el.onkeydown = async ev => {
    const sid = ev.target.dataset?.lib; if (!sid || ev.key !== "Enter") return;
    ev.preventDefault();
    const raw = ev.target.value.trim(); if (!raw) return;
    const m = /^(.*?)\s*[×x]\s*(\d+)$/.exec(raw);
    done(await creerElement({ sequence_id: +sid, categorie: el.querySelector(`[data-cat="${sid}"]`).value, libelle: m ? m[1] : raw, quantite: m ? +m[2] : 1 }));
  };
}
// Double clic de confirmation (pas de confirm() bloquant)
function confirmer(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = "Sûr ?"; setTimeout(() => { delete b.dataset.sure; b.textContent = "×"; }, 3000); return false; }
