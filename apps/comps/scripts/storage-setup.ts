/**
 * `pnpm storage:setup`: makes the two private buckets on a local S3 store (MinIO, see
 * `.local/minio.sh`). Production buckets on Supabase are made by hand in the dashboard;
 * `ensureBuckets` refuses any non-local endpoint.
 */
import { ensureBuckets, storageConfigured } from '../src/lib/storage'

if (!storageConfigured()) {
  console.error('storage:setup: STORAGE_S3_* variables are not set')
  process.exit(1)
}
await ensureBuckets()
console.info('storage:setup: buckets ready')
