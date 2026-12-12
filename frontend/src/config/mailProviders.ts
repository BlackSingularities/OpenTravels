import { t } from '../i18n'

const passwordHint = t('Wygeneruj osobne hasło aplikacji w ustawieniach bezpieczeństwa konta. Zwykłe hasło nie zadziała.')

export interface MailProvider {
  id: string
  name: string
  smtp?: string
  smtpPort?: number
  hint?: string
  help?: string
}

/** Servers for receiving live in `mailbox_service.PROVIDERS`; `smtp` fills the sending form. */
export const MAIL_PROVIDERS: MailProvider[] = [
  { id: 'gmail', name: 'Gmail', smtp: 'smtp.gmail.com', smtpPort: 587, hint: passwordHint, help: 'https://myaccount.google.com/apppasswords' },
  { id: 'outlook', name: 'Outlook, Hotmail, Microsoft 365', hint: t('Microsoft nie przyjmuje haseł. Po zapisaniu połączysz konto kodem.') },
  { id: 'icloud', name: 'iCloud', smtp: 'smtp.mail.me.com', smtpPort: 587, hint: passwordHint, help: 'https://account.apple.com/account/manage' },
  { id: 'yahoo', name: 'Yahoo', smtp: 'smtp.mail.yahoo.com', smtpPort: 465, hint: passwordHint, help: 'https://login.yahoo.com/account/security' },
  { id: 'wp', name: 'WP', smtp: 'smtp.wp.pl', smtpPort: 465, hint: t('Włącz dostęp IMAP w ustawieniach skrzynki.') },
  { id: 'onet', name: 'Onet', smtp: 'smtp.poczta.onet.pl', smtpPort: 465, hint: t('Włącz dostęp IMAP w ustawieniach skrzynki.') },
  { id: 'interia', name: 'Interia', smtp: 'poczta.interia.pl', smtpPort: 465, hint: t('Włącz dostęp IMAP w ustawieniach skrzynki.') },
  { id: 'o2', name: 'o2, tlen', smtp: 'poczta.o2.pl', smtpPort: 465, hint: t('Włącz dostęp IMAP w ustawieniach skrzynki.') },
  { id: 'other', name: t('Inny serwer') },
]
