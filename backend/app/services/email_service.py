import logging
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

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
    return f"""<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body {{ margin:0; padding:0; background:#f4f6fb; font-family: -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; }}
  .wrap {{ max-width:560px; margin:40px auto; background:#fff; border-radius:16px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,.08); }}
  .header {{ background:linear-gradient(135deg,#6d28d9,#4f46e5); padding:36px 40px 28px; text-align:center; }}
  .header h1 {{ margin:0; color:#fff; font-size:1.6rem; font-weight:700; }}
  .header p {{ margin:6px 0 0; color:rgba(255,255,255,.75); font-size:.9rem; }}
  .body {{ padding:36px 40px; }}
  .body h2 {{ margin:0 0 12px; font-size:1.2rem; color:#1e1b4b; }}
  .body p {{ margin:0 0 20px; color:#4b5563; line-height:1.6; }}
  .btn {{ display:inline-block; background:linear-gradient(135deg,#6d28d9,#4f46e5); color:#fff!important;
         text-decoration:none; padding:14px 32px; border-radius:10px; font-weight:600; font-size:1rem; }}
  .footer {{ padding:20px 40px 28px; text-align:center; color:#9ca3af; font-size:.8rem; }}
  .divider {{ height:1px; background:#e5e7eb; margin:28px 0; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <h1>Travels 2.0</h1>
    <p>Twój pamiętnik podróżnika</p>
  </div>
  <div class="body">
    <h2>{heading}</h2>
    {body_html}
    <div style="text-align:center;margin:28px 0">
      <a class="btn" href="{btn_url}">{btn_text}</a>
    </div>
    <div class="divider"></div>
    <p style="font-size:.8rem;color:#9ca3af">
      Jeśli przycisk nie działa, skopiuj ten link do przeglądarki:<br>
      <a href="{btn_url}" style="color:#6d28d9;word-break:break-all">{btn_url}</a>
    </p>
  </div>
  <div class="footer">
    Travels 2.0 &bull; Ten email został wygenerowany automatycznie.
  </div>
</div>
</body>
</html>"""


def smtp_configured() -> bool:
    return _smtp_config() is not None


def send_activation_email(to_email: str, username: str, activation_url: str) -> tuple[bool, Optional[str]]:
    cfg = _smtp_config()
    if not cfg:
        return False, "SMTP nie jest skonfigurowane"
    subject = "Aktywuj swoje konto — Travels 2.0"
    body = _html_email(
        title=subject,
        heading=f"Cześć, {username}!",
        body_html=f"""<p>Twoje konto w <strong>Travels 2.0</strong> zostało zatwierdzone
przez administratora. Kliknij przycisk poniżej, aby aktywować konto i zacząć
zapisywać swoje przygody!</p>
<p>Link jest ważny przez <strong>72 godziny</strong>.</p>""",
        btn_text="Aktywuj konto",
        btn_url=activation_url,
    )
    return _send_detailed(cfg, to_email, subject, body)


def send_password_reset_email(to_email: str, username: str, reset_url: str) -> tuple[bool, Optional[str]]:
    cfg = _smtp_config()
    if not cfg:
        return False, "SMTP nie jest skonfigurowane"
    subject = "Ustaw nowe hasło — Travels 2.0"
    body = _html_email(
        title=subject,
        heading=f"Cześć, {username}!",
        body_html="""<p>Otrzymaliśmy prośbę o ustawienie nowego hasła do Twojego konta
w <strong>Travels 2.0</strong>. Kliknij przycisk poniżej i wpisz nowe hasło.</p>
<p>Link jest ważny przez <strong>24 godziny</strong> i działa tylko raz. Jeśli to nie Ty
prosiłeś o zmianę — zignoruj tę wiadomość, hasło pozostanie bez zmian.</p>""",
        btn_text="Ustaw nowe hasło",
        btn_url=reset_url,
    )
    return _send_detailed(cfg, to_email, subject, body)


def send_registration_notification(admin_email: str, username: str, user_email: str) -> bool:
    cfg = _smtp_config()
    if not cfg:
        return False
    subject = f"Nowa rejestracja: {username} — Travels 2.0"
    body = _html_email(
        title=subject,
        heading="Nowe konto czeka na zatwierdzenie",
        body_html=f"""<p>Użytkownik <strong>{username}</strong> ({user_email}) zarejestrował się
w Travels 2.0 i czeka na zatwierdzenie przez administratora.</p>
<p>Kliknij poniżej, aby przejść do panelu admina.</p>""",
        btn_text="Panel admina",
        btn_url=f"{_admin_url()}/admin",
    )
    return _send(cfg, admin_email, subject, body)


def send(to: str, subject: str, heading: str, body_html: str, btn_text: str, btn_url: str) -> Optional[str]:
    """Any message in the common layout. None when sent, otherwise the reason."""
    cfg = _smtp_config()
    if not cfg:
        return "Wysyłka poczty nie jest skonfigurowana"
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
