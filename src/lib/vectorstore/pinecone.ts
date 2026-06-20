import { Pinecone } from "@pinecone-database/pinecone";
import { getEmbeddings } from "@/lib/llm/models";
import type { SourceChunk, SourceMetadata } from "@/types";

/**
 * Thin wrapper around the Pinecone client used by both the ingestion script
 * and the retriever node. Keeps index/namespace handling in one place.
 */

let client: Pinecone | null = null;

function getClient(): Pinecone {
  if (!client) {
    const apiKey = process.env.PINECONE_API_KEY;
    if (!apiKey) throw new Error("PINECONE_API_KEY is not set");
    client = new Pinecone({ apiKey });
  }
  return client;
}

function indexName(): string {
  const name = process.env.PINECONE_INDEX;
  if (!name) throw new Error("PINECONE_INDEX is not set");
  return name;
}

function namespace(): string {
  return process.env.PINECONE_NAMESPACE ?? "default";
}

/** Create the index if it does not exist yet. Called by the ingest script. */
export async function ensureIndex(): Promise<void> {
  const pc = getClient();
  const name = indexName();
  const dimension = Number(process.env.PINECONE_DIMENSION ?? "1536");

  const existing = await pc.listIndexes();
  if (existing.indexes?.some((i) => i.name === name)) return;

  await pc.createIndex({
    name,
    dimension,
    metric: "cosine",
    spec: { serverless: { cloud: "aws", region: "us-east-1" } },
    waitUntilReady: true,
  });
}

export interface UpsertRecord {
  id: string;
  text: string;
  metadata: SourceMetadata;
}

/** Embed and upsert a batch of chunks. */
export async function upsertChunks(records: UpsertRecord[]): Promise<void> {
  if (records.length === 0) return;
  const embeddings = getEmbeddings();
  const vectors = await embeddings.embedDocuments(records.map((r) => r.text));

  const index = getClient().index(indexName()).namespace(namespace());
  await index.upsert(
    records.map((r, i) => ({
      id: r.id,
      values: vectors[i],
      // Pinecone metadata must be flat primitives; store text alongside.
      metadata: { ...r.metadata, text: r.text } as Record<string, unknown>,
    }))
  );
}

/**
 * Semantic search. Embeds the query, retrieves top-k chunks, and maps them
 * back into typed SourceChunk objects for grounding and citations.
 */
export async function semanticSearch(
  query: string,
  topK = Number(process.env.RETRIEVER_TOP_K ?? "6")
): Promise<SourceChunk[]> {
  const embeddings = getEmbeddings();
  const queryVector = await embeddings.embedQuery(query);

  const index = getClient().index(indexName()).namespace(namespace());
  const result = await index.query({
    vector: queryVector,
    topK,
    includeMetadata: true,
  });

  return (result.matches ?? []).map((match) => {
    const md = (match.metadata ?? {}) as Record<string, unknown>;
    const { text, ...rest } = md;
    return {
      id: match.id,
      content: typeof text === "string" ? text : "",
      score: match.score ?? 0,
      metadata: rest as unknown as SourceMetadata,
    };
  });
}
