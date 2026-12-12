import logging
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

from html import escape

from ..i18n import current, t
from .user_service import get_smtp_settings

logger = logging.getLogger(__name__)


def _smtp_config() -> Optional[dict]:
    from .. import modules
    if not modules.is_enabled("mail"):
        return None
    cfg = get_smtp_settings()
    if not cfg.get("smtp_host") or not cfg.get("smtp_user"):
        return None
    return cfg


def _html_email(title: str, heading: str, body_html: str, btn_text: str, btn_url: str) -> str:
    url = escape(btn_url, quote=True)
    lang = current()
    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title>
<style>
  body {{ margin:0; padding:0; background:#f3f1ec; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; }}
  .wrap {{ max-width:560px; margin:40px auto; background:#fff; border-radius:14px; overflow:hidden; border:1px solid #e4e0d6; }}
  .header {{ background:#14233c; padding:28px 40px 22px; text-align:center; }}
  .header h1 {{ margin:0; color:#fff; font-size:1.45rem; font-weight:700; letter-spacing:.01em; }}
  .header p {{ margin:6px 0 0; color:#d9a77c; font-size:.88rem; }}
  .body {{ padding:32px 40px; }}
  .body h2 {{ margin:0 0 12px; font-size:1.15rem; color:#14233c; }}
  .body p {{ margin:0 0 18px; color:#46506a; line-height:1.6; }}
  .btn {{ display:inline-block; background:#b5622f; color:#fff!important; text-decoration:none;
         padding:13px 30px; border-radius:10px; font-weight:600; font-size:1rem; }}
  .footer {{ padding:18px 40px 26px; text-align:center; color:#8d93a3; font-size:.8rem; }}
  .divider {{ height:1px; background:#e4e0d6; margin:26px 0; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <h1>OpenTravels</h1>
    <p>{t("Twój dziennik podróży")}</p>
  </div>
  <div class="body">
    <h2>{heading}</h2>
    {body_html}
    <div style="text-align:center;margin:26px 0">
      <a class="btn" href="{url}">{escape(btn_text)}</a>
    </div>
    <div class="divider"></div>
    <p style="font-size:.8rem;color:#8d93a3">
      {t("Jeśli przycisk nie działa, skopiuj ten link do przeglądarki:")}<br>
      <a href="{url}" style="color:#b5622f;word-break:break-all">{escape(btn_url)}</a>
    </p>
  </div>
  <div class="footer">
    OpenTravels &bull; {t("Ten e-mail został wygenerowany automatycznie.")}
  </div>
</div>
</body>
</html>"""


def smtp_configured() -> bool:
    return _smtp_config() is not None


def send_activation_email(to_email: str, username: str, activation_url: str) -> tuple[bool, Optional[str]]:
    cfg = _smtp_config()
    if not cfg:
        return False, t("SMTP nie jest skonfigurowane")
    subject = t("Aktywuj swoje konto w OpenTravels")
    body = _html_email(
        title=subject,
        heading=t("Cześć, {name}!", name=escape(username)),
        body_html="<p>" + t("Administrator zatwierdził Twoje konto w OpenTravels. Kliknij przycisk poniżej, aby je aktywować.") + "</p>"
        + "<p>" + t("Link jest ważny przez 72 godziny.") + "</p>",
        btn_text=t("Aktywuj konto"),
        btn_url=activation_url,
    )
    return _send_detailed(cfg, to_email, subject, body)


def send_password_reset_email(to_email: str, username: str, reset_url: str) -> tuple[bool, Optional[str]]:
    cfg = _smtp_config()
    if not cfg:
        return False, t("SMTP nie jest skonfigurowane")
    subject = t("Ustaw nowe hasło w OpenTravels")
    body = _html_email(
        title=subject,
        heading=t("Cześć, {name}!", name=escape(username)),
        body_html="<p>" + t("Otrzymaliśmy prośbę o ustawienie nowego hasła do Twojego konta w OpenTravels. Kliknij przycisk poniżej i wpisz nowe hasło.") + "</p>"
        + "<p>" + t("Link jest ważny przez 24 godziny i działa tylko raz. Jeśli to nie Ty prosisz o zmianę, zignoruj tę wiadomość, a hasło pozostanie bez zmian.") + "</p>",
        btn_text=t("Ustaw nowe hasło"),
        btn_url=reset_url,
    )
    return _send_detailed(cfg, to_email, subject, body)


def send_registration_notification(admin_email: str, username: str, user_email: str) -> bool:
    cfg = _smtp_config()
    if not cfg:
        return False
    subject = t("Nowa rejestracja w OpenTravels: {name}", name=username)
    body = _html_email(
        title=subject,
        heading=t("Nowe konto czeka na zatwierdzenie"),
        body_html="<p>" + t("Użytkownik {name} ({email}) założył konto i czeka na zatwierdzenie przez administratora.",
                             name=f"<strong>{escape(username)}</strong>", email=escape(user_email)) + "</p>",
        btn_text=t("Panel administratora"),
        btn_url=f"{_admin_url()}/admin",
    )
    return _send(cfg, admin_email, subject, body)


def send(to: str, subject: str, heading: str, body_html: str, btn_text: str, btn_url: str) -> Optional[str]:
    """Any message in the common layout. None when sent, otherwise the reason."""
    cfg = _smtp_config()
    if not cfg:
        return t("Wysyłka poczty nie jest skonfigurowana")
    ok, why = _send_detailed(cfg, to, subject, _html_email(subject, heading, body_html, btn_text, btn_url))
    return None if ok else why


def _admin_url() -> str:
    from .. import instance
    return instance.base_url()


def _send(cfg: dict, to: str, subject: str, html: str) -> bool:
    return _send_detailed(cfg, to, subject, html)[0]


def _send_detailed(cfg: dict, to: str, subject: str, html: str) -> tuple[bool, Optional[str]]:
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = cfg.get("smtp_from") or cfg["smtp_user"]
        msg["To"] = to
        msg.attach(MIMEText(html, "html", "utf-8"))

        port = int(cfg.get("smtp_port", 587))
        host = cfg["smtp_host"]
        user = cfg["smtp_user"]
        password = cfg.get("smtp_password", "")

        if port == 465:
            ctx = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, context=ctx) as s:
                s.login(user, password)
                s.sendmail(msg["From"], [to], msg.as_string())
        else:
            with smtplib.SMTP(host, port) as s:
                s.starttls(context=ssl.create_default_context())
                s.login(user, password)
                s.sendmail(msg["From"], [to], msg.as_string())
        return True, None
    except Exception as e:
        logger.error("[email] send failed: %s", e)
        return False, str(e) or e.__class__.__name__
