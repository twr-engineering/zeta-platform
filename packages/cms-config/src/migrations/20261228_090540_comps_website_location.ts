import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Zeta Comps, issue #120 part A: the website shows a circle in place of the pin, and listings from
 * Respacio may be published with details missing.
 *
 * - `web_move_east`, `web_move_north`: the circle's center is the pin moved by these metres. The
 *   database picks them once per listing and keeps them whatever a write sends, so nobody can
 *   average many circles back to the property.
 * - Saved listings get a move here, the same one for the same property, and stay "area only".
 * - `imported` is set for the listings the import already brought in.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "cms"."enum_comps_listing_history_kind" ADD VALUE 'web_location' BEFORE 'date_listed';
  ALTER TABLE "cms"."comps_listings" ADD COLUMN "web_exact" boolean DEFAULT false NOT NULL;
  ALTER TABLE "cms"."comps_listings" ADD COLUMN "web_move_east" numeric;
  ALTER TABLE "cms"."comps_listings" ADD COLUMN "web_move_north" numeric;
  ALTER TABLE "cms"."comps_listings" ADD COLUMN "imported" boolean DEFAULT false NOT NULL;

  -- The rows already saved. Without the table's own triggers, so no version goes up and nobody
  -- with a form open is told that someone else changed the listing.
  ALTER TABLE "cms"."comps_listings" DISABLE TRIGGER USER;
  UPDATE "cms"."comps_listings" l
    SET "web_move_east" = round((m.d * cos(m.a))::numeric), "web_move_north" = round((m.d * sin(m.a))::numeric)
    FROM (SELECT "id", random() * 2 * pi() AS a, sqrt(104 ^ 2 + random() * (240 ^ 2 - 104 ^ 2)) AS d FROM "cms"."comps_listings" OFFSET 0) m
    WHERE l."id" = m."id";
  UPDATE "cms"."comps_listings" l
    SET "web_move_east" = f."web_move_east", "web_move_north" = f."web_move_north"
    FROM (
      SELECT DISTINCT ON ("place_id", "phase_id", "property_key") "id", "place_id", "phase_id", "property_key", "web_move_east", "web_move_north"
      FROM "cms"."comps_listings" WHERE coalesce("property_key", '') <> ''
      ORDER BY "place_id", "phase_id", "property_key", "id") f
    WHERE l."place_id" = f."place_id" AND l."phase_id" IS NOT DISTINCT FROM f."phase_id" AND l."property_key" = f."property_key" AND l."id" <> f."id";
  UPDATE "cms"."comps_listings" SET "imported" = true
    WHERE "id" IN (SELECT "listing_id" FROM "cms"."comps_imports" WHERE "listing_id" IS NOT NULL);
  ALTER TABLE "cms"."comps_listings" ENABLE TRIGGER USER;

  ALTER TABLE "cms"."comps_listings"
    ALTER COLUMN "web_move_east" SET NOT NULL,
    ALTER COLUMN "web_move_north" SET NOT NULL,
    ADD CONSTRAINT "comps_listings_web_move" CHECK (sqrt("web_move_east" ^ 2 + "web_move_north" ^ 2) BETWEEN 103 AND 241);

  -- A new listing takes the move of the same property (place, phase and property key) when Comps
  -- has it, deleted or not, else a random one of 104 to 240 m. An update never changes it, with one
  -- exception: a draft, which was never on the website, takes the other listing's move when it
  -- becomes the same property. So one property never gets two circles.
  CREATE FUNCTION "cms"."comps_listings_web_move"() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE
    twin record;
    a double precision;
    d double precision;
  BEGIN
    IF TG_OP = 'UPDATE' THEN
      NEW."web_move_east" := OLD."web_move_east";
      NEW."web_move_north" := OLD."web_move_north";
      IF OLD."status" <> 'Draft' OR (NEW."place_id" = OLD."place_id" AND NEW."phase_id" IS NOT DISTINCT FROM OLD."phase_id"
        AND NEW."property_key" IS NOT DISTINCT FROM OLD."property_key") THEN
        RETURN NEW;
      END IF;
    END IF;
    IF coalesce(NEW."property_key", '') <> '' THEN
      SELECT "web_move_east" AS e, "web_move_north" AS n INTO twin FROM "cms"."comps_listings"
        WHERE "place_id" = NEW."place_id" AND "phase_id" IS NOT DISTINCT FROM NEW."phase_id"
          AND "property_key" = NEW."property_key" AND "id" <> NEW."id"
        ORDER BY "id" LIMIT 1;
      IF FOUND THEN
        NEW."web_move_east" := twin.e;
        NEW."web_move_north" := twin.n;
        RETURN NEW;
      END IF;
    END IF;
    IF TG_OP = 'INSERT' THEN
      a := random() * 2 * pi();
      d := sqrt(104 ^ 2 + random() * (240 ^ 2 - 104 ^ 2));
      NEW."web_move_east" := round((d * cos(a))::numeric);
      NEW."web_move_north" := round((d * sin(a))::numeric);
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER "comps_listings_a_web_move" BEFORE INSERT OR UPDATE ON "cms"."comps_listings" FOR EACH ROW EXECUTE FUNCTION "cms"."comps_listings_web_move"();`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TRIGGER IF EXISTS "comps_listings_a_web_move" ON "cms"."comps_listings";
  DROP FUNCTION IF EXISTS "cms"."comps_listings_web_move"();
  ALTER TABLE "cms"."comps_listings" DROP CONSTRAINT IF EXISTS "comps_listings_web_move";
  ALTER TABLE "cms"."comps_listings" DROP COLUMN "web_exact";
  ALTER TABLE "cms"."comps_listings" DROP COLUMN "web_move_east";
  ALTER TABLE "cms"."comps_listings" DROP COLUMN "web_move_north";
  ALTER TABLE "cms"."comps_listings" DROP COLUMN "imported";
  -- History is append-only, so its website lines stay, under the kind that was there before.
  ALTER TABLE "cms"."comps_listing_history" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "cms"."enum_comps_listing_history_kind";
  CREATE TYPE "cms"."enum_comps_listing_history_kind" AS ENUM('created', 'status', 'price', 'price_hidden', 'date_listed', 'files', 'deal');
  ALTER TABLE "cms"."comps_listing_history" ALTER COLUMN "kind" SET DATA TYPE "cms"."enum_comps_listing_history_kind"
    USING (CASE WHEN "kind" = 'web_location' THEN 'price_hidden' ELSE "kind" END)::"cms"."enum_comps_listing_history_kind";`)
}
