// Pages opened every day. They open in the browser.

import { X } from 'lucide-react'
import { useState } from 'react'
import { parseLink, readLinks } from '../../../core/links'
import { t } from '../i18n'
import { api } from '../store'
import { CommitInput, IconButton } from '../ui'
import { Empty, useConfig, type WidgetProps } from './parts'

export function Links({ w, configuring, onConfigure }: WidgetProps) {
  const setConfig = useConfig(w)
  const links = readLinks(w.config)
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)

  if (configuring)
    return (
      <div className="w-config">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const link = parseLink(text)
            setWrong(!link)
            if (!link) return
            setConfig({ links: [...links, link] })
            setText('')
          }}
        >
          <input
            autoFocus
            value={text}
            placeholder={t('Paste a web address')}
            aria-label={t('Web address')}
            aria-invalid={wrong}
            onChange={(e) => {
              setText(e.target.value)
              setWrong(false)
            }}
          />
          {wrong && <p role="alert">{t('That is not a web address.')}</p>}
        </form>
        {links.map((l, i) => (
          <div key={l.url + i} className="link-edit">
            <CommitInput value={l.title} aria-label={t('Name of {url}', { url: l.url })} title={l.url} onCommit={(title) => setConfig({ links: links.map((x, j) => (j === i ? { ...x, title } : x)) })} />
            <IconButton label={t('Remove {name}', { name: l.title })} onClick={() => setConfig({ links: links.filter((_, j) => j !== i) })}>
              <X size={14} />
            </IconButton>
          </div>
        ))}
      </div>
    )
  if (!links.length) return <Empty action={{ label: t('Add a link'), onSelect: onConfigure }}>{t('No links yet.')}</Empty>
  return (
    <ul className="links">
      {links.map((l, i) => (
        <li key={l.url + i}>
          <button type="button" title={l.url} onClick={() => api.openExternal(l.url)}>
            <i aria-hidden="true">{l.title.charAt(0)}</i>
            <span>{l.title}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
