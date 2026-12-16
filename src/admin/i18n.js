import vi from './vi.json'
const preference = 'asia-mai-admin-language'
export let language = 'de'
try {
  if (localStorage.getItem(preference) === 'vi') language = 'vi'
} catch {}
export function chooseLanguage(next) {
  language = next === 'vi' ? 'vi' : 'de'
  try {
    localStorage.setItem(preference, language)
  } catch {}
  window.dispatchEvent(new Event('adminlanguage'))
}
export function t(text) {
  if (language !== 'vi' || !text) return text
  const key = text.trim()
  if (key.startsWith('Eingabe ungültig. Bitte prüfen Sie das Feld ')) {
    const path = key.slice('Eingabe ungültig. Bitte prüfen Sie das Feld '.length, -1)
    return (
      'Dữ liệu không hợp lệ. Hãy kiểm tra ' +
      path
        .split(' → ')
        .map((k) => vi['field.' + k] || k)
        .join(' → ') +
      '.'
    )
  }
  return Object.hasOwn(vi, key) ? text.replace(key, () => vi[key]) : text
}
export function confirmAction(question) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'aConfirm'
    dialog.setAttribute('aria-label', question)
    const message = document.createElement('p')
    message.textContent = question
    dialog.append(message)
    for (const [text, answer] of [
      [t('Abbrechen'), 'no'],
      [t('Bestätigen'), 'yes'],
    ]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = answer === 'yes' ? 'aBtn primary' : 'aBtn'
      button.textContent = text
      button.onclick = () => dialog.close(answer)
      dialog.append(button)
    }
    dialog.onclose = () => {
      dialog.remove()
      resolve(dialog.returnValue === 'yes')
    }
    document.querySelector('.admin').append(dialog)
    dialog.showModal()
  })
}
export function fieldError(e) {
  const element = e.target
  if (!element.validity) return
  const v = element.validity
  const msg = v.valueMissing
    ? 'Bitte dieses Feld ausfüllen.'
    : v.rangeUnderflow
      ? 'Mindestwert'
      : v.rangeOverflow
        ? 'Höchstwert'
        : 'Bitte Eingabe prüfen.'
  element.setCustomValidity(
    t(msg) + (v.rangeUnderflow ? ' ' + element.min : v.rangeOverflow ? ' ' + element.max : ''),
  )
}
