import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_comps_listings_mode" AS ENUM('Sale', 'Rent');
  CREATE TYPE "cms"."enum_comps_listings_status" AS ENUM('Draft', 'Active', 'Reserved', 'Closed', 'Off');
  CREATE TYPE "cms"."enum_comps_listings_terrain" AS ENUM('Flat', 'Sloped', 'Irregular');
  CREATE TYPE "cms"."enum_comps_listings_parking_included" AS ENUM('Included', 'Separate');
  CREATE TYPE "cms"."enum_comps_listings_payment_mode" AS ENUM('Cash', 'Bank loan', 'Pag-IBIG', 'In-house or developer financing', 'Other');
  CREATE TYPE "cms"."enum_comps_listings_price_proof" AS ENUM('Deed of sale', 'Broker confirmation', 'Other');
  CREATE TYPE "cms"."enum_comps_listings_off_reason" AS ENUM('Withdrawn by seller', 'Agreement expired', 'Sold or leased by others', 'Other');
  CREATE TYPE "cms"."enum_comps_listings_agreement_type" AS ENUM('Exclusive', 'Non-exclusive');
  CREATE TYPE "cms"."enum_comps_listings_commission_type" AS ENUM('Rate', 'Fixed');
  CREATE TYPE "cms"."enum_comps_listings_seller_phone_country" AS ENUM('PH', 'US', 'CA', 'AU', 'NZ', 'GB', 'SG', 'HK', 'JP', 'KR', 'AE', 'SA', 'QA', 'KW', 'IT', 'DE');
  CREATE TYPE "cms"."enum_comps_listings_seller_social_platform" AS ENUM('Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X', 'Other');
  CREATE TYPE "cms"."enum_comps_listing_periods_end_reason" AS ENUM('sold', 'leased', 'off_market');
  CREATE TYPE "cms"."enum_comps_listing_history_kind" AS ENUM('created', 'status', 'price', 'price_hidden', 'date_listed', 'files', 'deal');
  CREATE TYPE "cms"."enum_comps_listing_photos_content_type" AS ENUM('image/jpeg', 'image/png', 'image/webp', 'image/heic');
  CREATE TYPE "cms"."enum_comps_listing_documents_slot" AS ENUM('agreement', 'title', 'taxdec', 'plan', 'other');
  CREATE TYPE "cms"."enum_comps_uploads_kind" AS ENUM('photo', 'document');
  CREATE TYPE "cms"."enum_comps_uploads_status" AS ENUM('pending', 'confirmed', 'claimed');
  CREATE TABLE "cms"."comps_listings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code" varchar,
  	"mode" "cms"."enum_comps_listings_mode" DEFAULT 'Sale' NOT NULL,
  	"status" "cms"."enum_comps_listings_status" DEFAULT 'Draft' NOT NULL,
  	"place_id" integer NOT NULL,
  	"barangay_id" integer,
  	"phase_id" integer,
  	"property_details" varchar,
  	"property_key" varchar,
  	"property_type_id" integer NOT NULL,
  	"lat" numeric,
  	"lng" numeric,
  	"area" numeric,
  	"lot_area" numeric,
  	"frontage" numeric,
  	"corner" boolean DEFAULT false NOT NULL,
  	"ridge_view" boolean DEFAULT false NOT NULL,
  	"terrain" "cms"."enum_comps_listings_terrain",
  	"beds" numeric,
  	"baths" numeric,
  	"parking" numeric,
  	"parking_included" "cms"."enum_comps_listings_parking_included",
  	"storeys" numeric,
  	"floor_level" numeric,
  	"year_built" numeric,
  	"condition" varchar,
  	"furnishing" varchar,
  	"title" varchar,
  	"description" varchar,
  	"video_url" varchar,
  	"tour_url" varchar,
  	"price" numeric,
  	"price_hidden" boolean DEFAULT false NOT NULL,
  	"prev_price" numeric,
  	"price_changed_on" varchar,
  	"date_listed" varchar,
  	"date_listed_by_hand" boolean DEFAULT false NOT NULL,
  	"created_on" varchar,
  	"reserved_on" varchar,
  	"closed_price" numeric,
  	"closed_on" varchar,
  	"payment_mode" "cms"."enum_comps_listings_payment_mode",
  	"price_proof" "cms"."enum_comps_listings_price_proof",
  	"off_reason" "cms"."enum_comps_listings_off_reason",
  	"off_on" varchar,
  	"off_note" varchar,
  	"comps_deal_removed" boolean DEFAULT false NOT NULL,
  	"agreement_type" "cms"."enum_comps_listings_agreement_type",
  	"agreement_signed_on" varchar,
  	"agreement_ends_on" varchar,
  	"commission_type" "cms"."enum_comps_listings_commission_type",
  	"commission_value" numeric,
  	"seller_name" varchar,
  	"seller_phone" varchar,
  	"seller_phone_country" "cms"."enum_comps_listings_seller_phone_country",
  	"seller_email" varchar,
  	"seller_social_platform" "cms"."enum_comps_listings_seller_social_platform",
  	"seller_social_url" varchar,
  	"seller_social_user" varchar,
  	"team_notes" varchar,
  	"search_text" varchar DEFAULT '',
  	"version" numeric DEFAULT 1 NOT NULL,
  	"created_by_id" integer,
  	"edited_by_id" integer,
  	"edited_at" timestamp(3) with time zone,
  	"deleted_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "cms"."comps_listing_periods" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"listing_id" integer NOT NULL,
  	"started_on" varchar NOT NULL,
  	"ended_on" varchar,
  	"end_reason" "cms"."enum_comps_listing_periods_end_reason",
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."comps_listing_history" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"listing_id" integer NOT NULL,
  	"entered_on" varchar,
  	"kind" "cms"."enum_comps_listing_history_kind" NOT NULL,
  	"text" varchar NOT NULL,
  	"txid" numeric,
  	"created_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."comps_listing_photos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"listing_id" integer NOT NULL,
  	"position" numeric NOT NULL,
  	"storage_key" varchar NOT NULL,
  	"variants" jsonb,
  	"width" numeric NOT NULL,
  	"height" numeric NOT NULL,
  	"bytes" numeric NOT NULL,
  	"content_type" "cms"."enum_comps_listing_photos_content_type" NOT NULL,
  	"original_name" varchar NOT NULL,
  	"created_by_id" integer,
  	"edited_by_id" integer,
  	"edited_at" timestamp(3) with time zone,
  	"deleted_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "cms"."comps_listing_documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"listing_id" integer NOT NULL,
  	"slot" "cms"."enum_comps_listing_documents_slot" DEFAULT 'other' NOT NULL,
  	"file_name" varchar NOT NULL,
  	"bytes" numeric NOT NULL,
  	"detected_type" varchar NOT NULL,
  	"storage_key" varchar NOT NULL,
  	"uploaded_on" varchar,
  	"created_by_id" integer,
  	"edited_by_id" integer,
  	"edited_at" timestamp(3) with time zone,
  	"deleted_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "cms"."comps_uploads" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "cms"."enum_comps_uploads_kind" NOT NULL,
  	"file_name" varchar NOT NULL,
  	"bytes" numeric,
  	"content_type" varchar,
  	"pending_key" varchar NOT NULL,
  	"status" "cms"."enum_comps_uploads_status" DEFAULT 'pending' NOT NULL,
  	"width" numeric,
  	"height" numeric,
  	"variants" jsonb,
  	"detected_type" varchar,
  	"expires_at" timestamp(3) with time zone,
  	"created_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."comps_deals" ADD COLUMN "listing_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_listings_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_listing_periods_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_listing_history_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_listing_photos_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_listing_documents_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_uploads_id" integer;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_place_id_comps_locations_id_fk" FOREIGN KEY ("place_id") REFERENCES "cms"."comps_locations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_barangay_id_comps_barangays_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "cms"."comps_barangays"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_phase_id_comps_phases_id_fk" FOREIGN KEY ("phase_id") REFERENCES "cms"."comps_phases"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_property_type_id_comps_property_types_id_fk" FOREIGN KEY ("property_type_id") REFERENCES "cms"."comps_property_types"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listings" ADD CONSTRAINT "comps_listings_deleted_by_id_users_id_fk" FOREIGN KEY ("deleted_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_periods" ADD CONSTRAINT "comps_listing_periods_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_history" ADD CONSTRAINT "comps_listing_history_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_history" ADD CONSTRAINT "comps_listing_history_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_photos" ADD CONSTRAINT "comps_listing_photos_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_photos" ADD CONSTRAINT "comps_listing_photos_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_photos" ADD CONSTRAINT "comps_listing_photos_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_photos" ADD CONSTRAINT "comps_listing_photos_deleted_by_id_users_id_fk" FOREIGN KEY ("deleted_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_documents" ADD CONSTRAINT "comps_listing_documents_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_documents" ADD CONSTRAINT "comps_listing_documents_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_documents" ADD CONSTRAINT "comps_listing_documents_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_listing_documents" ADD CONSTRAINT "comps_listing_documents_deleted_by_id_users_id_fk" FOREIGN KEY ("deleted_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."comps_uploads" ADD CONSTRAINT "comps_uploads_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "comps_listings_code_idx" ON "cms"."comps_listings" USING btree ("code");
  CREATE INDEX "comps_listings_place_idx" ON "cms"."comps_listings" USING btree ("place_id");
  CREATE INDEX "comps_listings_barangay_idx" ON "cms"."comps_listings" USING btree ("barangay_id");
  CREATE INDEX "comps_listings_phase_idx" ON "cms"."comps_listings" USING btree ("phase_id");
  CREATE INDEX "comps_listings_property_type_idx" ON "cms"."comps_listings" USING btree ("property_type_id");
  CREATE INDEX "comps_listings_created_by_idx" ON "cms"."comps_listings" USING btree ("created_by_id");
  CREATE INDEX "comps_listings_edited_by_idx" ON "cms"."comps_listings" USING btree ("edited_by_id");
  CREATE INDEX "comps_listings_deleted_by_idx" ON "cms"."comps_listings" USING btree ("deleted_by_id");
  CREATE INDEX "comps_listings_updated_at_idx" ON "cms"."comps_listings" USING btree ("updated_at");
  CREATE INDEX "comps_listings_created_at_idx" ON "cms"."comps_listings" USING btree ("created_at");
  CREATE INDEX "comps_listings_deleted_at_idx" ON "cms"."comps_listings" USING btree ("deleted_at");
  CREATE INDEX "comps_listing_periods_listing_idx" ON "cms"."comps_listing_periods" USING btree ("listing_id");
  CREATE INDEX "comps_listing_periods_updated_at_idx" ON "cms"."comps_listing_periods" USING btree ("updated_at");
  CREATE INDEX "comps_listing_periods_created_at_idx" ON "cms"."comps_listing_periods" USING btree ("created_at");
  CREATE INDEX "comps_listing_history_listing_idx" ON "cms"."comps_listing_history" USING btree ("listing_id");
  CREATE INDEX "comps_listing_history_created_by_idx" ON "cms"."comps_listing_history" USING btree ("created_by_id");
  CREATE INDEX "comps_listing_history_updated_at_idx" ON "cms"."comps_listing_history" USING btree ("updated_at");
  CREATE INDEX "comps_listing_history_created_at_idx" ON "cms"."comps_listing_history" USING btree ("created_at");
  CREATE INDEX "comps_listing_photos_listing_idx" ON "cms"."comps_listing_photos" USING btree ("listing_id");
  CREATE UNIQUE INDEX "comps_listing_photos_storage_key_idx" ON "cms"."comps_listing_photos" USING btree ("storage_key");
  CREATE INDEX "comps_listing_photos_created_by_idx" ON "cms"."comps_listing_photos" USING btree ("created_by_id");
  CREATE INDEX "comps_listing_photos_edited_by_idx" ON "cms"."comps_listing_photos" USING btree ("edited_by_id");
  CREATE INDEX "comps_listing_photos_deleted_by_idx" ON "cms"."comps_listing_photos" USING btree ("deleted_by_id");
  CREATE INDEX "comps_listing_photos_updated_at_idx" ON "cms"."comps_listing_photos" USING btree ("updated_at");
  CREATE INDEX "comps_listing_photos_created_at_idx" ON "cms"."comps_listing_photos" USING btree ("created_at");
  CREATE INDEX "comps_listing_photos_deleted_at_idx" ON "cms"."comps_listing_photos" USING btree ("deleted_at");
  CREATE INDEX "comps_listing_documents_listing_idx" ON "cms"."comps_listing_documents" USING btree ("listing_id");
  CREATE UNIQUE INDEX "comps_listing_documents_storage_key_idx" ON "cms"."comps_listing_documents" USING btree ("storage_key");
  CREATE INDEX "comps_listing_documents_created_by_idx" ON "cms"."comps_listing_documents" USING btree ("created_by_id");
  CREATE INDEX "comps_listing_documents_edited_by_idx" ON "cms"."comps_listing_documents" USING btree ("edited_by_id");
  CREATE INDEX "comps_listing_documents_deleted_by_idx" ON "cms"."comps_listing_documents" USING btree ("deleted_by_id");
  CREATE INDEX "comps_listing_documents_updated_at_idx" ON "cms"."comps_listing_documents" USING btree ("updated_at");
  CREATE INDEX "comps_listing_documents_created_at_idx" ON "cms"."comps_listing_documents" USING btree ("created_at");
  CREATE INDEX "comps_listing_documents_deleted_at_idx" ON "cms"."comps_listing_documents" USING btree ("deleted_at");
  CREATE UNIQUE INDEX "comps_uploads_pending_key_idx" ON "cms"."comps_uploads" USING btree ("pending_key");
  CREATE INDEX "comps_uploads_created_by_idx" ON "cms"."comps_uploads" USING btree ("created_by_id");
  CREATE INDEX "comps_uploads_updated_at_idx" ON "cms"."comps_uploads" USING btree ("updated_at");
  CREATE INDEX "comps_uploads_created_at_idx" ON "cms"."comps_uploads" USING btree ("created_at");
  ALTER TABLE "cms"."comps_deals" ADD CONSTRAINT "comps_deals_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_listings_fk" FOREIGN KEY ("comps_listings_id") REFERENCES "cms"."comps_listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_listing_periods_fk" FOREIGN KEY ("comps_listing_periods_id") REFERENCES "cms"."comps_listing_periods"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_listing_history_fk" FOREIGN KEY ("comps_listing_history_id") REFERENCES "cms"."comps_listing_history"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_listing_photos_fk" FOREIGN KEY ("comps_listing_photos_id") REFERENCES "cms"."comps_listing_photos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_listing_documents_fk" FOREIGN KEY ("comps_listing_documents_id") REFERENCES "cms"."comps_listing_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_uploads_fk" FOREIGN KEY ("comps_uploads_id") REFERENCES "cms"."comps_uploads"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "comps_deals_listing_idx" ON "cms"."comps_deals" USING btree ("listing_id");
  CREATE INDEX "payload_locked_documents_rels_comps_listings_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_listings_id");
  CREATE INDEX "payload_locked_documents_rels_comps_listing_periods_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_listing_periods_id");
  CREATE INDEX "payload_locked_documents_rels_comps_listing_history_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_listing_history_id");
  CREATE INDEX "payload_locked_documents_rels_comps_listing_photos_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_listing_photos_id");
  CREATE INDEX "payload_locked_documents_rels_comps_listing_documents_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_listing_documents_id");
  CREATE INDEX "payload_locked_documents_rels_comps_uploads_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_uploads_id");`)

  // ================= hand-written: the rules Payload cannot express (v2 02 §4 to §7) =================
  await db.execute(sql`
  -- Listing codes: a sequence that never goes back, and every code ever given (DATA-007).
  CREATE SEQUENCE "cms"."comps_listing_code_seq" START WITH 1001 NO CYCLE;
  CREATE TABLE "cms"."comps_listing_codes_used" ("code" varchar(20) PRIMARY KEY, "used_at" timestamptz NOT NULL DEFAULT now());

  -- What the database owns on insert: the code and the created day.
  CREATE FUNCTION "cms"."comps_listings_fill"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."code" IS NULL THEN NEW."code" := 'ZTP' || nextval('"cms"."comps_listing_code_seq"'); END IF;
    NEW."created_on" := coalesce(NEW."created_on", "cms"."comps_manila_today"()::text);
    INSERT INTO "cms"."comps_listing_codes_used" ("code") VALUES (NEW."code");
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listings_a_fill" BEFORE INSERT ON "cms"."comps_listings" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listings_fill"();

  ALTER TABLE "cms"."comps_listings"
    ALTER COLUMN "code" SET NOT NULL,
    ALTER COLUMN "created_on" SET NOT NULL,
    ALTER COLUMN "search_text" SET NOT NULL,
    ADD CONSTRAINT "comps_listings_code_chars" CHECK ("code" ~ '^[A-Z0-9-]{1,20}$'),
    ADD CONSTRAINT "comps_listings_key_chars" CHECK ("property_key" IS NULL OR "property_key" ~ '^[a-z0-9]{0,120}$'),
    ADD CONSTRAINT "comps_listings_lengths" CHECK (
      coalesce(char_length("property_details"), 0) <= 120 AND coalesce(char_length("title"), 0) <= 80
      AND coalesce(char_length("description"), 0) <= 2000 AND coalesce(char_length("off_note"), 0) <= 200
      AND coalesce(char_length("condition"), 0) <= 40 AND coalesce(char_length("furnishing"), 0) <= 40
      AND coalesce(char_length("seller_name"), 0) <= 80 AND coalesce(char_length("seller_phone"), 0) <= 24
      AND coalesce(char_length("seller_email"), 0) <= 80 AND coalesce(char_length("seller_social_user"), 0) <= 200
      AND coalesce(char_length("team_notes"), 0) <= 300),
    ADD CONSTRAINT "comps_listings_links" CHECK (
      ("video_url" IS NULL OR ("video_url" ~* '^https?://' AND char_length("video_url") <= 500))
      AND ("tour_url" IS NULL OR ("tour_url" ~* '^https?://' AND char_length("tour_url") <= 500))
      AND ("seller_social_url" IS NULL OR ("seller_social_url" ~* '^https?://' AND char_length("seller_social_url") <= 500))),
    ADD CONSTRAINT "comps_listings_pin" CHECK (("lat" IS NULL AND "lng" IS NULL) OR ("lat" BETWEEN 4.4 AND 21.3 AND "lng" BETWEEN 116.0 AND 127.0)),
    -- A check that evaluates to NULL passes, so "both or neither" needs its own check.
    ADD CONSTRAINT "comps_listings_pin_pair" CHECK (("lat" IS NULL) = ("lng" IS NULL)),
    ADD CONSTRAINT "comps_listings_areas" CHECK (
      ("area" IS NULL OR "area" BETWEEN 10 AND 1000000) AND ("lot_area" IS NULL OR "lot_area" BETWEEN 10 AND 1000000)
      AND ("frontage" IS NULL OR "frontage" BETWEEN 1 AND 2000)),
    ADD CONSTRAINT "comps_listings_counts" CHECK (
      ("beds" IS NULL OR ("beds" BETWEEN 0 AND 50 AND "beds" = trunc("beds")))
      AND ("baths" IS NULL OR ("baths" BETWEEN 0 AND 50 AND "baths" = trunc("baths")))
      AND ("parking" IS NULL OR ("parking" BETWEEN 0 AND 50 AND "parking" = trunc("parking")))
      AND ("storeys" IS NULL OR ("storeys" BETWEEN 1 AND 50 AND "storeys" = trunc("storeys")))
      AND ("floor_level" IS NULL OR ("floor_level" BETWEEN 1 AND 100 AND "floor_level" = trunc("floor_level")))
      AND ("year_built" IS NULL OR ("year_built" BETWEEN 1900 AND 2100 AND "year_built" = trunc("year_built")))),
    ADD CONSTRAINT "comps_listings_money" CHECK (
      ("price" IS NULL OR ("price" > 0 AND "price" = trunc("price")))
      AND ("prev_price" IS NULL OR ("prev_price" > 0 AND "prev_price" = trunc("prev_price")))
      AND ("closed_price" IS NULL OR ("closed_price" > 0 AND "closed_price" = trunc("closed_price")))),
    ADD CONSTRAINT "comps_listings_commission" CHECK (
      ("commission_value" IS NULL OR "commission_value" > 0)
      AND ("commission_type" IS DISTINCT FROM 'Rate' OR "commission_value" IS NULL OR "commission_value" BETWEEN 0.1 AND 20)
      AND ("commission_type" IS DISTINCT FROM 'Fixed' OR "commission_value" IS NULL OR ("commission_value" >= 1000 AND "commission_value" = trunc("commission_value")))
      AND ("mode" = 'Sale' OR "commission_type" IS NULL OR "commission_type" = 'Fixed')),
    ADD CONSTRAINT "comps_listings_day_format" CHECK (
      ("price_changed_on" IS NULL OR "price_changed_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND ("date_listed" IS NULL OR "date_listed" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND "created_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND ("reserved_on" IS NULL OR "reserved_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND ("closed_on" IS NULL OR "closed_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND ("off_on" IS NULL OR "off_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND ("agreement_signed_on" IS NULL OR "agreement_signed_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      AND ("agreement_ends_on" IS NULL OR "agreement_ends_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
    -- Status-tied checks (always-true rules 6 and 7).
    ADD CONSTRAINT "comps_listings_closed_fields" CHECK ("status" = 'Closed' OR ("closed_price" IS NULL AND "closed_on" IS NULL AND "payment_mode" IS NULL AND "price_proof" IS NULL)),
    ADD CONSTRAINT "comps_listings_closed_on" CHECK ("status" <> 'Closed' OR "closed_on" IS NOT NULL),
    ADD CONSTRAINT "comps_listings_rent_agreed" CHECK ("status" <> 'Closed' OR "mode" = 'Sale' OR "closed_price" IS NOT NULL),
    ADD CONSTRAINT "comps_listings_off_fields" CHECK ("status" = 'Off' OR ("off_reason" IS NULL AND "off_on" IS NULL AND "off_note" IS NULL)),
    ADD CONSTRAINT "comps_listings_off_set" CHECK ("status" <> 'Off' OR ("off_reason" IS NOT NULL AND "off_on" IS NOT NULL)),
    ADD CONSTRAINT "comps_listings_reserved_on" CHECK (("status" = 'Reserved') = ("reserved_on" IS NOT NULL)),
    ADD CONSTRAINT "comps_listings_listed" CHECK ("status" = 'Draft' OR "date_listed" IS NOT NULL),
    ADD CONSTRAINT "comps_listings_draft_listed" CHECK ("status" <> 'Draft' OR "date_listed" IS NULL OR "date_listed_by_hand"),
    ADD CONSTRAINT "comps_listings_closed_after_listed" CHECK ("closed_on" IS NULL OR "closed_on" >= "date_listed"),
    ADD CONSTRAINT "comps_listings_off_after_listed" CHECK ("off_on" IS NULL OR "off_on" >= "date_listed"),
    ADD CONSTRAINT "comps_listings_agreement_dates" CHECK ("agreement_ends_on" IS NULL OR "agreement_signed_on" IS NULL OR "agreement_ends_on" >= "agreement_signed_on");

  CREATE INDEX "comps_listings_live_status_idx" ON "cms"."comps_listings" ("status") WHERE "deleted_at" IS NULL;
  CREATE INDEX "comps_listings_same_property_idx" ON "cms"."comps_listings" ("place_id", "property_key")
    WHERE "deleted_at" IS NULL AND "status" IN ('Draft', 'Active', 'Reserved');

  -- listings_guard (02 §4): a trash or restore changes nothing else (always-true rule 9); dates
  -- not in the future; the state machine; mode frozen while Closed; the code never changes;
  -- fields fit the type's form; the barangay and phase fit the place.
  CREATE FUNCTION "cms"."comps_listings_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE
    today text := "cms"."comps_manila_today"()::text;
    t record;
    pl record;
    rooms boolean;
    furnish boolean;
    skip text[] := ARRAY['deleted_at', 'deleted_by_id', 'updated_at', 'version'];
  BEGIN
    IF TG_OP = 'UPDATE' AND NEW."deleted_at" IS DISTINCT FROM OLD."deleted_at" THEN
      IF (to_jsonb(NEW) - skip) <> (to_jsonb(OLD) - skip) THEN
        RAISE EXCEPTION 'comps: listing_trash_changes_nothing_else' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW."closed_on" > today OR NEW."off_on" > today OR NEW."date_listed" > today THEN
      RAISE EXCEPTION 'comps: listing_date_in_future' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW."status" NOT IN ('Draft', 'Active') THEN
        RAISE EXCEPTION 'comps: status_change_not_allowed (new as %)', NEW."status" USING ERRCODE = '23514';
      END IF;
    ELSE
      IF NEW."code" IS DISTINCT FROM OLD."code" THEN
        RAISE EXCEPTION 'comps: listing_code_never_changes' USING ERRCODE = '23514';
      END IF;
      IF NEW."status" <> OLD."status" AND (OLD."status"::text, NEW."status"::text) NOT IN (
        ('Draft', 'Active'), ('Active', 'Reserved'), ('Reserved', 'Active'), ('Active', 'Closed'), ('Reserved', 'Closed'),
        ('Active', 'Off'), ('Reserved', 'Off'), ('Off', 'Active'), ('Closed', 'Active')) THEN
        RAISE EXCEPTION 'comps: status_change_not_allowed (% to %)', OLD."status", NEW."status" USING ERRCODE = '23514';
      END IF;
      IF OLD."status" = 'Closed' AND NEW."mode" <> OLD."mode" THEN
        RAISE EXCEPTION 'comps: closed_listing_mode_frozen' USING ERRCODE = '23514';
      END IF;
    END IF;
    SELECT "form", "category" INTO t FROM "cms"."comps_property_types" WHERE "id" = NEW."property_type_id";
    rooms := t."form" = 'condo' OR (t."form" = 'house' AND t."category" = 'Residential');
    furnish := t."form" IN ('house', 'condo') AND t."category" IN ('Residential', 'Commercial');
    IF (t."form" <> 'house' AND NEW."lot_area" IS NOT NULL)
      OR (t."form" <> 'lot' AND (NEW."frontage" IS NOT NULL OR NEW."corner" OR NEW."ridge_view" OR NEW."terrain" IS NOT NULL))
      OR (NOT rooms AND (NEW."beds" IS NOT NULL OR NEW."baths" IS NOT NULL))
      OR (t."form" NOT IN ('house', 'condo') AND NEW."parking" IS NOT NULL)
      OR (NEW."parking_included" IS NOT NULL AND NOT (t."form" = 'condo' AND coalesce(NEW."parking", 0) > 0))
      OR (t."form" <> 'house' AND (NEW."storeys" IS NOT NULL OR NEW."condition" IS NOT NULL OR NEW."year_built" IS NOT NULL))
      OR (t."form" <> 'condo' AND NEW."floor_level" IS NOT NULL)
      OR (NOT furnish AND NEW."furnishing" IS NOT NULL) THEN
      RAISE EXCEPTION 'comps: listing_field_does_not_fit_type' USING ERRCODE = '23514';
    END IF;
    SELECT "kind", "city_id" INTO pl FROM "cms"."comps_locations" WHERE "id" = NEW."place_id";
    IF NEW."barangay_id" IS NOT NULL AND (pl."kind" = 'Subdivision' OR NOT EXISTS (
      SELECT 1 FROM "cms"."comps_barangays" b WHERE b."id" = NEW."barangay_id" AND b."city_id" = pl."city_id")) THEN
      RAISE EXCEPTION 'comps: listing_barangay_does_not_fit_place' USING ERRCODE = '23514';
    END IF;
    IF NEW."phase_id" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "cms"."comps_phases" ph WHERE ph."id" = NEW."phase_id" AND ph."place_id" = NEW."place_id") THEN
      RAISE EXCEPTION 'comps: listing_phase_does_not_fit_place' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listings_b_guard" BEFORE INSERT OR UPDATE ON "cms"."comps_listings" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listings_guard"();
  CREATE TRIGGER "comps_listings_c_version" BEFORE UPDATE ON "cms"."comps_listings" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_bump_version"();

  -- History: the day and the transaction id are the database's; append-only except during the
  -- nightly purge (DATA-008).
  CREATE FUNCTION "cms"."comps_listing_history_fill"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    NEW."entered_on" := coalesce(NEW."entered_on", "cms"."comps_manila_today"()::text);
    NEW."txid" := txid_current();
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listing_history_fill" BEFORE INSERT ON "cms"."comps_listing_history" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listing_history_fill"();
  CREATE FUNCTION "cms"."comps_listing_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'DELETE' AND current_setting('zeta.purge', true) = 'on' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'comps: history_is_append_only' USING ERRCODE = '23514';
  END $$;
  CREATE TRIGGER "comps_listing_history_append_only" BEFORE UPDATE OR DELETE ON "cms"."comps_listing_history"
    FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listing_history_append_only"();
  ALTER TABLE "cms"."comps_listing_history"
    ALTER COLUMN "entered_on" SET NOT NULL,
    ALTER COLUMN "txid" SET NOT NULL,
    ADD CONSTRAINT "comps_listing_history_text" CHECK (char_length("text") BETWEEN 1 AND 300),
    ADD CONSTRAINT "comps_listing_history_day" CHECK ("entered_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  CREATE INDEX "comps_listing_history_order_idx" ON "cms"."comps_listing_history" ("listing_id", "entered_on", "created_at");

  -- Every status change writes exactly one History line of kind status in the same transaction
  -- (always-true rule 8), checked at commit.
  CREATE FUNCTION "cms"."comps_listing_status_history"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."status" IS DISTINCT FROM OLD."status" AND (
      SELECT count(*) FROM "cms"."comps_listing_history"
      WHERE "listing_id" = NEW."id" AND "kind" = 'status' AND "txid" = txid_current()) <> 1 THEN
      RAISE EXCEPTION 'comps: one_history_line_per_status_change (listing %)', NEW."id" USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER "comps_listings_status_history" AFTER UPDATE OF "status" ON "cms"."comps_listings"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listing_status_history"();

  -- Market periods (DATA-009).
  ALTER TABLE "cms"."comps_listing_periods"
    ADD CONSTRAINT "comps_listing_periods_days" CHECK ("started_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND ("ended_on" IS NULL OR "ended_on" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
    ADD CONSTRAINT "comps_listing_periods_order" CHECK ("ended_on" IS NULL OR "ended_on" >= "started_on"),
    ADD CONSTRAINT "comps_listing_periods_reason" CHECK (("ended_on" IS NULL) = ("end_reason" IS NULL));
  CREATE UNIQUE INDEX "comps_listing_periods_one_open_idx" ON "cms"."comps_listing_periods" ("listing_id") WHERE "ended_on" IS NULL;
  -- Draft: none; Active or Reserved: exactly one open; Closed or Off: none open; no overlap (in
  -- place of an exclusion constraint, so no btree_gist); the first starts on the date listed.
  CREATE FUNCTION "cms"."comps_check_listing_periods"(lid integer) RETURNS void LANGUAGE plpgsql AS $$
  DECLARE
    l record;
    n int;
    open_n int;
    first_day text;
  BEGIN
    SELECT "status", "date_listed" INTO l FROM "cms"."comps_listings" WHERE "id" = lid;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT count(*), count(*) FILTER (WHERE "ended_on" IS NULL), min("started_on") INTO n, open_n, first_day
      FROM "cms"."comps_listing_periods" WHERE "listing_id" = lid;
    IF (l."status" = 'Draft' AND n <> 0)
      OR (l."status" IN ('Active', 'Reserved') AND open_n <> 1)
      OR (l."status" IN ('Closed', 'Off') AND open_n <> 0)
      OR (n > 0 AND first_day IS DISTINCT FROM l."date_listed") THEN
      RAISE EXCEPTION 'comps: listing_periods_shape (listing %, %, % periods, % open)', lid, l."status", n, open_n USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM "cms"."comps_listing_periods" a JOIN "cms"."comps_listing_periods" b
        ON a."listing_id" = b."listing_id" AND a."id" < b."id"
      WHERE a."listing_id" = lid
        AND daterange(a."started_on"::date, coalesce(a."ended_on"::date, 'infinity'), '[)')
         && daterange(b."started_on"::date, coalesce(b."ended_on"::date, 'infinity'), '[)')) THEN
      RAISE EXCEPTION 'comps: listing_periods_overlap (listing %)', lid USING ERRCODE = '23514';
    END IF;
  END $$;
  CREATE FUNCTION "cms"."comps_listings_periods_check"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    PERFORM "cms"."comps_check_listing_periods"(NEW."id");
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER "comps_listings_periods_shape" AFTER INSERT OR UPDATE ON "cms"."comps_listings"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listings_periods_check"();
  CREATE FUNCTION "cms"."comps_periods_check"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP <> 'INSERT' THEN PERFORM "cms"."comps_check_listing_periods"(OLD."listing_id"); END IF;
    IF TG_OP <> 'DELETE' THEN PERFORM "cms"."comps_check_listing_periods"(NEW."listing_id"); END IF;
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER "comps_listing_periods_shape" AFTER INSERT OR UPDATE OR DELETE ON "cms"."comps_listing_periods"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "cms"."comps_periods_check"();

  -- Days to sell: the days in all periods, an open one counted to today (02 §4.1).
  CREATE FUNCTION "cms"."comps_days_to_sell"(lid integer) RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT coalesce(sum(coalesce("ended_on"::date, "cms"."comps_manila_today"()) - "started_on"::date), 0)::int
    FROM "cms"."comps_listing_periods" WHERE "listing_id" = lid
  $$;

  -- Photos: positions 0 to 19, one live photo per position, at most 20 live (DATA-012).
  ALTER TABLE "cms"."comps_listing_photos"
    ADD CONSTRAINT "comps_listing_photos_position" CHECK ("position" BETWEEN 0 AND 19 AND "position" = trunc("position")),
    ADD CONSTRAINT "comps_listing_photos_size" CHECK ("width" > 0 AND "height" > 0 AND "bytes" BETWEEN 1 AND 15000000),
    ADD CONSTRAINT "comps_listing_photos_name" CHECK (char_length("original_name") BETWEEN 1 AND 255);
  CREATE UNIQUE INDEX "comps_listing_photos_position_idx" ON "cms"."comps_listing_photos" ("listing_id", "position") WHERE "deleted_at" IS NULL;
  CREATE FUNCTION "cms"."comps_listing_photos_max"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."deleted_at" IS NULL AND (
      SELECT count(*) FROM "cms"."comps_listing_photos"
      WHERE "listing_id" = NEW."listing_id" AND "deleted_at" IS NULL AND "id" <> coalesce(NEW."id", -1)) >= 20 THEN
      RAISE EXCEPTION 'comps: listing_photos_max_20' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listing_photos_max" BEFORE INSERT OR UPDATE ON "cms"."comps_listing_photos" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listing_photos_max"();

  -- Documents.
  CREATE FUNCTION "cms"."comps_listing_documents_fill"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    NEW."uploaded_on" := coalesce(NEW."uploaded_on", "cms"."comps_manila_today"()::text);
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listing_documents_fill" BEFORE INSERT ON "cms"."comps_listing_documents" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listing_documents_fill"();
  ALTER TABLE "cms"."comps_listing_documents"
    ALTER COLUMN "uploaded_on" SET NOT NULL,
    ADD CONSTRAINT "comps_listing_documents_size" CHECK ("bytes" BETWEEN 1 AND 20000000),
    ADD CONSTRAINT "comps_listing_documents_name" CHECK (char_length("file_name") BETWEEN 1 AND 255);

  -- Uploads waiting to be claimed, swept after 24 hours (L5).
  CREATE INDEX "comps_uploads_sweep_idx" ON "cms"."comps_uploads" ("status", "created_at");

  -- Closed deals made from listings (DATA-006, DATA-013, always-true rules 3 and 4).
  CREATE UNIQUE INDEX "comps_deals_listing_live_idx" ON "cms"."comps_deals" ("listing_id") WHERE "listing_id" IS NOT NULL AND "deleted_at" IS NULL;
  -- deals_guard: a trash or restore changes nothing else; date sold not after today; a live deal
  -- of a Closed listing is not sold before the date listed, and its place, type, area and pin
  -- change only to follow the listing (decision 3).
  CREATE OR REPLACE FUNCTION "cms"."comps_deals_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE
    l record;
    skip text[] := ARRAY['deleted_at', 'deleted_by_id', 'deleted_reason', 'updated_at', 'version'];
  BEGIN
    IF NEW."deleted_at" IS DISTINCT FROM OLD."deleted_at" THEN
      IF (to_jsonb(NEW) - skip) <> (to_jsonb(OLD) - skip) THEN
        RAISE EXCEPTION 'comps: deal_trash_changes_nothing_else' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW."deleted_at" IS NULL AND NEW."date_sold" IS DISTINCT FROM OLD."date_sold" AND NEW."date_sold"::date > "cms"."comps_manila_today"() THEN
      RAISE EXCEPTION 'comps: date sold % is after today', NEW."date_sold" USING ERRCODE = '23514';
    END IF;
    IF NEW."listing_id" IS NOT NULL AND NEW."deleted_at" IS NULL THEN
      SELECT * INTO l FROM "cms"."comps_listings" WHERE "id" = NEW."listing_id";
      IF l."status" = 'Closed' THEN
        IF NEW."date_sold" < l."date_listed" THEN
          RAISE EXCEPTION 'comps: deal_sold_before_listed' USING ERRCODE = '23514';
        END IF;
        IF (NEW."location_id" IS DISTINCT FROM OLD."location_id" AND NEW."location_id" IS DISTINCT FROM l."place_id")
          OR (NEW."property_type_id" IS DISTINCT FROM OLD."property_type_id" AND NEW."property_type_id" IS DISTINCT FROM l."property_type_id")
          OR (NEW."area" IS DISTINCT FROM OLD."area" AND NEW."area" IS DISTINCT FROM l."area")
          OR (NEW."lat" IS DISTINCT FROM OLD."lat" AND NEW."lat" IS DISTINCT FROM l."lat")
          OR (NEW."lng" IS DISTINCT FROM OLD."lng" AND NEW."lng" IS DISTINCT FROM l."lng") THEN
          RAISE EXCEPTION 'comps: deal_listing_facts_locked' USING ERRCODE = '23514';
        END IF;
      END IF;
    END IF;
    RETURN NEW;
  END $$;
  CREATE OR REPLACE FUNCTION "cms"."comps_deals_guard_insert"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."date_sold"::date > "cms"."comps_manila_today"() THEN
      RAISE EXCEPTION 'comps: date sold % is after today', NEW."date_sold" USING ERRCODE = '23514';
    END IF;
    IF NEW."listing_id" IS NOT NULL AND EXISTS (
      SELECT 1 FROM "cms"."comps_listings" WHERE "id" = NEW."listing_id" AND "status" = 'Closed' AND NEW."date_sold" < "date_listed") THEN
      RAISE EXCEPTION 'comps: deal_sold_before_listed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;

  -- A live deal of a listing matches it at commit: the listing is a Closed sale with a price, and
  -- price, date, place, type, area, pin and days on market are the listing's.
  CREATE FUNCTION "cms"."comps_check_deal_matches"(did integer) RETURNS void LANGUAGE plpgsql AS $$
  DECLARE
    d record;
    l record;
  BEGIN
    SELECT * INTO d FROM "cms"."comps_deals" WHERE "id" = did;
    IF NOT FOUND OR d."listing_id" IS NULL OR d."deleted_at" IS NOT NULL THEN RETURN; END IF;
    SELECT * INTO l FROM "cms"."comps_listings" WHERE "id" = d."listing_id";
    IF l."status" <> 'Closed' OR l."mode" <> 'Sale' OR l."closed_price" IS NULL
      OR d."price" <> l."closed_price" OR d."date_sold" <> l."closed_on"
      OR d."location_id" IS DISTINCT FROM l."place_id" OR d."property_type_id" IS DISTINCT FROM l."property_type_id"
      OR d."area" IS DISTINCT FROM l."area" OR d."lat" IS DISTINCT FROM l."lat" OR d."lng" IS DISTINCT FROM l."lng"
      OR d."dom" IS DISTINCT FROM "cms"."comps_days_to_sell"(l."id") THEN
      RAISE EXCEPTION 'comps: deal_matches_listing (deal %, listing %)', did, l."id" USING ERRCODE = '23514';
    END IF;
  END $$;
  CREATE FUNCTION "cms"."comps_deals_match_check"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    PERFORM "cms"."comps_check_deal_matches"(NEW."id");
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER "comps_deals_matches_listing" AFTER INSERT OR UPDATE ON "cms"."comps_deals"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "cms"."comps_deals_match_check"();
  CREATE FUNCTION "cms"."comps_listings_match_check"() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE
    did integer;
  BEGIN
    FOR did IN SELECT "id" FROM "cms"."comps_deals" WHERE "listing_id" = NEW."id" AND "deleted_at" IS NULL LOOP
      PERFORM "cms"."comps_check_deal_matches"(did);
    END LOOP;
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER "comps_listings_matches_deal" AFTER UPDATE ON "cms"."comps_listings"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listings_match_check"();

  -- A type's pricing form is locked while a live deal or listing uses it (decision 21).
  CREATE OR REPLACE FUNCTION "cms"."comps_type_form_lock"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."form" IS DISTINCT FROM OLD."form" AND (
      EXISTS (SELECT 1 FROM "cms"."comps_deals" WHERE "property_type_id" = NEW."id" AND "deleted_at" IS NULL)
      OR EXISTS (SELECT 1 FROM "cms"."comps_listings" WHERE "property_type_id" = NEW."id" AND "deleted_at" IS NULL)) THEN
      RAISE EXCEPTION 'comps: type % is used, its form is locked', NEW."id" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // ---- hand-written first: the earlier function bodies back, then this migration's objects ----
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION "cms"."comps_type_form_lock"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."form" IS DISTINCT FROM OLD."form" AND EXISTS (
      SELECT 1 FROM "cms"."comps_deals" WHERE "property_type_id" = NEW."id" AND "deleted_at" IS NULL) THEN
      RAISE EXCEPTION 'comps: type % is used, its form is locked', NEW."id" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE OR REPLACE FUNCTION "cms"."comps_deals_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."deleted_at" IS NULL AND NEW."date_sold" IS DISTINCT FROM OLD."date_sold" AND NEW."date_sold"::date > "cms"."comps_manila_today"() THEN
      RAISE EXCEPTION 'comps: date sold % is after today', NEW."date_sold" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  CREATE OR REPLACE FUNCTION "cms"."comps_deals_guard_insert"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW."date_sold"::date > "cms"."comps_manila_today"() THEN
      RAISE EXCEPTION 'comps: date sold % is after today', NEW."date_sold" USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END $$;
  DROP TRIGGER IF EXISTS "comps_deals_matches_listing" ON "cms"."comps_deals";
  DROP INDEX IF EXISTS "cms"."comps_deals_listing_live_idx";
  DROP TABLE IF EXISTS "cms"."comps_listing_codes_used";
  DROP SEQUENCE IF EXISTS "cms"."comps_listing_code_seq";`)

  await db.execute(sql`
   ALTER TABLE "cms"."comps_listings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_listing_periods" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_listing_history" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_listing_photos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_listing_documents" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."comps_uploads" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."comps_listings" CASCADE;
  DROP TABLE "cms"."comps_listing_periods" CASCADE;
  DROP TABLE "cms"."comps_listing_history" CASCADE;
  DROP TABLE "cms"."comps_listing_photos" CASCADE;
  DROP TABLE "cms"."comps_listing_documents" CASCADE;
  DROP TABLE "cms"."comps_uploads" CASCADE;
  ALTER TABLE "cms"."comps_deals" DROP CONSTRAINT IF EXISTS "comps_deals_listing_id_comps_listings_id_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_listings_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_listing_periods_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_listing_history_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_listing_photos_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_listing_documents_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_comps_uploads_fk";
  
  DROP INDEX "cms"."comps_deals_listing_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_listings_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_listing_periods_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_listing_history_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_listing_photos_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_listing_documents_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_comps_uploads_id_idx";
  ALTER TABLE "cms"."comps_deals" DROP COLUMN "listing_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_listings_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_listing_periods_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_listing_history_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_listing_photos_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_listing_documents_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_uploads_id";
  DROP TYPE "cms"."enum_comps_listings_mode";
  DROP TYPE "cms"."enum_comps_listings_status";
  DROP TYPE "cms"."enum_comps_listings_terrain";
  DROP TYPE "cms"."enum_comps_listings_parking_included";
  DROP TYPE "cms"."enum_comps_listings_payment_mode";
  DROP TYPE "cms"."enum_comps_listings_price_proof";
  DROP TYPE "cms"."enum_comps_listings_off_reason";
  DROP TYPE "cms"."enum_comps_listings_agreement_type";
  DROP TYPE "cms"."enum_comps_listings_commission_type";
  DROP TYPE "cms"."enum_comps_listings_seller_phone_country";
  DROP TYPE "cms"."enum_comps_listings_seller_social_platform";
  DROP TYPE "cms"."enum_comps_listing_periods_end_reason";
  DROP TYPE "cms"."enum_comps_listing_history_kind";
  DROP TYPE "cms"."enum_comps_listing_photos_content_type";
  DROP TYPE "cms"."enum_comps_listing_documents_slot";
  DROP TYPE "cms"."enum_comps_uploads_kind";
  DROP TYPE "cms"."enum_comps_uploads_status";`)

  // The listing tables took their triggers with them; their functions go last.
  await db.execute(sql`
  DROP FUNCTION IF EXISTS "cms"."comps_listings_match_check"();
  DROP FUNCTION IF EXISTS "cms"."comps_deals_match_check"();
  DROP FUNCTION IF EXISTS "cms"."comps_check_deal_matches"(integer);
  DROP FUNCTION IF EXISTS "cms"."comps_listing_documents_fill"();
  DROP FUNCTION IF EXISTS "cms"."comps_listing_photos_max"();
  DROP FUNCTION IF EXISTS "cms"."comps_days_to_sell"(integer);
  DROP FUNCTION IF EXISTS "cms"."comps_periods_check"();
  DROP FUNCTION IF EXISTS "cms"."comps_listings_periods_check"();
  DROP FUNCTION IF EXISTS "cms"."comps_check_listing_periods"(integer);
  DROP FUNCTION IF EXISTS "cms"."comps_listing_status_history"();
  DROP FUNCTION IF EXISTS "cms"."comps_listing_history_append_only"();
  DROP FUNCTION IF EXISTS "cms"."comps_listing_history_fill"();
  DROP FUNCTION IF EXISTS "cms"."comps_listings_guard"();
  DROP FUNCTION IF EXISTS "cms"."comps_listings_fill"();`)
}
