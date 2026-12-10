import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env_list(name, default):
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


DEBUG = os.getenv("DJANGO_DEBUG", "1") == "1"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or ("block-trade-local-dev" if DEBUG else "")
if not SECRET_KEY:
    raise ImproperlyConfigured("Defina DJANGO_SECRET_KEY.")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_list(
    "DJANGO_CSRF_TRUSTED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000" if DEBUG else "",
)
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
CSRF_FAILURE_VIEW = "marketplace.views.csrf_failure"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "marketplace",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "core.urls"
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "APP_DIRS": True,
    "OPTIONS": {"context_processors": [
        "django.template.context_processors.request",
        "django.contrib.auth.context_processors.auth",
        "django.contrib.messages.context_processors.messages",
    ]},
}]
WSGI_APPLICATION = "core.wsgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

if os.getenv("DB_HOST"):
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": os.environ["DB_HOST"],
        "PORT": os.getenv("DB_PORT", "5432"),
        "NAME": os.getenv("DB_NAME", "block_trade"),
        "USER": os.getenv("DB_USER", "block_trade"),
        "PASSWORD": os.getenv("DB_PASSWORD", "block_trade" if DEBUG else ""),
    }}
else:
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
        "OPTIONS": {"transaction_mode": "IMMEDIATE", "timeout": 15},
    }}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
AUTHENTICATION_BACKENDS = ["core.auth.BlockTradeBackend"]

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "/static/"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

smtp_host = os.getenv("EMAIL_HOST", "")
MAILERS = {"default": {
    "BACKEND": (
        "django.core.mail.backends.smtp.EmailBackend"
        if smtp_host else "django.core.mail.backends.console.EmailBackend"
    ),
    "OPTIONS": {"host": smtp_host, "port": int(os.getenv("EMAIL_PORT", "1025"))} if smtp_host else {},
}}

BLOCK_TRADE_CHAIN_ID = int(os.getenv("BLOCK_TRADE_CHAIN_ID", "31337"))
BLOCK_TRADE_RPC_URL = os.getenv("BLOCK_TRADE_RPC_URL", "http://127.0.0.1:8545")
BLOCK_TRADE_CONTRACT_ADDRESS = os.getenv("BLOCK_TRADE_CONTRACT_ADDRESS", "").strip().lower()
BLOCK_TRADE_DEPLOY_BLOCK = int(os.getenv("BLOCK_TRADE_DEPLOY_BLOCK", "0"))
BLOCK_TRADE_CONFIRMATIONS = int(os.getenv("BLOCK_TRADE_CONFIRMATIONS", "0"))
BLOCK_TRADE_MANAGED_WALLETS = os.getenv("BLOCK_TRADE_MANAGED_WALLETS", "0") == "1"
BLOCK_TRADE_WALLET_SECRET = os.getenv("BLOCK_TRADE_WALLET_SECRET") or SECRET_KEY
BLOCK_TRADE_DEMO_ARBITER = os.getenv("BLOCK_TRADE_DEMO_ARBITER", "0") == "1"
BLOCK_TRADE_ABI_PATH = Path(os.getenv(
    "BLOCK_TRADE_ABI_PATH",
    str(BASE_DIR.parent / "contracts/artifacts/contracts/BlockTradeMarketplace.sol/BlockTradeMarketplace.json"),
))
