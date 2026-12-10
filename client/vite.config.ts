import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// CSP du build servi par `vite preview` (seul mode exposé via ngrok). Le
// script inline d'index.html (filet d'erreur au chargement) est autorisé par
// son empreinte, recalculée ici pour rester juste s'il est modifié.
// En prod, l'hébergeur du client doit renvoyer ce même en-tête.
const inlineScript = readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? ''
const inlineScriptHash = createHash('sha256').update(inlineScript).digest('base64')
const securityHeaders = (serverUrl: string) => ({
  'Content-Security-Policy': [
    "default-src 'self'",
    `script-src 'self' 'sha256-${inlineScriptHash}'`,
    // MUI (emotion) injecte ses styles en ligne.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    // Images de thèmes : URL libres saisies par les créateurs.
    "img-src 'self' data: blob: https: http:",
    `connect-src 'self' ws: wss: ${serverUrl}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      // Hors de client/, shared-types n'était pas surveillé : une modification restait invisible
      // (ancien code servi, export « introuvable ») jusqu'au redémarrage de Vite.
      name: 'surveiller-shared-types',
      configureServer(server) {
        server.watcher.add(fileURLToPath(new URL('../shared-types', import.meta.url)))
      },
    },
  ],
  resolve: {
    alias: {
      // Doit rester aligné avec les "paths" de tsconfig.app.json.
      'shared-types': fileURLToPath(new URL('../shared-types/index.ts', import.meta.url)),
    },
  },
  server:{
    port: 5180,
    // Transforme l'app (et pré-optimise ses dépendances) dès le démarrage,
    // plutôt qu'à la première visite : évite un premier chargement de 15 s.
    warmup: { clientFiles: ['./src/main.tsx', './src/PlayRoutes.tsx'] },
    host: true, // écoute sur toutes les interfaces (LAN + tunnel ngrok)
    allowedHosts: [
      'localhost',
      '127.0.0.1',
      '.ngrok-free.app',
      '.ngrok-free.dev',
      '.ngrok.io',
    ],
    // Nécessaire pour que le HMR fonctionne à travers le tunnel ngrok (wss, sans port explicite)
    hmr: process.env.VITE_HMR_HOST
      ? {
          host: process.env.VITE_HMR_HOST,
          port: 443,
          protocol: 'wss',
        }
      : undefined,
    proxy: {
      // Préfixe réservé (aucune route React ne doit commencer par /local-api) :
      // permet aux clients distants (via ngrok/LAN) d'atteindre l'API sans CORS,
      // en passant par le même serveur Vite que celui qui sert la page.
      '/local-api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/local-api/, ''),
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  // `vite preview` sert le build de prod (dist/) : même besoin de proxy que
  // le serveur dev pour tester ce bundle à travers ngrok/LAN sans CORS.
  preview: {
    headers: securityHeaders(loadEnv(mode, process.cwd(), '').VITE_SERVER_URL ?? ''),
    port: 5182,
    host: true,
    allowedHosts: [
      'localhost',
      '127.0.0.1',
      '.ngrok-free.app',
      '.ngrok-free.dev',
      '.ngrok.io',
    ],
    proxy: {
      '/local-api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/local-api/, ''),
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
}))
