export async function api(path, body, method = body === undefined ? 'GET' : 'POST', signal) {
  const options = { method, signal, cache: 'no-store', credentials: 'same-origin' }
  if (body instanceof FormData) options.body = body
  else if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetch('/api/admin/' + path, options)
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Der Server ist nicht erreichbar. Bitte Verbindung prüfen.')
  }
  const json = await response.json().catch(() => null)
  if (!response.ok || !json) {
    const error = new Error(json?.error || 'Anfrage fehlgeschlagen. Bitte erneut versuchen.')
    error.status = response.status
    if (response.status === 401 && path !== 'login') window.dispatchEvent(new Event('sessionexpired'))
    throw error
  }
  return json
}
