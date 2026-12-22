from app.core.config import Settings, normalize_database_url


def test_postgresql_urls_use_asyncpg_driver():
    assert normalize_database_url("postgres://user:pass@host/db") == (
        "postgresql+asyncpg://user:pass@host/db"
    )
    assert normalize_database_url("postgresql://user:pass@host/db") == (
        "postgresql+asyncpg://user:pass@host/db"
    )


def test_non_postgresql_database_urls_are_unchanged():
    url = "sqlite+aiosqlite:///./safepath.db"
    assert normalize_database_url(url) == url


def test_settings_normalize_render_postgresql_url():
    settings = Settings(database_url="postgresql://user:pass@host/db")
    assert settings.database_url == "postgresql+asyncpg://user:pass@host/db"
