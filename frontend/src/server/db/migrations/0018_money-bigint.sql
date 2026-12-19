ALTER TABLE "inventory_transactions" ALTER COLUMN "unit_cost" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "invoice_payments" ALTER COLUMN "amount" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "product_price_history" ALTER COLUMN "old_price" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "product_price_history" ALTER COLUMN "new_price" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "product_prices" ALTER COLUMN "price" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "cost" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ALTER COLUMN "unit_price" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ALTER COLUMN "unit_cost" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "sales_invoice_items" ALTER COLUMN "line_total" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "sales_invoices" ALTER COLUMN "total" SET DATA TYPE bigint;