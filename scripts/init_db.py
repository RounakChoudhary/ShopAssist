from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from db import get_connection

SCHEMA_PATH = PROJECT_ROOT / "db" / "schema.sql"


def initialize_database() -> None:
    """Create the catalog table and indexes without deleting existing data."""
    statements = [
        statement.strip()
        for statement in SCHEMA_PATH.read_text(encoding="utf-8").split(";")
        if statement.strip()
    ]
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(statements[0])
            cursor.execute(
                """SELECT column_name FROM information_schema.columns
                   WHERE table_schema = current_schema() AND table_name = 'products'"""
            )
            columns = {row[0] for row in cursor.fetchall()}
            required = {
                "product_id", "product_name", "category", "price", "stock_quantity",
                "rating", "num_reviews", "seller_name", "best_rank", "attributes",
            }
            missing = sorted(required - columns)
            if missing:
                raise RuntimeError(
                    "Existing products table is missing columns required by ShopAssist: "
                    + ", ".join(missing)
                    + ". Review and migrate the existing schema manually; this initializer "
                    "does not alter or drop existing tables."
                )
            for statement in statements[1:]:
                cursor.execute(statement)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    initialize_database()
    print("Database schema is ready; existing catalog rows were preserved.")
