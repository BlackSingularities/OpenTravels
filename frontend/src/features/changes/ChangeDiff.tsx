import { fieldLabel, fieldValueLabel } from '../../config/entityFields'
import { t } from '../../i18n'

type Data = Record<string, unknown>

function flatten(data: Data, prefix = ''): Array<{ key: string; value: unknown }> {
  return Object.entries(data ?? {}).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object' && !Array.isArray(value) ? flatten(value as Data, path) : [{ key: path, value }]
  })
}

function valueAt(data: Data | null | undefined, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => (
    current && typeof current === 'object' ? (current as Data)[key] : undefined
  ), data)
}

function display(value: unknown, key: string, section: string): string {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'string') value = fieldValueLabel(key, section, value)
  if (Array.isArray(value)) return value.length ? value.map(v => typeof v === 'object' ? JSON.stringify(v) : String(v)).join(', ') : '—'
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) return value.slice(0, 16).replace('T', ' ')
  if (typeof value === 'boolean') return value ? t('Tak') : t('Nie')
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** Field by field: the new value, and for an update the one it replaces. */
export default function ChangeDiff({ change, changedOnly }: {
  change: { section: string; action: string; data: Data; before?: Data | null }
  changedOnly?: boolean
}) {
  const isUpdate = change.action === 'update'
  const rows = flatten(change.data)
    .filter(row => row.key !== 'id')
    .map(row => ({ ...row, after: display(row.value, row.key, change.section), was: display(valueAt(change.before, row.key), row.key, change.section) }))
    .filter(row => !changedOnly || (isUpdate ? row.was !== row.after : row.after !== '—'))
  if (!rows.length) return <div className="ai-diff-empty">{t('Brak pól danych')}</div>
  return (
    <div className="ai-diff-grid">
      {rows.map(row => {
        const changed = isUpdate && row.was !== row.after
        return (
          <div className="ai-diff-row" key={row.key}>
            <span className="ai-diff-key" title={row.key}>{fieldLabel(row.key, change.section)}</span>
            {changed && <span className="ai-diff-before">{row.was}</span>}
            {changed && <span className="ai-diff-arrow">→</span>}
            <span className="ai-diff-after">{row.after}</span>
          </div>
        )
      })}
    </div>
  )
}
