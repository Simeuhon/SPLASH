// Client Anthropic selon la façon dont la clé est acceptée :
//   x_api_key : en-tête « x-api-key » (clé API classique de la console)
//   bearer    : en-tête « Authorization: Bearer » (envoi par défaut de cette version du SDK)
import Anthropic from "@anthropic-ai/sdk";
export const MODES = ["x_api_key", "bearer"];
// Adresse fixée : Netlify place ANTHROPIC_BASE_URL sur sa propre passerelle IA (/.netlify/ai),
// qui refuse nos clés. On parle directement à l'API d'Anthropic.
const API = "https://api.anthropic.com";
export const clientIA = (cle, mode, opts = {}) => mode === "bearer"
  ? new Anthropic({ baseURL: API, apiKey: cle, ...opts })
  : new Anthropic({ baseURL: API, apiKey: null, authToken: null, defaultHeaders: { "x-api-key": cle }, ...opts });
export { Anthropic };
