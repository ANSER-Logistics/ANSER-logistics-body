CREATE INDEX "product_price_history_product_tier_changed_idx" ON "product_price_history" USING btree ("product_id","tier_id","changed_at");--> statement-breakpoint
CREATE INDEX "product_prices_tier_idx" ON "product_prices" USING btree ("tier_id");--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inv_tx_unit_cost_an_toan_js" CHECK ("inventory_transactions"."unit_cost" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "payment_amount_an_toan_js" CHECK ("invoice_payments"."amount" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "product_price_history" ADD CONSTRAINT "price_history_old_price_an_toan_js" CHECK ("product_price_history"."old_price" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "product_price_history" ADD CONSTRAINT "price_history_new_price_an_toan_js" CHECK ("product_price_history"."new_price" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_price_an_toan_js" CHECK ("product_prices"."price" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_price_an_toan_js" CHECK ("products"."price" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_cost_an_toan_js" CHECK ("products"."cost" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "invoice_item_unit_price_an_toan_js" CHECK ("sales_invoice_items"."unit_price" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "invoice_item_unit_cost_an_toan_js" CHECK ("sales_invoice_items"."unit_cost" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "invoice_item_line_total_an_toan_js" CHECK ("sales_invoice_items"."line_total" BETWEEN -9007199254740991 AND 9007199254740991);--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_total_an_toan_js" CHECK ("sales_invoices"."total" BETWEEN -9007199254740991 AND 9007199254740991);