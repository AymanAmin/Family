import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import releases from './src/whats-new.json'

/** Puts the newest entries of src/whats-new.json in the page, so a running older build can tell people what an update brings. */
const whatsNew = (): Plugin => ({
  name: 'whats-new',
  transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'application/json', id: 'whats-new' }, children: JSON.stringify(releases.slice(0, 5)).replace(/</g, '\\u003c'), injectTo: 'body' }],
})

export default defineConfig(({ mode }) => ({
  plugins: [react(), whatsNew()],
  base: mode === 'production' ? '/Family/' : '/',
  build: {
    sourcemap: true,
    target: 'es2022',
  },
}))
