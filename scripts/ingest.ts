/**
 * Ingestion pipeline: governed sources → chunks → embeddings → Pinecone.
 *
 * Run with:  npm run ingest
 *
 * Two modes:
 *  - UC_ENABLED=true  → pull the governed asset list from Unity Catalog and
 *    fetch each asset's content from its registered location.
 *  - UC_ENABLED=false → read sample-docs/manifest.json and the local markdown
 *    files (the default, so the project runs end-to-end without Databricks).
 *
 * Every chunk is tagged with its source title, type, URL, UC asset id, and
 * version, so answers can cite governed, auditable sources.
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ensureIndex, upsertChunks, type UpsertRecord } from "@/lib/vectorstore/pinecone";
import { listGovernedAssets, assertReadable } from "@/lib/governance/unityCatalog";
import type { SourceMetadata } from "@/types";

const SAMPLE_DIR = join(process.cwd(), "sample-docs");

interface IngestItem {
  ucAsset: string;
  title: string;
  sourceType: string;
  url?: string;
  version: string;
  content: string;
}

async function loadItems(): Promise<IngestItem[]> {
  if (process.env.UC_ENABLED === "true") {
    console.log("→ Unity Catalog enabled: listing governed assets…");
    const assets = await listGovernedAssets();
    const items: IngestItem[] = [];
    for (const a of assets) {
      assertReadable(a);
      // In a real deployment, fetch the asset's content from its UC location
      // (a Volume path or external URL). Here we read it as a URL if provided.
      const content = a.location.startsWith("http")
        ? await (await fetch(a.location)).text()
        : await readFile(a.location, "utf8");
      items.push({
        ucAsset: a.ucAsset,
        title: a.title,
        sourceType: a.sourceType,
        url: a.location.startsWith("http") ? a.location : undefined,
        version: a.version,
        content,
      });
    }
    return items;
  }

  console.log("→ Unity Catalog disabled: reading local sample-docs manifest…");
  const manifest = JSON.parse(
    await readFile(join(SAMPLE_DIR, "manifest.json"), "utf8")
  ) as { assets: Array<Record<string, string>> };

  return Promise.all(
    manifest.assets.map(async (a) => ({
      ucAsset: a.ucAsset,
      title: a.title,
      sourceType: a.sourceType,
      url: a.url,
      version: a.version,
      content: await readFile(join(SAMPLE_DIR, a.file), "utf8"),
    }))
  );
}

/**
 * Paragraph-aware chunker with overlap. Keeps related sentences together and
 * carries a little overlap so context isn't cut mid-thought between chunks.
 */
function chunk(text: string, size = 900, overlap = 150): string[] {
  const paras = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  for (const para of paras) {
    if (current && current.length + para.length + 2 > size) {
      chunks.push(current.trim());
      // Start the next chunk with the tail of the previous one for overlap.
      current = current.slice(Math.max(0, current.length - overlap));
    }
    current += (current ? "\n\n" : "") + para;
  }
  if (current.trim()) chunks.push(current.trim());

  return chunks;
}

async function main() {
  console.log("Ensuring Pinecone index exists…");
  await ensureIndex();

  const items = await loadItems();
  console.log(`Loaded ${items.length} source document(s).`);

  const records: UpsertRecord[] = [];
  for (const item of items) {
    const pieces = chunk(item.content);
    pieces.forEach((content, i) => {
      const metadata: SourceMetadata = {
        title: item.title,
        sourceType: item.sourceType,
        url: item.url,
        locator: `chunk ${i + 1}/${pieces.length}`,
        ucAsset: item.ucAsset,
        version: item.version,
      };
      records.push({
        id: `${item.ucAsset}#${i}`,
        text: content,
        metadata,
      });
    });
    console.log(`  • ${item.title}: ${pieces.length} chunk(s)`);
  }

  console.log(`Embedding + upserting ${records.length} chunk(s) to Pinecone…`);
  // Upsert in batches to stay within request size limits.
  const BATCH = 50;
  for (let i = 0; i < records.length; i += BATCH) {
    await upsertChunks(records.slice(i, i + BATCH));
    console.log(`  upserted ${Math.min(i + BATCH, records.length)}/${records.length}`);
  }

  console.log("✓ Ingestion complete.");
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
