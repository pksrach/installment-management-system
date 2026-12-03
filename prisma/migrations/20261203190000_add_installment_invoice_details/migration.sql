ALTER TABLE "installment_plan"
    ADD COLUMN "custom_monthly_payment" DOUBLE PRECISION,
    ADD COLUMN "payment_start_date" DATE,
    ADD COLUMN "invoice_issue_date" DATE,
    ADD COLUMN "payer_name" TEXT,
    ADD COLUMN "payer_id_card_number" TEXT;
