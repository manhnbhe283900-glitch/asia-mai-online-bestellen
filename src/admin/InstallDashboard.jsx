import React, { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Dialog, Button } from './ui'
import { t } from './i18n'

export function InstallDashboard() {
  const [open, show] = useState(false)
  const [installed, done] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  )
  useEffect(() => {
    function installed() {
      done(true)
      show(false)
      delete window.maiInstallPrompt
    }
    window.addEventListener('appinstalled', installed)
    return () => window.removeEventListener('appinstalled', installed)
  }, [])
  if (installed) return null
  async function install() {
    const prompt = window.maiInstallPrompt
    if (prompt) {
      delete window.maiInstallPrompt
      try {
        await prompt.prompt()
        const choice = await prompt.userChoice
        if (choice.outcome === 'accepted') return
      } catch {
        /* Some browsers require installation from the browser menu. */
      }
    }
    show(true)
  }
  return (
    <>
      <button type="button" onClick={install}>
        <Download size={18} />
        {t('App installieren')}
      </button>
      {open && (
        <Dialog
          title={t('App installieren')}
          onClose={() => show(false)}
          actions={
            <Button tone="primary" onClick={() => show(false)}>
              {t('Schließen')}
            </Button>
          }
        >
          <div className="aInline">
            <img src="/dashboard-192.png" width="56" height="56" alt="" />
            <strong>ASIA MAI</strong>
          </div>
          <p>
            <b>Windows · Edge / Chrome</b>
            <br />
            {t(
              'Im Browsermenü „Apps“ oder „Speichern und teilen“ öffnen und diese Seite als App installieren. Eine Desktopverknüpfung erstellen.',
            )}
          </p>
          <p>
            <b>iPhone · Safari</b>
            <br />
            {t(
              '„Teilen“ und „Zum Home-Bildschirm“ wählen. „Als Web-App öffnen“ aktivieren, falls angezeigt.',
            )}
          </p>
          <p>
            <b>Android · Chrome</b>
            <br />
            {t('Im Menü ⋮ auf „Zum Startbildschirm hinzufügen“ und dann auf „Installieren“ tippen.')}
          </p>
          <p className="aHint">
            {t(
              'Die private Adresse nur auf eigenen Geräten speichern. Am Tresen die App geöffnet lassen und den Ton prüfen.',
            )}
          </p>
        </Dialog>
      )}
    </>
  )
}
