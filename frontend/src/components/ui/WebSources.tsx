import { Globe2 } from '../icons/symbols'
import { t } from '../../i18n'

const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/** Web pages an AI answer is based on. */
export default function WebSources({ sources }: { sources: Array<{ url: string; title: string }> }) {
  return (
    <div className="web-sources">
      <span className="web-sources__label"><Globe2 size={14} />{t('Strony z internetu')}</span>
      {sources.filter(s => /^https?:\/\//.test(s.url)).map(s => (
        <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
          <b>{host(s.url)}</b>{s.title !== host(s.url) && <span>{s.title}</span>}
        </a>
      ))}
    </div>
  )
}
