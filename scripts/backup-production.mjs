import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const client = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(process.cwd(), "backups", `production-${stamp}`);
await mkdir(root, { recursive: true });

const tables = [
  "profiles",
  "golfers",
  "golfer_members",
  "courses",
  "course_covers",
  "rounds",
  "memories",
  "achievements",
  "tournaments",
  "photos",
  "goals",
  "ai_requests",
  "memory_stamps",
  "passport_share_tokens",
  "range_days",
  "range_links",
  "saved_shares",
  "course_photo_usage",
];
const manifest = {
  format_version: 2,
  manifest_file: "manifest.json",
  created_at: new Date().toISOString(),
  source: new URL(supabaseUrl).host,
  sensitivity:
    "Restricted: contains account data, private passport records, share-token records, and uploaded files.",
  tables: {},
  auth: {},
  storage: {},
  storage_bytes: {},
  artifacts: [],
};

function artifactPath(outputPath) {
  return relative(root, outputPath).replaceAll("\\", "/");
}

async function writeArtifact(outputPath, data, details) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, bytes);
  manifest.artifacts.push({
    path: artifactPath(outputPath),
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    ...details,
  });
}

async function writeJsonArtifact(filename, value, details) {
  await writeArtifact(
    join(root, filename),
    `${JSON.stringify(value, null, 2)}\n`,
    { media_type: "application/json", ...details },
  );
}

for (const table of tables) {
  const rows = [];
  for (let start = 0;; start += 1000) {
    const result = await client.from(table).select("*").order(
      table === "course_covers" ? "course_id" : "id",
      { ascending: true },
    ).range(
      start,
      start + 999,
    );
    if (result.error) throw new Error(`${table}: ${result.error.message}`);
    rows.push(...result.data);
    if (result.data.length < 1000) break;
  }
  manifest.tables[table] = rows.length;
  await writeJsonArtifact(`${table}.json`, rows, {
    kind: "database_table",
    table,
    records: rows.length,
  });
}

const authUsers = [];
const authUsersPerPage = 1000;
for (let page = 1;; page += 1) {
  const result = await client.auth.admin.listUsers({
    page,
    perPage: authUsersPerPage,
  });
  if (result.error) throw new Error(`auth users: ${result.error.message}`);
  const pageUsers = Array.isArray(result.data?.users) ? result.data.users : [];
  authUsers.push(...pageUsers);
  if (pageUsers.length < authUsersPerPage) break;
}
manifest.auth.users = authUsers.length;
await writeJsonArtifact("auth_users.json", authUsers, {
  kind: "auth_users",
  records: authUsers.length,
});

async function backupFolder(bucketId, prefix = "") {
  for (let offset = 0;; offset += 100) {
    const listing = await client.storage.from(bucketId).list(prefix, {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (listing.error) throw new Error(`${bucketId}/${prefix}: ${listing.error.message}`);
    for (const item of listing.data) {
      const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id) {
        await backupFolder(bucketId, objectPath);
        continue;
      }
      const downloaded = await client.storage.from(bucketId).download(objectPath);
      if (downloaded.error) {
        throw new Error(`${bucketId}/${objectPath}: ${downloaded.error.message}`);
      }
      const outputPath = join(root, "storage", bucketId, ...objectPath.split("/"));
      const bytes = Buffer.from(await downloaded.data.arrayBuffer());
      await writeArtifact(outputPath, bytes, {
        kind: "storage_object",
        bucket: bucketId,
        object_path: objectPath,
      });
      manifest.storage[bucketId] = (manifest.storage[bucketId] || 0) + 1;
      manifest.storage_bytes[bucketId] = (manifest.storage_bytes[bucketId] || 0) + bytes.length;
    }
    if (listing.data.length < 100) break;
  }
}

const buckets = await client.storage.listBuckets();
if (buckets.error) throw new Error(`storage buckets: ${buckets.error.message}`);
for (const bucket of buckets.data) {
  manifest.storage[bucket.id] = 0;
  manifest.storage_bytes[bucket.id] = 0;
  await backupFolder(bucket.id);
}

manifest.totals = {
  table_rows: Object.values(manifest.tables).reduce((sum, count) => sum + count, 0),
  auth_users: manifest.auth.users,
  storage_objects: Object.values(manifest.storage).reduce((sum, count) => sum + count, 0),
  storage_bytes: Object.values(manifest.storage_bytes).reduce((sum, count) => sum + count, 0),
  artifacts: manifest.artifacts.length,
};
await writeFile(join(root, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify(
  {
    backup_directory: root,
    created_at: manifest.created_at,
    source: manifest.source,
    tables: manifest.tables,
    auth: manifest.auth,
    storage: manifest.storage,
    totals: manifest.totals,
    sensitivity: manifest.sensitivity,
  },
  null,
  2,
));
