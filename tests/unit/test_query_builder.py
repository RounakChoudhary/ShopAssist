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
    assert "(product_name ILIKE %s ESCAPE E'\\\\' OR category ILIKE %s ESCAPE E'\\\\')" in sql
    assert values[:3] == [1, "%condoms%", "%condoms%"]
    assert values[-1] == 10
    assert "condoms" not in sql


def test_build_query_limits_search_terms_and_keeps_values_parameterized():
    sql, values = build_query({"search_terms": ["alpha", "beta", "gamma", "delta", "epsilon", "ignored"]})

    assert sql.count("product_name ILIKE %s") == 5
    assert values.count("%ignored%") == 0
    assert values[-1] == 10
    assert "stock_quantity > 0" in sql


def test_build_query_uses_ascending_best_rank_and_ignores_untrusted_sort_names():
    sql, values = build_query({"category": "Laptops", "sort": "price; DROP TABLE products"})

    assert "ORDER BY best_rank ASC" in sql
    assert "DROP TABLE" not in sql
    assert values[0] == "Laptops"


def test_build_query_escapes_like_wildcards_in_search_terms():
    sql, values = build_query({"search_terms": ["100%_cotton"]})

    assert "ESCAPE E'\\\\'" in sql
    assert values[:2] == [r"%100\%\_cotton%", r"%100\%\_cotton%"]


def test_build_query_rejects_malformed_price_filters_instead_of_dropping_them():
    import pytest

    with pytest.raises(ValueError, match="price_lt"):
        build_query({"category": "Laptops", "price_lt": "cheap"})


def test_build_query_rejects_inverted_price_range():
    import pytest

    with pytest.raises(ValueError, match="price_gt"):
        build_query({"price_gt": 500, "price_lt": 100})


def test_build_query_rejects_non_object_attributes_and_fractional_limit():
    import pytest

    with pytest.raises(ValueError, match="attributes"):
        build_query({"category": "Laptops", "attributes": ["touchscreen"]})
    with pytest.raises(ValueError, match="limit"):
        build_query({"category": "Laptops", "limit": 2.5})
