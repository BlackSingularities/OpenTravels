import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { X, Link2, Copy, Trash2, Plus, Check } from 'lucide-react'
import { sharingApi, type ShareToken } from '../../api/sharing'
import { withBase } from '../../config/env'

interface Props {
  travelId: string
  travelName: string
  onClose: () => void
}

const EXPIRY_OPTIONS = [
  { label: '1 dzień', value: 1 },
  { label: '7 dni', value: 7 },
  { label: '30 dni', value: 30 },
  { label: 'Bezterminowo', value: null },
]

function formatExpiry(expiresAt: string | null): string {
  if (!expiresAt) return 'Bezterminowy'
  const d = new Date(expiresAt)
  const now = new Date()
  const diffMs = d.getTime() - now.getTime()
  if (diffMs < 0) return 'Wygasł'
  const diffDays = Math.ceil(diffMs / 86400000)
  if (diffDays === 1) return 'Wygasa za 1 dzień'
  if (diffDays < 30) return `Wygasa za ${diffDays} dni`
  return `Wygasa ${d.toLocaleDateString('pl-PL')}`
}

function shareUrl(token: string): string {
  return `${window.location.origin}${withBase('/shared/' + token)}`
}

function CopyButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(shareUrl(token))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      onClick={copy}
      title="Skopiuj link"
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: '5px 10px', borderRadius: 6, border: '1px solid var(--glass-border)',
        background: copied ? 'rgba(16,185,129,0.1)' : 'var(--bg-secondary)',
        color: copied ? '#10b981' : 'var(--text-secondary)',
        cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600, transition: 'all 0.15s',
      }}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? 'Skopiowano!' : 'Kopiuj'}
    </button>
  )
}

export default function ShareModal({ travelId, travelName, onClose }: Props) {
  const qc = useQueryClient()
  const [selectedExpiry, setSelectedExpiry] = useState<number | null>(7)

  const { data: tokens = [], isLoading } = useQuery<ShareToken[]>({
    queryKey: ['shares', travelId],
    queryFn: () => sharingApi.listTokens(travelId),
  })

  const createMutation = useMutation({
    mutationFn: () => sharingApi.createToken(travelId, selectedExpiry),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares', travelId] }),
  })

  const deleteMutation = useMutation({
    mutationFn: (token: string) => sharingApi.deleteToken(token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares', travelId] }),
  })

  return (
    <>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
      />
      <div style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        zIndex: 2001, width: 440, maxWidth: 'calc(100vw - 32px)',
        background: 'var(--bg-primary)', border: '1px solid var(--glass-border)',
        borderRadius: 'var(--radius-xl)', boxShadow: '0 24px 64px rgba(0,0,0,0.35)',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '16px 18px', borderBottom: '1px solid var(--glass-border)',
        }}>
          <Link2 size={17} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
              Udostępnij podróż
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {travelName}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', padding: 4, borderRadius: 6, display: 'flex' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Utwórz nowy link */}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Nowy link
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
              <select
                value={selectedExpiry === null ? 'null' : String(selectedExpiry)}
                onChange={e => setSelectedExpiry(e.target.value === 'null' ? null : Number(e.target.value))}
                style={{
                  flex: 1, padding: '9px 10px', borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--glass-border)', background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)', fontSize: '0.875rem', outline: 'none',
                }}
              >
                {EXPIRY_OPTIONS.map(opt => (
                  <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                ))}
              </select>
              <button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '9px 16px', borderRadius: 'var(--radius-lg)',
                  border: 'none', background: 'var(--color-accent)', color: '#fff',
                  fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer', whiteSpace: 'nowrap',
                  opacity: createMutation.isPending ? 0.6 : 1,
                }}
              >
                <Plus size={15} />
                Utwórz
              </button>
            </div>
          </div>

          {/* Aktywne linki */}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Aktywne linki {tokens.length > 0 && <span style={{ color: 'var(--color-accent)' }}>({tokens.length})</span>}
            </div>

            {isLoading && (
              <div style={{ height: 40, background: 'var(--bg-secondary)', borderRadius: 8, animation: 'pulse 2s infinite' }} />
            )}

            {!isLoading && tokens.length === 0 && (
              <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Brak aktywnych linków
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
              {tokens.map(t => (
                <div key={t.token} style={{
                  background: 'var(--bg-secondary)', border: '1px solid var(--glass-border)',
                  borderRadius: 'var(--radius-lg)', padding: '10px 12px',
                  display: 'flex', alignItems: 'center', gap: 10,
                }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {shareUrl(t.token)}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: t.expires_at && new Date(t.expires_at) < new Date() ? '#ef4444' : 'var(--text-tertiary)', marginTop: 2 }}>
                      {formatExpiry(t.expires_at)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <CopyButton token={t.token} />
                    <button
                      onClick={() => deleteMutation.mutate(t.token)}
                      disabled={deleteMutation.isPending}
                      title="Usuń link"
                      style={{
                        display: 'flex', alignItems: 'center', padding: '5px 8px',
                        borderRadius: 6, border: '1px solid var(--glass-border)',
                        background: 'transparent', color: '#ef4444', cursor: 'pointer',
                        opacity: deleteMutation.isPending ? 0.5 : 1,
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Info */}
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-lg)', lineHeight: 1.5 }}>
            Osoba z linkiem może <strong style={{ color: 'var(--text-secondary)' }}>przeglądać</strong> podróż bez logowania. Nie może edytować ani pobierać danych.
          </div>
        </div>
      </div>
    </>
  )
}
