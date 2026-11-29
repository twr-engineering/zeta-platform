import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_comps_property_types_icon" AS ENUM('lot', 'house', 'townhouse', 'condo', 'office', 'store', 'warehouse', 'factory', 'farm', 'beach', 'view', 'tree', 'bed', 'parking', 'key', 'fence');
  CREATE TABLE "cms"."comps_cities" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"psgc_code" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"province" varchar,
  	"region" varchar NOT NULL,
  	"in_forms" boolean DEFAULT false NOT NULL,
  	"used_for_comps" boolean DEFAULT false NOT NULL,
  	"retired" boolean DEFAULT false NOT NULL,
  	"sort_order" numeric NOT NULL,
  	"version" numeric DEFAULT 1 NOT NULL,
  	"created_by_id" integer,
  	"edited_by_id" integer,
  	"edited_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."comps_barangays" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"city_id" integer NOT NULL,
  	"psgc_code" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"retired" boolean DEFAULT false NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."comps_phases" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"place_id" integer NOT NULL,
  	"name" varchar NOT NULL,
  	"sort_order" numeric NOT NULL,
  	"removed_at" timestamp(3) with time zone,
  	"created_by_id" integer,
  	"edited_by_id" integer,
  	"edited_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."comps_locations" ADD COLUMN "city_id" integer;
  ALTER TABLE "cms"."comps_locations" ADD COLUMN "barangay_id" integer;
  ALTER TABLE "cms"."comps_locations" ADD COLUMN "version" numeric DEFAULT 1 NOT NULL;
  ALTER TABLE "cms"."comps_property_types" ADD COLUMN "icon" "cms"."enum_comps_property_types_icon";
  ALTER TABLE "cms"."comps_property_types" ADD COLUMN "version" numeric DEFAULT 1 NOT NULL;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_cities_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_barangays_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_phases_id" integer;
  ALTER TABLE "cms"."comps_cities" ADD CONSTRAINT "comps_cities_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_cities" ADD CONSTRAINT "comps_cities_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_barangays" ADD CONSTRAINT "comps_barangays_city_id_comps_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "cms"."comps_cities"("id") ON DELETE restrict ON UPDATE no action;
  ALTER TABLE "cms"."comps_phases" ADD CONSTRAINT "comps_phases_place_id_comps_locations_id_fk" FOREIGN KEY ("place_id") REFERENCES "cms"."comps_locations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."comps_phases" ADD CONSTRAINT "comps_phases_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_phases" ADD CONSTRAINT "comps_phases_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "comps_cities_psgc_code_idx" ON "cms"."comps_cities" USING btree ("psgc_code");
  CREATE INDEX "comps_cities_name_idx" ON "cms"."comps_cities" USING btree ("name");
  CREATE INDEX "comps_cities_sort_order_idx" ON "cms"."comps_cities" USING btree ("sort_order");
  CREATE INDEX "comps_cities_created_by_idx" ON "cms"."comps_cities" USING btree ("created_by_id");
  CREATE INDEX "comps_cities_edited_by_idx" ON "cms"."comps_cities" USING btree ("edited_by_id");
  CREATE INDEX "comps_cities_updated_at_idx" ON "cms"."comps_cities" USING btree ("updated_at");
  CREATE INDEX "comps_cities_created_at_idx" ON "cms"."comps_cities" USING btree ("created_at");
  CREATE INDEX "comps_barangays_city_idx" ON "cms"."comps_barangays" USING btree ("city_id");
  CREATE UNIQUE INDEX "comps_barangays_psgc_code_idx" ON "cms"."comps_barangays" USING btree ("psgc_code");
  CREATE INDEX "comps_barangays_updated_at_idx" ON "cms"."comps_barangays" USING btree ("updated_at");
  CREATE INDEX "comps_barangays_created_at_idx" ON "cms"."comps_barangays" USING btree ("created_at");
  CREATE INDEX "comps_phases_place_idx" ON "cms"."comps_phases" USING btree ("place_id");
  CREATE INDEX "comps_phases_created_by_idx" ON "cms"."comps_phases" USING btree ("created_by_id");
  CREATE INDEX "comps_phases_edited_by_idx" ON "cms"."comps_phases" USING btree ("edited_by_id");
  CREATE INDEX "comps_phases_updated_at_idx" ON "cms"."comps_phases" USING btree ("updated_at");
  CREATE INDEX "comps_phases_created_at_idx" ON "cms"."comps_phases" USING btree ("created_at");
  ALTER TABLE "cms"."comps_locations" ADD CONSTRAINT "comps_locations_city_id_comps_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "cms"."comps_cities"("id") ON DELETE restrict ON UPDATE no action;
  ALTER TABLE "cms"."comps_locations" ADD CONSTRAINT "comps_locations_barangay_id_comps_barangays_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "cms"."comps_barangays"("id") ON DELETE restrict ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_cities_fk" FOREIGN KEY ("comps_cities_id") REFERENCES "cms"."comps_cities"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_barangays_fk" FOREIGN KEY ("comps_barangays_id") REFERENCES "cms"."comps_barangays"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_phases_fk" FOREIGN KEY ("comps_phases_id") REFERENCES "cms"."comps_phases"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "comps_locations_city_idx" ON "cms"."comps_locations" USING btree ("city_id");
  CREATE INDEX "comps_locations_barangay_idx" ON "cms"."comps_locations" USING btree ("barangay_id");
  CREATE INDEX "payload_locked_documents_rels_comps_cities_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_cities_id");
  CREATE INDEX "payload_locked_documents_rels_comps_barangays_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_barangays_id");
  CREATE INDEX "payload_locked_documents_rels_comps_phases_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_phases_id");`)

  /**
   * Hand-written (Comps v2 PRD part 02 §1, §3; PLATFORM.md P19 to P26). Payload's schema diff
   * does not model these. Existing places all sit in Cagayan de Oro (v1.2 was CDO only), so the
   * city row is made here and every place points to it before city_id becomes required.
   * `psgc:import` later upserts the same row by PSGC code and keeps its switches.
   */
  await db.execute(sql`
  INSERT INTO "cms"."comps_cities" ("psgc_code", "name", "province", "region", "in_forms", "used_for_comps", "sort_order")
    SELECT '104305000', 'Cagayan de Oro City', 'Misamis Oriental', 'Northern Mindanao', true, true, 1
    WHERE NOT EXISTS (SELECT 1 FROM "cms"."comps_cities" WHERE "psgc_code" = '104305000');
  UPDATE "cms"."comps_locations" SET "city_id" = (SELECT "id" FROM "cms"."comps_cities" WHERE "psgc_code" = '104305000') WHERE "city_id" IS NULL;
  ALTER TABLE "cms"."comps_locations" ALTER COLUMN "city_id" SET NOT NULL;

  -- Pins anywhere in the Philippines (v2 K1), replacing the Cagayan de Oro bounds.
  ALTER TABLE "cms"."comps_locations"
    DROP CONSTRAINT IF EXISTS "comps_locations_lat_cdo",
    DROP CONSTRAINT IF EXISTS "comps_locations_lng_cdo",
    ADD CONSTRAINT "comps_locations_lat_ph" CHECK ("lat" BETWEEN 4.4 AND 21.3),
    ADD CONSTRAINT "comps_locations_lng_ph" CHECK ("lng" BETWEEN 116.0 AND 127.0),
    -- An Area picks its barangay on each listing (P23: a Subdivision may still lack one).
    ADD CONSTRAINT "comps_locations_zone_no_barangay" CHECK ("kind" <> 'Zone' OR "barangay_id" IS NULL);
  ALTER TABLE "cms"."comps_deals"
    DROP CONSTRAINT IF EXISTS "comps_deals_lat_cdo",
    DROP CONSTRAINT IF EXISTS "comps_deals_lng_cdo",
    ADD CONSTRAINT "comps_deals_lat_ph" CHECK ("lat" BETWEEN 4.4 AND 21.3),
    ADD CONSTRAINT "comps_deals_lng_ph" CHECK ("lng" BETWEEN 116.0 AND 127.0);

  ALTER TABLE "cms"."comps_cities"
    ADD CONSTRAINT "comps_cities_comps_in_forms" CHECK (NOT "used_for_comps" OR "in_forms");
  ALTER TABLE "cms"."comps_barangays" DROP CONSTRAINT "comps_barangays_city_id_comps_cities_id_fk";
  ALTER TABLE "cms"."comps_barangays" ADD CONSTRAINT "comps_barangays_city_id_comps_cities_id_fk"
    FOREIGN KEY ("city_id") REFERENCES "cms"."comps_cities"("id") ON DELETE restrict ON UPDATE no action;
  ALTER TABLE "cms"."comps_phases"
    ADD CONSTRAINT "comps_phases_name_len" CHECK (char_length(btrim("name")) BETWEEN 1 AND 30);
  CREATE UNIQUE INDEX "comps_phases_place_name_uq" ON "cms"."comps_phases" ("place_id", lower("name")) WHERE "removed_at" IS NULL;

  -- A Subdivision's barangay must be in the place's own city.
  CREATE FUNCTION "cms"."comps_place_barangay_city"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."barangay_id" IS NOT NULL AND
       (SELECT "city_id" FROM "cms"."comps_barangays" WHERE "id" = NEW."barangay_id") IS DISTINCT FROM NEW."city_id" THEN
      RAISE EXCEPTION 'comps: barangay % is not in city %', NEW."barangay_id", NEW."city_id" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_locations_barangay_city" BEFORE INSERT OR UPDATE OF "barangay_id", "city_id" ON "cms"."comps_locations"
    FOR EACH ROW EXECUTE FUNCTION "cms"."comps_place_barangay_city"();

  -- Optimistic versions (part 03 §9): +1 on every update, whatever the writer sends.
  CREATE FUNCTION "cms"."comps_bump_version"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    NEW."version" := OLD."version" + 1;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_locations_version" BEFORE UPDATE ON "cms"."comps_locations" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_bump_version"();
  CREATE TRIGGER "comps_property_types_version" BEFORE UPDATE ON "cms"."comps_property_types" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_bump_version"();
  CREATE TRIGGER "comps_cities_version" BEFORE UPDATE ON "cms"."comps_cities" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_bump_version"();

  -- A type's pricing form is locked while a live closed deal uses it (listings join in L1).
  CREATE FUNCTION "cms"."comps_type_form_lock"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."form" IS DISTINCT FROM OLD."form" AND EXISTS (
      SELECT 1 FROM "cms"."comps_deals" WHERE "property_type_id" = NEW."id" AND "deleted_at" IS NULL) THEN
      RAISE EXCEPTION 'comps: type % is used, its form is locked', NEW."id" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_property_types_form_lock" BEFORE UPDATE OF "form" ON "cms"."comps_property_types"
    FOR EACH ROW EXECUTE FUNCTION "cms"."comps_type_form_lock"();`)
}


export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TRIGGER IF EXISTS "comps_property_types_form_lock" ON "cms"."comps_property_types";
  DROP TRIGGER IF EXISTS "comps_cities_version" ON "cms"."comps_cities";
  DROP TRIGGER IF EXISTS "comps_property_types_version" ON "cms"."comps_property_types";
  DROP TRIGGER IF EXISTS "comps_locations_version" ON "cms"."comps_locations";
  DROP TRIGGER IF EXISTS "comps_locations_barangay_city" ON "cms"."comps_locations";
  DROP FUNCTION IF EXISTS "cms"."comps_type_form_lock"();
  DROP FUNCTION IF EXISTS "cms"."comps_bump_version"();
  DROP FUNCTION IF EXISTS "cms"."comps_place_barangay_city"();
  ALTER TABLE "cms"."comps_locations"
    DROP CONSTRAINT IF EXISTS "comps_locations_lat_ph",
    DROP CONSTRAINT IF EXISTS "comps_locations_lng_ph",
    DROP CONSTRAINT IF EXISTS "comps_locations_zone_no_barangay",
    ADD CONSTRAINT "comps_locations_lat_cdo" CHECK ("lat" BETWEEN 8.2 AND 8.8) NOT VALID,
    ADD CONSTRAINT "comps_locations_lng_cdo" CHECK ("lng" BETWEEN 124.3 AND 125.0) NOT VALID;
  ALTER TABLE "cms"."comps_deals"
    DROP CONSTRAINT IF EXISTS "comps_deals_lat_ph",
    DROP CONSTRAINT IF EXISTS "comps_deals_lng_ph",
    ADD CONSTRAINT "comps_deals_lat_cdo" CHECK ("lat" BETWEEN 8.2 AND 8.8) NOT VALID,
    ADD CONSTRAINT "comps_deals_lng_cdo" CHECK ("lng" BETWEEN 124.3 AND 125.0) NOT VALID;`)
  await db.execute(sql`
   ALTER TABLE "cms"."comps_cities" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_barangays" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_phases" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."comps_cities" CASCADE;
  DROP TABLE "cms"."comps_barangays" CASCADE;
  DROP TABLE "cms"."comps_phases" CASCADE;
  ALTER TABLE "cms"."comps_locations" DROP CONSTRAINT IF EXISTS "comps_locations_city_id_comps_cities_id_fk";
  
  ALTER TABLE "cms"."comps_locations" DROP CONSTRAINT IF EXISTS "comps_locations_barangay_id_comps_barangays_id_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_comps_cities_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_comps_barangays_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_comps_phases_fk";
  
  DROP INDEX "cms"."comps_locations_city_idx";
  DROP INDEX "cms"."comps_locations_barangay_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_cities_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_barangays_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_phases_id_idx";
  ALTER TABLE "cms"."comps_locations" DROP COLUMN "city_id";
  ALTER TABLE "cms"."comps_locations" DROP COLUMN "barangay_id";
  ALTER TABLE "cms"."comps_locations" DROP COLUMN "version";
  ALTER TABLE "cms"."comps_property_types" DROP COLUMN "icon";
  ALTER TABLE "cms"."comps_property_types" DROP COLUMN "version";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_cities_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_barangays_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_phases_id";
  DROP TYPE "cms"."enum_comps_property_types_icon";`)
}
