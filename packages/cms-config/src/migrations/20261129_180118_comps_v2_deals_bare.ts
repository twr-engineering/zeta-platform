import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Comps PRD v2 furnishing (K2, P27): v1.2 stored `Unfurnished` but showed it as "Bare", so every
 * existing `Unfurnished` deal is what its author picked as "Bare". v2 stores four values; those
 * rows move to `Bare`. Its own migration: the enum value added by 20261129_180117 can only be
 * used after that transaction commits.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`UPDATE "cms"."comps_deals" SET "furn" = 'Bare' WHERE "furn" = 'Unfurnished';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`UPDATE "cms"."comps_deals" SET "furn" = 'Unfurnished' WHERE "furn" = 'Bare';`)
}
