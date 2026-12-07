from unittest.mock import patch

import pytest

from db import get_connection


def test_get_connection_requires_database_settings_only_when_connecting():
    with patch.dict("os.environ", {}, clear=True):
        with pytest.raises(RuntimeError, match="PG_USER, PG_PASSWORD, PG_DB"):
            get_connection()


def test_get_connection_uses_configured_postgres_values():
    env = {
        "PG_USER": "shop_user",
        "PG_PASSWORD": "secret",
        "PG_DB": "shop_catalog",
        "PG_HOST": "db.internal",
        "PG_PORT": "5433",
    }
    with patch.dict("os.environ", env, clear=True), patch("db.psycopg2.connect") as connect:
        get_connection()

    connect.assert_called_once_with(
        dbname="shop_catalog",
        user="shop_user",
        password="secret",
        host="db.internal",
        port=5433,
        connect_timeout=5,
    )


def test_get_connection_rejects_invalid_port():
    env = {"PG_USER": "u", "PG_PASSWORD": "p", "PG_DB": "d", "PG_PORT": "bad"}
    with patch.dict("os.environ", env, clear=True):
        with pytest.raises(RuntimeError, match="PG_PORT"):
            get_connection()
