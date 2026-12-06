from query_builder import build_query


def test_build_query_searches_requested_item_and_only_returns_in_stock():
    sql, values = build_query({
        "category": None,
        "search_terms": ["condoms"],
        "price_lt": 1,
        "attributes": {},
        "sort": "price_asc",
        "limit": 10,
    })

    assert "stock_quantity > 0" in sql
    assert "(product_name ILIKE %s OR category ILIKE %s)" in sql
    assert values[:3] == [1, "%condoms%", "%condoms%"]
    assert values[-1] == 10
    assert "condoms" not in sql


def test_build_query_limits_search_terms_and_keeps_values_parameterized():
    sql, values = build_query({"search_terms": ["alpha", "beta", "gamma", "delta", "epsilon", "ignored"]})

    assert sql.count("product_name ILIKE %s") == 5
    assert values.count("%ignored%") == 0
    assert values[-1] == 10
    assert "stock_quantity > 0" in sql
