// Which model answers and how hard it thinks. The choices are the ones the
// user's own account offers, in OpenAI's order.

import { Check as CheckIcon, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { selectModel, type ChatGptView } from '../../../core/chatgpt'
import { t } from '../i18n'
import { useStore, type ProviderStatus } from '../store'

const EFFORT_NAMES: Record<string, string> = { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }

export function ModelPicker({ view, clis }: { view: ChatGptView | null; clis: ProviderStatus[] }) {
  const { doc, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { chatProvider, chatModels, chatEfforts } = doc.settings
  const onPlan = chatProvider === 'chatgpt'
  const session = view?.session
  const models = session?.state === 'ready' && session.catalog.state === 'loaded' ? session.catalog.models : []
  const choice = selectModel(models, chatModels.chatgpt, chatEfforts.chatgpt)
  const cli = clis.find((p) => p.id === chatProvider)

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      // What had the focus may be gone with the menu, and the next Escape belongs to the chat.
      ref.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])

  const setModel = (id: string) => dispatch({ type: 'settings/update', patch: { chatModels: { ...chatModels, [chatProvider]: id } } })
  const setEffort = (effort: string) => dispatch({ type: 'settings/update', patch: { chatEfforts: { ...chatEfforts, chatgpt: effort } } })
  const cliModel = cli?.models.find((m) => m.id === (chatModels[chatProvider] ?? '')) ?? cli?.models[0]
  const shown = choice && (choice.effort ?? choice.model.defaultEffort)
  const level = choice && shown ? choice.model.efforts.indexOf(shown) : -1

  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <button type="button" className="model-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={t('Model and intensity')} onClick={() => setOpen(!open)}>
        <span>{onPlan ? (choice?.model.name ?? 'ChatGPT') : (cli?.name ?? chatProvider)}</span>
        <em>{onPlan ? choice && t(shown ? EFFORT_NAMES[shown] : 'Automatic') : cliModel?.id && t(cliModel.id)}</em>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="model-menu" role="dialog" aria-label={t('Model and intensity')}>
          <div className="account">
            <b>{onPlan ? t('ChatGPT') : cli?.name}</b>
            <span>{onPlan ? (session && 'account' in session ? session.account.label : t('Not signed in')) : cli?.version}</span>
          </div>
          {onPlan && choice && (
            <div className="effort">
              <p>
                {t('Intensity')} <b>{choice.effort ? t(EFFORT_NAMES[choice.effort]) : shown ? t('Automatic ({level})', { level: t(EFFORT_NAMES[shown]).toLowerCase() }) : t('Automatic')}</b>
              </p>
              <div className="effort-steps" role="group" aria-label={t('Intensity')}>
                {choice.model.efforts.map((e, i) => (
                  <button key={e} type="button" className={i <= level ? 'on' : undefined} aria-pressed={e === choice.effort} aria-label={t(EFFORT_NAMES[e])} title={e === choice.effort ? t('{level}. Press again for automatic.', { level: t(EFFORT_NAMES[e]) }) : t(EFFORT_NAMES[e])} onClick={() => setEffort(e === choice.effort ? '' : e)} />
                ))}
              </div>
            </div>
          )}
          <div className="models" role="radiogroup" aria-label={t('Model')}>
            {(onPlan ? models.map((m) => ({ id: m.slug, label: m.name })) : (cli?.models ?? [])).map((m) => {
              const on = m.id === (onPlan ? choice?.model.slug : cliModel?.id)
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setModel(m.id)}>
                  {t(m.label)}
                  {on && <CheckIcon size={15} />}
                </button>
              )
            })}
            {onPlan && !choice && <p>{session?.state === 'ready' ? t('Loading your models…') : t('Sign in to see your models.')}</p>}
          </div>
          {[{ id: 'chatgpt', name: 'ChatGPT' }, ...clis.filter((p) => p.installed)].length > 1 && (
            <div className="models" role="radiogroup" aria-label={t('Assistant to use')} style={{ marginTop: 16 }}>
              {[{ id: 'chatgpt', name: 'ChatGPT' }, ...clis.filter((p) => p.installed)].map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === chatProvider} onClick={() => dispatch({ type: 'settings/update', patch: { chatProvider: p.id } })}>
                  {p.name}
                  {p.id === chatProvider && <CheckIcon size={15} />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
