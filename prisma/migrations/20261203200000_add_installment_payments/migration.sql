CREATE TABLE "installment_schedule_entry" (
    "id" UUID NOT NULL,
    "installment_plan_id" UUID NOT NULL,
    "month_index" INTEGER NOT NULL,
    "month_label" TEXT NOT NULL,
    "payment_date" DATE,
    "starting_balance" DOUBLE PRECISION NOT NULL,
    "total_payment" DOUBLE PRECISION NOT NULL,
    "principal_paid" DOUBLE PRECISION NOT NULL,
    "interest_paid" DOUBLE PRECISION NOT NULL,
    "total_month_cost" DOUBLE PRECISION NOT NULL,
    "ending_balance" DOUBLE PRECISION NOT NULL,
    "is_paid" BOOLEAN NOT NULL DEFAULT false,
    "paid_at" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "installment_schedule_entry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "installment_payment" (
    "id" UUID NOT NULL,
    "installment_plan_id" UUID NOT NULL,
    "schedule_entry_id" UUID,
    "amount" DOUBLE PRECISION NOT NULL,
    "payment_date" DATE NOT NULL,
    "payment_type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "installment_payment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "installment_schedule_entry_installment_plan_id_month_index_key"
    ON "installment_schedule_entry"("installment_plan_id", "month_index");
CREATE UNIQUE INDEX "installment_payment_schedule_entry_id_key"
    ON "installment_payment"("schedule_entry_id");
CREATE INDEX "installment_payment_installment_plan_id_idx"
    ON "installment_payment"("installment_plan_id");

ALTER TABLE "installment_schedule_entry"
    ADD CONSTRAINT "installment_schedule_entry_installment_plan_id_fkey"
    FOREIGN KEY ("installment_plan_id") REFERENCES "installment_plan"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "installment_payment"
    ADD CONSTRAINT "installment_payment_installment_plan_id_fkey"
    FOREIGN KEY ("installment_plan_id") REFERENCES "installment_plan"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "installment_payment"
    ADD CONSTRAINT "installment_payment_schedule_entry_id_fkey"
    FOREIGN KEY ("schedule_entry_id") REFERENCES "installment_schedule_entry"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
