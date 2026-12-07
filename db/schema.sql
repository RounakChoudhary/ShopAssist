CREATE TABLE IF NOT EXISTS products (
    product_id BIGSERIAL PRIMARY KEY,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    rating NUMERIC(3, 2),
    num_reviews INTEGER NOT NULL DEFAULT 0 CHECK (num_reviews >= 0),
    seller_name TEXT,
    best_rank INTEGER NOT NULL DEFAULT 0,
    attributes JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS products_category_idx ON products (LOWER(category));
CREATE INDEX IF NOT EXISTS products_best_rank_idx ON products (best_rank ASC);
CREATE INDEX IF NOT EXISTS products_available_best_rank_idx
    ON products (best_rank ASC) WHERE stock_quantity > 0;
CREATE INDEX IF NOT EXISTS products_attributes_idx ON products USING GIN (attributes);
