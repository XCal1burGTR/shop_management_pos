import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Content Security Policy for the packaged app only (the dev server needs inline scripts).
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'";
const cspPlugin = () => ({
  name: 'retailos-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}">`),
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), cspPlugin()],
  base: './',
  build: {
    outDir: 'dist', // React build output
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  }
})
