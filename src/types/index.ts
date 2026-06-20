/**
 * Shared domain types used across the agent graph, API routes, and UI.
 */

/** A single retrieved chunk with its provenance, used for grounding + citations. */
export interface SourceChunk {
  /** Stable id of the chunk in the vector store. */
  id: string;
  /** The chunk text that was embedded and retrieved. */
  content: string;
  /** Cosine similarity (or other) score returned by Pinecone. */
  score: number;
  /** Provenance metadata carried from ingestion. */
  metadata: SourceMetadata;
}

export interface SourceMetadata {
  /** Human-readable document title. */
  title: string;
  /** Origin system: "pdf" | "wiki" | "ticket" | etc. */
  sourceType: string;
  /** URL or file path back to the original document. */
  url?: string;
  /** Page number / section anchor when available. */
  locator?: string;
  /** Unity Catalog asset identifier this chunk was governed under. */
  ucAsset?: string;
  /** Ingestion-time document version, mirrored from MLflow/UC. */
  version?: string;
}

/** A citation surfaced to the user, derived from a SourceChunk. */
export interface Citation {
  marker: number; // [1], [2], ...
  title: string;
  url?: string;
  locator?: string;
  sourceType: string;
}

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  citations?: Citation[];
  confidence?: number;
  escalated?: boolean;
  /** Echoed back so the UI can attach feedback to a specific run. */
  runId?: string;
}

/** Why a run was escalated to a human. */
export type EscalationReason =
  | "low_confidence"
  | "no_documents"
  | "max_steps_exceeded"
  | "self_check_failed";

export interface FeedbackPayload {
  runId: string;
  rating: "up" | "down";
  comment?: string;
  /** The question + answer pair, so feedback is self-contained for review. */
  question: string;
  answer: string;
}
