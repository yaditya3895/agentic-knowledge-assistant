import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";

/**
 * Centralised model construction so every node uses the same configuration
 * and the provider can be swapped in one place (OpenAI, Azure OpenAI, or any
 * OpenAI-compatible gateway via OPENAI_BASE_URL).
 */

const baseConfig = {
  apiKey: process.env.OPENAI_API_KEY,
  configuration: process.env.OPENAI_BASE_URL
    ? { baseURL: process.env.OPENAI_BASE_URL }
    : undefined,
};

/**
 * Chat model used by the planner / answer / self-check nodes.
 * @param temperature lower for deterministic reasoning, higher for drafting.
 */
export function getChatModel(temperature = 0): ChatOpenAI {
  return new ChatOpenAI({
    ...baseConfig,
    model: process.env.LLM_MODEL ?? "gpt-4o-mini",
    temperature,
  });
}

/** Embedding model used for ingestion and query-time retrieval. Must match
 *  PINECONE_DIMENSION configured for the index. */
export function getEmbeddings(): OpenAIEmbeddings {
  return new OpenAIEmbeddings({
    ...baseConfig,
    model: process.env.EMBEDDING_MODEL ?? "text-embedding-3-small",
  });
}
