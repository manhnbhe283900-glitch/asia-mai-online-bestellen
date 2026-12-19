import { readFileSync } from 'node:fs'

// The secret path is supplied only at runtime. Neither Vite assets nor the public
// shop HTML/manifest should contain a link to the dashboard.
export function dashboard(app, path) {
  if (!path) return
  if (!/^\/[0-9a-f]{48}$/.test(path)) throw Error('ADMIN_PATH ungültig.')
  const base = path + '/'
  function privateHeaders(req, res, next) {
    if (!req.path.startsWith(path)) return next('route')
    res.set({
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    })
    next()
  }
  app.get(path, privateHeaders, (req, res) => {
    if (req.path === path) return res.redirect(307, base)
    const html = readFileSync('dist/index.html', 'utf8')
      .replace('<html lang="de">', '<html lang="de" data-dashboard="true">')
      .replace(/<title>[^<]*<\/title>/, '<title>ASIA MAI · Verwaltung</title>')
      .replace(/<meta\s+name="description"[^>]*>/, '')
      .replace(
        /<link rel="icon"[^>]*>/,
        `<link rel="icon" href="/dashboard-192.png">
        <link rel="apple-touch-icon" sizes="180x180" href="/dashboard-180.png">
        <link rel="manifest" href="${base}app.webmanifest">
        <meta name="apple-mobile-web-app-title" content="ASIA MAI">
        <meta name="mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-capable" content="yes">`,
      )
    res.type('html').send(html)
  })
  app.get(base + 'app.webmanifest', privateHeaders, (req, res) => {
    res.type('application/manifest+json').send(
      JSON.stringify({
        id: base,
        start_url: base,
        scope: base,
        display: 'standalone',
        name: 'ASIA MAI',
        short_name: 'ASIA MAI',
        lang: 'de',
        description: 'Bestellungen und Restaurant verwalten',
        theme_color: '#242624',
        background_color: '#f7f6f3',
        icons: [192, 512].map((size) => ({
          src: '/dashboard-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      }),
    )
  })
  // Network only. Never serve a saved order, session, or online status when offline.
  app.get(base + 'worker.js', privateHeaders, (_req, res) => {
    res
      .type('application/javascript')
      .send(
        "self.addEventListener('fetch', e => { if(e.request.mode==='navigate') e.respondWith(fetch(e.request)) })",
      )
  })
}
