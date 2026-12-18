// Libellés et couleurs des valeurs de la base.
export const M4 = { a_definir: "À définir", accepte: "Accepté", a_retravailler: "À retravailler", refuse: "Refusé", pas_presente: "Pas présenté" };
export const FTV = { pas_envoye: "Pas envoyé", envoye: "Envoyé", en_lecture: "En lecture", accepte: "Accepté", a_retravailler: "À retravailler", pour_plus_tard: "Pour plus tard", refuse: "Refusé" };
export const ETAPE = { idee: "Idée", pitch: "Pitch", script: "Script", a_tourner: "À tourner", montage: "Montage", diffuse: "Diffusé" };
export const ETAPES = Object.keys(ETAPE);  // ordre des colonnes
export const ROLE = { admin: "Admin", prod: "Prod M4", auteur: "Auteur·e", ftv: "FTV" };
export const INVIT = { demandee: "Demandée", envoyee: "Envoyée", acceptee: "Acceptée", refusee: "Refusée", annulee: "Annulée" };
export const SESSION = { a_planifier: "À planifier", planifiee: "Planifiée", confirmee: "Confirmée", tournee: "Tournée", annulee: "Annulée" };
export const CAT = { role: "Rôle", figuration: "Figuration", decor: "Décor", accessoire: "Accessoire", costume: "Costume", maquillage: "Maquillage", vehicule: "Véhicule", effet: "Effet", son: "Son", autre: "Autre" };
export const CAT_PL = { role: "rôles", figuration: "figurants", decor: "décors", accessoire: "accessoires", costume: "costumes", maquillage: "maquillage", vehicule: "véhicules", effet: "effets", son: "son", autre: "autres" };
export const VIS = { interne: "Interne M4", auteur: "+ auteur·e" };  // FTV ne voit que ses propres notes

// classe de pastille (reprend les couleurs de la maquette)
const CLS = { accepte: "A", refuse: "R", a_retravailler: "W", pour_plus_tard: "L", en_lecture: "E", envoye: "S", pas_presente: "P", pas_envoye: "_", a_definir: "Q",
  confirmee: "A", planifiee: "E", a_planifier: "_", tournee: "L", annulee: "R" };
export const cls = v => "c" + (CLS[v] || "_");
export const FTV_DECISIONS = ["accepte", "a_retravailler", "pour_plus_tard", "refuse"];
export const BAR = { pas_envoye: "var(--rule)", envoye: "var(--rd)", en_lecture: "var(--rd)", accepte: "var(--ok)", a_retravailler: "var(--wk)", pour_plus_tard: "var(--lt)", refuse: "var(--no)" };
