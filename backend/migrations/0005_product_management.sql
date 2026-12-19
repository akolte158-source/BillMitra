ALTER TABLE products ADD COLUMN description TEXT;
ALTER TABLE products ADD COLUMN purchase_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (purchase_price_paise >= 0);
ALTER TABLE products ADD COLUMN discount_price_paise INTEGER CHECK (discount_price_paise IS NULL OR discount_price_paise >= 0);
ALTER TABLE products ADD COLUMN brand TEXT;
ALTER TABLE products ADD COLUMN barcode TEXT;
ALTER TABLE products ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN unit TEXT NOT NULL DEFAULT 'Piece';
ALTER TABLE products ADD COLUMN low_stock_threshold REAL NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0);
ALTER TABLE stock_movements ADD COLUMN notes TEXT;

CREATE UNIQUE INDEX products_barcode_idx
  ON products(business_id, store_id, barcode)
  WHERE barcode IS NOT NULL AND barcode <> '';

CREATE TRIGGER stock_movements_prevent_negative
BEFORE INSERT ON stock_movements
WHEN NEW.quantity < 0
  AND COALESCE((
    SELECT SUM(quantity)
    FROM stock_movements
    WHERE business_id = NEW.business_id
      AND store_id = NEW.store_id
      AND product_id = NEW.product_id
  ), 0) + NEW.quantity < 0
BEGIN
  SELECT RAISE(ABORT, 'insufficient_stock');
END;
