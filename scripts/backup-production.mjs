import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const client = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(process.cwd(), "backups", `pre-scrapbook-${stamp}`);
await mkdir(root, { recursive: true });

const tables = [
  "profiles",
  "golfers",
  "golfer_members",
  "courses",
  "rounds",
  "memories",
  "achievements",
  "tournaments",
  "photos",
  "goals",
  "ai_requests"
];
const manifest = {
  created_at: new Date().toISOString(),
  source: new URL(supabaseUrl).host,
  tables: {},
  storage: {}
};

for (const table of tables) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const result = await client.from(table).select("*").range(start, start + 999);
    if (result.error) throw new Error(`${table}: ${result.error.message}`);
    rows.push(...result.data);
    if (result.data.length < 1000) break;
  }
  manifest.tables[table] = rows.length;
  await writeFile(join(root, `${table}.json`), JSON.stringify(rows, null, 2));
}

async function backupFolder(bucketId, prefix = "") {
  for (let offset = 0; ; offset += 100) {
    const listing = await client.storage.from(bucketId).list(prefix, {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" }
    });
    if (listing.error) throw new Error(`${bucketId}/${prefix}: ${listing.error.message}`);
    for (const item of listing.data) {
      const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id) {
        await backupFolder(bucketId, objectPath);
        continue;
      }
      const downloaded = await client.storage.from(bucketId).download(objectPath);
      if (downloaded.error) throw new Error(`${bucketId}/${objectPath}: ${downloaded.error.message}`);
      const outputPath = join(root, "storage", bucketId, ...objectPath.split("/"));
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, Buffer.from(await downloaded.data.arrayBuffer()));
      manifest.storage[bucketId] = (manifest.storage[bucketId] || 0) + 1;
    }
    if (listing.data.length < 100) break;
  }
}

const buckets = await client.storage.listBuckets();
if (buckets.error) throw new Error(`storage buckets: ${buckets.error.message}`);
for (const bucket of buckets.data) {
  manifest.storage[bucket.id] = 0;
  await backupFolder(bucket.id);
}

await writeFile(join(root, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ backup_directory: root, ...manifest }, null, 2));
