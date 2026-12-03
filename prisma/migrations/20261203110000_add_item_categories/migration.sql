CREATE TABLE "item_category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_category_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "item_category_name_key" ON "item_category"("name");

INSERT INTO "item_category" ("id", "name") VALUES
    (gen_random_uuid(), 'Phone'),
    (gen_random_uuid(), 'Computer'),
    (gen_random_uuid(), 'Vehicle'),
    (gen_random_uuid(), 'Motorcycle'),
    (gen_random_uuid(), 'Bike'),
    (gen_random_uuid(), 'Other');
