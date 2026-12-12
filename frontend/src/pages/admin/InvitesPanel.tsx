import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { instanceApi } from '../../api/instance'
import { errorText } from '../../features/instance/options'
import { t } from '../../i18n'
import AdminPanel, { AdminEmpty } from './AdminPanel'
import { LinkBox } from './UserManageModal'
import { fmtDateTimeShort } from './adminData'

/** Household mode: a one-time link is the only way to join. */
export default function InvitesPanel() {
  const qc = useQueryClient()
  const [fresh, setFresh] = useState<{ link: string; expiresAt: string } | null>(null)
  const { data: invites = [] } = useQuery({ queryKey: ['admin', 'invites'], queryFn: instanceApi.invites })
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'invites'] })
  const create = useMutation({
    mutationFn: instanceApi.createInvite,
    onSuccess: invite => { setFresh({ link: invite.link!, expiresAt: invite.expiresAt }); void refresh() },
  })
  const revoke = useMutation({ mutationFn: instanceApi.revokeInvite, onSuccess: () => { setFresh(null); void refresh() } })

  return (
    <AdminPanel title={t('Zaproszenia')} aside={
      <button type="button" className="btn-primary" disabled={create.isPending} onClick={() => create.mutate()}>{t('Zaproś domownika')}</button>
    }>
      {fresh && <LinkBox label={t('Link jednorazowy. Skopiuj go teraz, bo nie pokaże się ponownie')} link={fresh.link} expiresAt={fresh.expiresAt} />}
      {create.isError && <p className="adm-notice adm-notice--bad" role="alert">{errorText(create.error, t('Nie udało się utworzyć zaproszenia.'))}</p>}
      {invites.length === 0 ? <AdminEmpty>{t('Nie ma otwartych zaproszeń.')}</AdminEmpty> : (
        <dl className="adm-facts adm-facts--list">
          {invites.map(i => (
            <div key={i.id}>
              <dt>{t('Ważne do {date}', { date: fmtDateTimeShort(i.expiresAt) })}</dt>
              <dd><button type="button" className="btn-quiet" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>{t('Unieważnij')}</button></dd>
            </div>
          ))}
        </dl>
      )}
    </AdminPanel>
  )
}
