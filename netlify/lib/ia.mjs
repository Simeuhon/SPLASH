// Client Anthropic selon la façon dont la clé est acceptée :
//   x_api_key : en-tête « x-api-key » (clé API classique de la console)
//   bearer    : en-tête « Authorization: Bearer » (envoi par défaut de cette version du SDK)
import Anthropic from "@anthropic-ai/sdk";
export const MODES = ["x_api_key", "bearer"];
export const clientIA = (cle, mode, opts = {}) => mode === "bearer"
  ? new Anthropic({ apiKey: cle, ...opts })
  : new Anthropic({ apiKey: null, authToken: null, defaultHeaders: { "x-api-key": cle }, ...opts });
export { Anthropic };
