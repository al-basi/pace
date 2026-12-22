// The pages in the links widget. They live in the widget's config, which is free-form, so they are checked when read.

export interface Link {
  url: string
  title: string
}

/** "www.nrk.no/sport" to a link named "Nrk". Null when it is not a web address. */
export function parseLink(text: string): Link | null {
  const raw = text.trim()
  if (!raw || /\s/.test(raw)) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol) || !(url.hostname.includes('.') || url.hostname === 'localhost')) return null
  const name = url.hostname.replace(/^www\./, '').split('.')[0]
  return { url: url.href, title: name.charAt(0).toUpperCase() + name.slice(1) }
}

export function readLinks(config: Record<string, unknown>): Link[] {
  if (!Array.isArray(config.links)) return []
  return config.links.flatMap((l: unknown) => {
    const { url, title } = (l ?? {}) as Partial<Record<keyof Link, unknown>>
    const link = typeof url === 'string' ? parseLink(url) : null
    return link ? [{ url: link.url, title: typeof title === 'string' && title.trim() ? title.trim() : link.title }] : []
  })
}
