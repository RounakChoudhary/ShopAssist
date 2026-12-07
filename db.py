import os

import psycopg2
from dotenv import load_dotenv

load_dotenv()


def get_connection():
    """Open a PostgreSQL connection, validating configuration only when used."""
    required = {name: os.getenv(name) for name in ("PG_USER", "PG_PASSWORD", "PG_DB")}
    missing = [name for name, value in required.items() if not value]
    if missing:
        raise RuntimeError(f"PostgreSQL configuration is missing: {', '.join(missing)}")

    try:
        port = int(os.getenv("PG_PORT", "5432"))
    except ValueError as exc:
        raise RuntimeError("PG_PORT must be a valid integer.") from exc

    return psycopg2.connect(
        dbname=required["PG_DB"],
        user=required["PG_USER"],
        password=required["PG_PASSWORD"],
        host=os.getenv("PG_HOST", "localhost"),
        port=port,
        connect_timeout=5,
    )
