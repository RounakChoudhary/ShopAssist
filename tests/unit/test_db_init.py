from unittest.mock import MagicMock, patch

import pytest

from scripts.init_db import initialize_database


def test_initialize_database_creates_schema_without_destructive_sql():
    conn = MagicMock()
    cursor = conn.cursor.return_value.__enter__.return_value
    cursor.fetchall.return_value = [(name,) for name in {
        "product_id", "product_name", "category", "price", "stock_quantity",
        "rating", "num_reviews", "seller_name", "best_rank", "attributes",
    }]

    with patch("scripts.init_db.get_connection", return_value=conn):
        initialize_database()

    schema_sql = cursor.execute.call_args_list[0].args[0]
    assert "CREATE TABLE IF NOT EXISTS products" in schema_sql
    assert "DROP TABLE" not in schema_sql.upper()
    conn.commit.assert_called_once()
    conn.close.assert_called_once()


def test_initialize_database_rolls_back_when_existing_table_is_incompatible():
    conn = MagicMock()
    cursor = conn.cursor.return_value.__enter__.return_value
    cursor.fetchall.return_value = [("product_id",)]

    with patch("scripts.init_db.get_connection", return_value=conn):
        with pytest.raises(RuntimeError, match="missing columns"):
            initialize_database()

    conn.rollback.assert_called_once()
    conn.close.assert_called_once()
