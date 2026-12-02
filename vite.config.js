import { Buffer } from 'node:buffer'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = dirname(fileURLToPath(import.meta.url))

const apiRoutes = {
  '/api/weather': 'api/weather.js',
  '/api/comparisons': 'api/comparisons.js',
  '/api/preferences': 'api/preferences.js',
  '/api/wardrobe': 'api/wardrobe.js',
  '/api/trips': 'api/trips.js',
  '/api/auth/register': 'api/auth/register.js',
  '/api/auth/login': 'api/auth/login.js',
  '/api/auth/logout': 'api/auth/logout.js',
  '/api/auth/me': 'api/auth/me.js',
}

function weatherWearDevApi() {
  return {
    name: 'weatherwear-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const requestUrl = new URL(req.url ?? '/', 'http://localhost')
        const route = apiRoutes[requestUrl.pathname]
        if (!route) {
          next()
          return
        }

        try {
          const handlerModule = await import(pathToFileURL(join(root, route)).href)
          req.query = Object.fromEntries(requestUrl.searchParams)

          if (req.method === 'POST' || req.method === 'PUT') {
            const chunks = []
            for await (const chunk of req) {
              chunks.push(chunk)
            }
            const raw = Buffer.concat(chunks).toString('utf8')
            if (!raw) {
              req.body = {}
            } else {
              try {
                req.body = JSON.parse(raw)
              } catch {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Request body must be valid JSON.' }))
                return
              }
            }
          }

          res.status = (code) => {
            res.statusCode = code
            return res
          }
          res.json = (payload) => {
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
          }

          await handlerModule.default(req, res)
        } catch (error) {
          console.error('dev API error:', error.message)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({ error: 'Request failed. Please try again later.' }),
            )
          }
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), weatherWearDevApi()],
})
