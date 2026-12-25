import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Escribe en sw.js la lista de archivos de esta compilación, para que la app abra entera sin internet.
const archivosSinInternet = () => {
  let salida
  return {
    name: 'takana-sw',
    apply: 'build',
    configResolved(c) { salida = resolve(c.root, c.build.outDir) },
    closeBundle() {
      const sw = join(salida, 'sw.js')
      const archivos = ['/index.html', '/manifest.webmanifest', '/icono.svg', '/icono-192.png', '/tema.js',
        ...readdirSync(join(salida, 'assets')).filter((f) => /\.(js|css|woff2)$/.test(f)).map((f) => `/assets/${f}`)]
      const version = createHash('sha1').update(archivos.join() + readFileSync(join(salida, 'index.html'))).digest('hex').slice(0, 10)
      writeFileSync(sw, readFileSync(sw, 'utf8').replace("'desarrollo'", `'${version}'`).replace('ARCHIVOS = []', `ARCHIVOS = ${JSON.stringify(archivos)}`))
    }
  }
}

// `vite preview` manda las mismas cabeceras que Vercel, para que las pruebas (e2e) corran con la
// política de seguridad puesta. Si la API es otra (VITE_API_URL), se permite ésa.
const cabeceras = () => {
  const lista = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).headers[0].headers
  const api = process.env.VITE_API_URL
  return Object.fromEntries(lista.map(({ key, value }) => [key, api ? value.replaceAll('https://posapi.matidevs.site', api) : value]))
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), archivosSinInternet()],
  server: {
    port: 3000,
    host: true,
    // Permite acceder desde cualquier host (IP de red local, túneles de ngrok, etc.)
    allowedHosts: true,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/static': { target: 'http://localhost:8000', changeOrigin: true }
    }
  },
  preview: { headers: cabeceras() },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'icons': ['lucide-react'],
          'scanner': ['html5-qrcode']
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    restoreMocks: true,
    clearMocks: true
  }
})
