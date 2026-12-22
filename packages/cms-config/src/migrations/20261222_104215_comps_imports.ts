import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "cms"."comps_imports" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source_ref" varchar NOT NULL,
  	"listing_id" integer,
  	"source" jsonb NOT NULL,
  	"saved" jsonb NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "comps_imports_id" integer;
  ALTER TABLE "cms"."comps_imports" ADD CONSTRAINT "comps_imports_listing_id_comps_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "cms"."comps_listings"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "comps_imports_source_ref_idx" ON "cms"."comps_imports" USING btree ("source_ref");
  CREATE INDEX "comps_imports_listing_idx" ON "cms"."comps_imports" USING btree ("listing_id");
  CREATE INDEX "comps_imports_updated_at_idx" ON "cms"."comps_imports" USING btree ("updated_at");
  CREATE INDEX "comps_imports_created_at_idx" ON "cms"."comps_imports" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_comps_imports_fk" FOREIGN KEY ("comps_imports_id") REFERENCES "cms"."comps_imports"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_comps_imports_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("comps_imports_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."comps_imports" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."comps_imports" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_comps_imports_fk";

  DROP INDEX IF EXISTS "cms"."payload_locked_documents_rels_comps_imports_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "comps_imports_id";`)
}
