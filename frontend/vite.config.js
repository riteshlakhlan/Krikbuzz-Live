import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// After a production build, inject the emitted JS/CSS assets into the service
// worker precache list so the app shell works offline.
function precacheServiceWorker() {
  return {
    name: 'krikbuzz-precache-sw',
    apply: 'build',
    closeBundle() {
      const distDir = resolve(__dirname, 'dist')
      const swPath = resolve(__dirname, 'public', 'sw.js')
      const swOriginal = readFileSync(swPath, 'utf8')
      if (!swOriginal.includes('__PRECACHE_ASSETS__')) return

      const assets = []
      const walk = (dir) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = resolve(dir, entry.name)
          if (entry.isDirectory()) walk(full)
          else if (/\.(js|css)$/.test(entry.name)) assets.push('/' + relative(distDir, full).split('\\').join('/'))
        }
      }
      if (readdirSync(distDir, { withFileTypes: true }).some((e) => e.isDirectory())) {
        walk(distDir)
      }

      const unique = [...new Set(assets)].sort()
      const injected = unique.map((a) => `  "${a}",`).join('\n')
      const sw = swOriginal.replace('  /* __PRECACHE_ASSETS__ */', injected)
      // Emit the precached SW into dist/ and reset the public template for next build.
      const distSw = resolve(distDir, 'sw.js')
      writeFileSync(distSw, sw)
      writeFileSync(swPath, swOriginal)
      console.log(`[precache-sw] precached ${unique.length} assets: ${unique.join(', ')}`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), precacheServiceWorker()],
})