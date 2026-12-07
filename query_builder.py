from decimal import Decimal, InvalidOperation

import psycopg2
import psycopg2.extras

from db import get_connection

SORT_COLUMNS = {
    "best_rank": "best_rank ASC",
    "price_asc": "price ASC",
    "price_desc": "price DESC",
    "rating": "rating DESC",
}
DEFAULT_SORT = "best_rank"
MAX_LIMIT = 50
DEFAULT_LIMIT = 10
MAX_SEARCH_TERMS = 5


def normalize_filters(filters: object) -> dict:
    """Validate classifier filters and return a canonical query shape."""
    if not isinstance(filters, dict):
        raise ValueError("Database query filters must be a JSON object.")

    category = filters.get("category")
    if category is not None and not isinstance(category, str):
        raise ValueError("Product category must be a string or null.")
    category = category.strip() or None if category is not None else None

    def parse_price(key: str):
        value = filters.get(key)
        if value is None:
            return None
        if isinstance(value, bool):
            raise ValueError(f"{key} must be a non-negative number or null.")
        try:
            price = Decimal(str(value))
        except (InvalidOperation, ValueError) as exc:
            raise ValueError(f"{key} must be a non-negative number or null.") from exc
        if not price.is_finite() or price < 0:
            raise ValueError(f"{key} must be a non-negative number or null.")
        return price

    price_lt = parse_price("price_lt")
    price_gt = parse_price("price_gt")
    if price_lt is not None and price_gt is not None and price_gt >= price_lt:
        raise ValueError("price_gt must be lower than price_lt.")

    raw_terms = filters.get("search_terms", [])
    if raw_terms is None:
        raw_terms = []
    if isinstance(raw_terms, str):
        raw_terms = [raw_terms]
    if not isinstance(raw_terms, list) or any(not isinstance(term, str) for term in raw_terms):
        raise ValueError("search_terms must be a string list.")
    search_terms = []
    for term in raw_terms:
        term = term.strip()
        if term and term not in search_terms:
            search_terms.append(term[:100])
        if len(search_terms) == MAX_SEARCH_TERMS:
            break

    attributes = filters.get("attributes", {})
    if attributes is None:
        attributes = {}
    if not isinstance(attributes, dict):
        raise ValueError("attributes must be a JSON object.")

    sort = filters.get("sort", DEFAULT_SORT)
    if not isinstance(sort, str) or sort not in SORT_COLUMNS:
        sort = DEFAULT_SORT

    raw_limit = filters.get("limit", DEFAULT_LIMIT)
    if isinstance(raw_limit, bool):
        raise ValueError("limit must be an integer.")
    try:
        limit = int(raw_limit)
        if isinstance(raw_limit, float) and not raw_limit.is_integer():
            raise ValueError("limit must be an integer.")
    except (TypeError, ValueError) as exc:
        raise ValueError("limit must be an integer.") from exc
    limit = max(1, min(limit, MAX_LIMIT))

    unit = filters.get("unit")
    if unit is not None and not isinstance(unit, str):
        raise ValueError("unit must be a string or null.")

    return {
        "category": category,
        "price_lt": price_lt,
        "price_gt": price_gt,
        "unit": unit,
        "attributes": attributes,
        "search_terms": search_terms,
        "sort": sort,
        "limit": limit,
    }


def has_catalog_filter(filters: object) -> bool:
    """Whether the normalized query can safely search for a bounded product set."""
    params = normalize_filters(filters)
    return bool(
        params["category"]
        or params["search_terms"]
        or params["price_lt"] is not None
        or params["price_gt"] is not None
        or params["attributes"]
    )


def build_query(filters: dict):
    """Return parameterized SQL and values for one validated catalog query."""
    params = normalize_filters(filters)
    where_clauses = ["stock_quantity > 0"]
    values = []

    if params["category"]:
        where_clauses.append("LOWER(category) = LOWER(%s)")
        values.append(params["category"])

    if params["price_lt"] is not None:
        where_clauses.append("price < %s")
        values.append(params["price_lt"])

    if params["price_gt"] is not None:
        where_clauses.append("price > %s")
        values.append(params["price_gt"])

    # Escape LIKE wildcards so item keywords are treated as literal text.
    for term in params["search_terms"]:
        escaped_term = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped_term}%"
        where_clauses.append("(product_name ILIKE %s ESCAPE E'\\\\' OR category ILIKE %s ESCAPE E'\\\\')")
        values.extend([pattern, pattern])

    if params["attributes"]:
        values.append(psycopg2.extras.Json(params["attributes"]))
        where_clauses.append("attributes @> %s::jsonb")

    sql = f"""
        SELECT product_id, product_name, category, price, stock_quantity,
               rating, num_reviews, seller_name, best_rank, attributes
        FROM products
        WHERE {' AND '.join(where_clauses)}
        ORDER BY {SORT_COLUMNS[params['sort']]}
        LIMIT %s
    """
    values.append(params["limit"])
    return sql, values


def run_query(filters: dict) -> list[dict]:
    sql, values = build_query(filters)
    conn = get_connection()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, values)
            return [dict(row) for row in cur.fetchall()]
    finally:
        conn.close()
