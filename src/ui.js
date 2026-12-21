import { M4, FTV, SESSION, cls } from "./labels.js";

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const chipT = (pre, v, dict) => `<span class="chip ${cls(v)}">${pre} · ${esc(dict[v] || v || "—")}</span>`;
// Pastille « V2 dépouillé » (orange si une version plus récente du texte existe).
export const chipDep = d => d ? `<span class="chip ${d.aRevoir ? "cW" : "cA"}" title="${d.aRevoir ? "Une V" + d.derniere + " existe : dépouillement à revoir" : "Version du texte dépouillée"}">${esc(d.libelle)}${d.aRevoir ? " · V" + d.derniere + " à revoir" : ""}</span>` : "";
export const chip = (v, dict = FTV) => `<span class="chip ${cls(v)}">${esc(dict[v] || M4[v] || SESSION[v] || v || "—")}</span>`;

// Dates : la base renvoie "2026-12-18" (date) ou un horodatage ISO.
const local = s => { if (!s) return null; if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split("-"); return new Date(+y, m - 1, +d); } return new Date(s); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const fd = s => s ? local(s).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "";
export const fdl = s => s ? local(s).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "";
export const fdt = s => s ? local(s).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
export const days = (a, b) => Math.round(((b ? local(b) : local(today())) - local(a)) / 864e5);
export const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function toast(t, bad) {
  const e = $("toast"); e.textContent = t; e.style.background = bad ? "var(--brick)" : ""; e.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove("on"), bad ? 5000 : 2200);
}
// Exécute une écriture, affiche l'erreur en clair si la base refuse.
export async function run(p, okMsg) {
  try { const r = await p; if (r?.error) throw r.error; if (okMsg) toast(okMsg); return r?.data ?? true; }
  catch (e) { console.error(e); toast("Refusé : " + (e.message || e), true); return null; }
}

// Lien d'export PDF d'un Google Doc (version du moment ; onglet conservé s'il est précisé).
// Il faut avoir accès au doc avec son compte Google pour que le téléchargement marche.
export function pdfGoogle(url) {
  const m = /docs\.google\.com\/document\/d\/([\w-]+)/.exec(url || "");
  if (!m) return null;
  const tab = /[?&]tab=(t\.[\w-]+)/.exec(url)?.[1];
  return `https://docs.google.com/document/d/${m[1]}/export?format=pdf${tab ? "&tab=" + tab : ""}`;
}
// Boutons « Ouvrir ↗ » + « PDF ↓ » pour un lien Google Doc.
export const boutonsDoc = (url, nom) => url ? `<a class="btn ghost mini" href="${esc(url)}" target="_blank" rel="noopener">${nom} ↗</a>${pdfGoogle(url)
  ? `<a class="btn ghost mini" href="${esc(pdfGoogle(url))}" target="_blank" rel="noopener" title="Télécharger la version actuelle en PDF">PDF ↓</a>` : ""}` : "";
