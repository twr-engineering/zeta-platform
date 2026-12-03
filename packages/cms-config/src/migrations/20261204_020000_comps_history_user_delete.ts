import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Listing History stays append-only (DATA-008), but deleting a user must work: the foreign key
 * `created_by_id … on delete set null` updates that user's History rows, and the append-only
 * trigger refused every update, so no user who had ever written History could be deleted (found
 * in the v2 M9 pass: `staging:reset --test-users` failed). The one update now let through is that
 * set-null: only `created_by_id` going from a user to null, with every other column unchanged.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION "cms"."comps_listing_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'DELETE' AND current_setting('zeta.purge', true) = 'on' THEN RETURN OLD; END IF;
    IF TG_OP = 'UPDATE' AND OLD."created_by_id" IS NOT NULL AND NEW."created_by_id" IS NULL
       AND (to_jsonb(NEW) - 'created_by_id') = (to_jsonb(OLD) - 'created_by_id') THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'comps: history_is_append_only' USING ERRCODE = '23514';
  END $$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION "cms"."comps_listing_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP = 'DELETE' AND current_setting('zeta.purge', true) = 'on' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'comps: history_is_append_only' USING ERRCODE = '23514';
  END $$;
  `)
}
