ALTER TABLE "item_category"
    ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

UPDATE "item_category"
SET "sort_order" = CASE "name"
    WHEN 'Phone' THEN 0
    WHEN 'Computer' THEN 1
    WHEN 'Vehicle' THEN 2
    WHEN 'Motorcycle' THEN 3
    WHEN 'Bike' THEN 4
    WHEN 'Other' THEN 5
    ELSE 6
END;
