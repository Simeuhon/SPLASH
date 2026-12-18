import { defineConfig } from "vite";

// En local uniquement : LOCAL_API=1 redirige l'API vers un PostgREST de test.
export default defineConfig({
  server: process.env.LOCAL_API ? { proxy: { "/rest/v1": { target: "http://localhost:3000", rewrite: p => p.replace(/^\/rest\/v1/, "") } } } : {},
});
