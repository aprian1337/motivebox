-- Payments in US dollars, through a merchant of record. `amount_idr` stays the value in rupiah at the
-- reference rate, so that reports can add everything up.
ALTER TABLE payment_orders ADD COLUMN amount_usd_cents BIGINT CHECK (amount_usd_cents > 0);
ALTER TABLE payment_orders ADD COLUMN checkout_url TEXT;
ALTER TABLE payment_orders DROP CONSTRAINT payment_orders_method_check;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_method_check
    CHECK (method IN ('qris', 'bca', 'bni', 'bri', 'permata', 'card'));
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_dollars_by_card
    CHECK ((method = 'card') = (amount_usd_cents IS NOT NULL));
