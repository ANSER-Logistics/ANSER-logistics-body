CREATE TABLE "operating_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"category" text NOT NULL,
	"amount" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operating_expense_category_hop_le" CHECK ("operating_expenses"."category" IN ('luong','thue_kho','dien_nuoc','xang_xe','khac')),
	CONSTRAINT "operating_expense_amount_duong" CHECK ("operating_expenses"."amount" > 0)
);
