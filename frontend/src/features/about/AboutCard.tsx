import { useQuery } from '@tanstack/react-query'
import { updatesApi } from '../../api/updates'
import { SOURCE_URL, SUPPORT_LINKS } from '../../config/links'
import { t } from '../../i18n'
import { withBase } from '../../config/env'

export default function AboutCard() {
  const { data } = useQuery({ queryKey: ['about'], queryFn: updatesApi.about, staleTime: Infinity })
  return (
    <section className="account-card">
      <h2>{t('O aplikacji')}</h2>
      <p>OpenTravels {data?.version}. {t('Wolne oprogramowanie na licencji AGPL-3.0.')} <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('Kod źródłowy')}</a></p>
      <p>{t('Aplikacja jest darmowa. Jeśli Ci się przydaje, możesz wesprzeć jej rozwój.')}</p>
      <div className="about-links">
        <a className="btn-secondary tour-link" href={withBase('/tour')}>{t('Obejrzyj prezentację')}</a>
        {SUPPORT_LINKS.map(l => <a key={l.name} className="btn-secondary" href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>)}
      </div>
    </section>
  )
}
