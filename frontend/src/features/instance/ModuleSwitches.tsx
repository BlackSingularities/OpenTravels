import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { instanceApi, type ModuleId } from '../../api/instance'
import { queryKeys } from '../../config/queryKeys'
import { t } from '../../i18n'
import { MODULES } from './options'

/** Switches of optional features. A disabled one keeps its data but disappears everywhere. */
export default function ModuleSwitches({ only }: { only?: ModuleId[] }) {
  const qc = useQueryClient()
  const { data: states = [] } = useQuery({ queryKey: queryKeys.modules(), queryFn: instanceApi.modules })
  const save = useMutation({
    mutationFn: instanceApi.saveModules,
    onSuccess: next => {
      qc.setQueryData(queryKeys.modules(), next)
      void qc.invalidateQueries({ predicate: q => q.queryKey[0] !== queryKeys.modules()[0] })
    },
  })

  return (
    <ul className="module-list">
      {MODULES.filter(m => !only || only.includes(m.id)).map(m => {
        const state = states.find(s => s.id === m.id)
        return (
          <li key={m.id}>
            <label className="module-row">
              <input type="checkbox" role="switch" className="switch" checked={state?.enabled ?? false} disabled={!state || save.isPending}
                onChange={e => save.mutate({ [m.id]: e.target.checked })} />
              <span>
                <strong>{m.title}</strong>
                <small>{m.text}</small>
                {state?.enabled && !state.ready && m.setup && <em>{t('Włączony, ale jeszcze nie działa.')} {m.setup}</em>}
              </span>
            </label>
          </li>
        )
      })}
      {save.isError && <li className="adm-notice adm-notice--bad" role="alert">{t('Nie udało się zapisać zmiany.')}</li>}
    </ul>
  )
}
