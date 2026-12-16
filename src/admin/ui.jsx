import { t, language, confirmAction, chooseLanguage } from './i18n'
import { createPortal } from 'react-dom'
import React, { useEffect, useRef, useState } from 'react'
import { X, Search, Trash2, ArrowDown, ArrowUp } from 'lucide-react'

const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const stamp = Object.fromEntries(
  ['vi', 'de'].map((lang) => [
    lang,
    new Intl.DateTimeFormat(lang, {
      timeZone: 'Europe/Berlin',
      dateStyle: 'short',
      timeStyle: 'short',
    }),
  ]),
)
const day = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short' })

export const euro = (value) => (Number.isInteger(value) ? currency.format(value / 100) : '–')
export const date = (value) => stamp[language].format(new Date(value))
export const today = (value) => day.format(new Date(value)) === day.format(new Date())

export function Button({ icon: Icon, children, tone = '', title, ...rest }) {
  return (
    <button
      type="button"
      className={'aBtn ' + tone + (children ? '' : ' aIcon')}
      title={title}
      aria-label={title}
      {...rest}
    >
      {Icon && <Icon aria-hidden="true" size={17} />}
      {children}
    </button>
  )
}
export function SearchBox({ value, set, placeholder }) {
  return (
    <label className="aSearch">
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => set(e.target.value)}
        aria-label={placeholder}
        placeholder={placeholder}
      />
    </label>
  )
}
export function Field({ label, value, set, textarea = false, ...props }) {
  const Input = textarea ? 'textarea' : 'input'
  return (
    <label className="aLabel">
      {label}
      <Input value={value ?? ''} onChange={(e) => set(e.target.value)} {...props} />
    </label>
  )
}
export function Toggle({ label, value, set, disabled }) {
  return (
    <label className="aToggle">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={!!value}
        onChange={(e) => set(e.target.checked)}
        disabled={disabled}
      />
      <span aria-hidden="true" />
      {label}
    </label>
  )
}
export function Amount({ label, value, set, optional = false, zero = false }) {
  const format = (n) => (Number.isInteger(n) ? (n / 100).toFixed(2).replace('.', ',') : '')
  const [text, setText] = useState(null)
  const shown = text ?? format(value)
  const valid = (s) => /^\d{1,6}([.,]\d{1,2})?$/.test(s) && (zero || Number(s.replace(',', '.')) > 0)
  const invalid = !valid(shown) && !(optional && !shown)
  return (
    <label className="aLabel">
      {label}
      <span className="aPrice">
        <input
          value={shown}
          aria-label={label}
          aria-invalid={invalid}
          placeholder="0,00"
          inputMode="decimal"
          maxLength="9"
          required={!optional}
          pattern={zero ? '[0-9]{1,6}([.,][0-9]{1,2})?' : '(?!0+([.,]0+)?$)[0-9]{1,6}([.,][0-9]{1,2})?'}
          onChange={(e) => {
            const s = e.target.value
            setText(s)
            set(valid(s) ? Math.round(Number(s.replace(',', '.')) * 100) : null)
          }}
          onBlur={() => {
            if (!invalid) setText(null)
          }}
        />
        <span>€</span>
      </span>
      {invalid && <span className="aError">{t('Bitte einen gültigen Betrag eingeben.')}</span>}
    </label>
  )
}
export function Dialog({ title, onClose, children, actions, wide, onSubmit, subtitle }) {
  const ref = useRef(null)
  const heading = React.useId()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className={'aDialog' + (wide ? ' aWide' : '')}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onSubmit?.()
        }}
      >
        <div className="aDialogHead">
          <div>
            {subtitle && <span className="aKicker">{subtitle}</span>}
            <h2 id={heading}>{title}</h2>
          </div>
          <Button tone="aQuickLang" onClick={() => chooseLanguage(language === 'de' ? 'vi' : 'de')}>
            {language === 'de' ? 'Tiếng Việt' : 'Deutsch'}
          </Button>
          <Button title={t('Schließen')} icon={X} onClick={onClose} tone="quiet" />
        </div>
        <div className="aDialogBody aStack">{children}</div>
        {actions && <div className="aActions">{actions}</div>}
      </form>
    </dialog>,
    document.querySelector('.admin'),
  )
}
export function Remove({ onRemove, label = t('Eintrag löschen'), confirm }) {
  return (
    <Button
      icon={Trash2}
      tone="quiet danger"
      title={label}
      onClick={async () => {
        if (!confirm || (await confirmAction(confirm))) onRemove()
      }}
    />
  )
}
export function Move({ index, length, move }) {
  return (
    <div className="aMove">
      <Button
        title={t('Nach oben')}
        icon={ArrowUp}
        disabled={index === 0}
        tone="quiet"
        onClick={() => move(index, index - 1)}
      />
      <Button
        title={t('Nach unten')}
        icon={ArrowDown}
        disabled={index >= length - 1}
        tone="quiet"
        onClick={() => move(index, index + 1)}
      />
    </div>
  )
}
export function swap(array, from, to) {
  if (
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 0 &&
    to >= 0 &&
    from < array.length &&
    to < array.length
  ) {
    array.splice(to, 0, array.splice(from, 1)[0])
  }
}
