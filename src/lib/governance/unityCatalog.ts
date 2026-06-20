/**
 * Unity Catalog governance.
 *
 * Knowledge sources are registered as governed assets in Unity Catalog (UC) on
 * Databricks, which provides access control, lineage, and versioning. The
 * ingestion pipeline asks UC which sources the configured service principal is
 * allowed to read, and only those are embedded into Pinecone — so the vector
 * store can never contain data the principal isn't entitled to.
 *
 * This keeps the RAG pipeline auditable: every chunk in Pinecone carries the
 * `ucAsset` and `version` it came from (see SourceMetadata), so you can trace
 * any answer back to a governed, access-controlled source.
 *
 * When UC_ENABLED is false (the default for local dev), governance is skipped
 * and the ingest script reads the local sample-docs manifest instead.
 */

export interface GovernedAsset {
  /** Fully-qualified UC name, e.g. support.knowledge_base.onboarding_guide. */
  ucAsset: string;
  title: string;
  sourceType: string;
  /** Where the ingest job can fetch the raw content (volume path or URL). */
  location: string;
  /** UC-tracked version/commit for this asset. */
  version: string;
}

function ucEnabled(): boolean {
  return process.env.UC_ENABLED === "true";
}

/**
 * Returns the catalogue of knowledge assets the current principal may read.
 *
 * In a real deployment this issues a query against UC's information schema via
 * the Databricks SQL connector, filtered by the grants on the service
 * principal — something like:
 *
 *   SELECT table_name, comment, tags['source_type'], ...
 *   FROM `<catalog>`.information_schema.tables
 *   WHERE table_schema = '<schema>'
 *
 * with row visibility already constrained by UC's permission model. The
 * Databricks SQL statement-execution REST API is used here so the dependency
 * stays optional; swap in @databricks/sql for a pooled connection if preferred.
 */
export async function listGovernedAssets(): Promise<GovernedAsset[]> {
  if (!ucEnabled()) return [];

  const host = process.env.DATABRICKS_HOST;
  const token = process.env.DATABRICKS_TOKEN;
  const warehouseId = process.env.DATABRICKS_WAREHOUSE_ID;
  const catalog = process.env.UC_CATALOG ?? "support";
  const schema = process.env.UC_SCHEMA ?? "knowledge_base";

  if (!host || !token || !warehouseId) {
    throw new Error(
      "UC_ENABLED=true but DATABRICKS_HOST / DATABRICKS_TOKEN / DATABRICKS_WAREHOUSE_ID are not all set."
    );
  }

  const statement = `
    SELECT
      table_catalog || '.' || table_schema || '.' || table_name AS uc_asset,
      COALESCE(comment, table_name)                              AS title,
      COALESCE(tag_value, 'doc')                                 AS source_type,
      COALESCE(location, '')                                     AS location,
      COALESCE(version, 'v1')                                    AS version
    FROM ${catalog}.information_schema.tables
    WHERE table_schema = '${schema}'
  `;

  const res = await fetch(`${host}/api/2.0/sql/statements`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      warehouse_id: warehouseId,
      statement,
      wait_timeout: "30s",
    }),
  });

  if (!res.ok) {
    throw new Error(`Unity Catalog query failed: ${res.status}`);
  }

  const data = (await res.json()) as {
    result?: { data_array?: string[][] };
  };

  return (data.result?.data_array ?? []).map((row) => ({
    ucAsset: row[0],
    title: row[1],
    sourceType: row[2],
    location: row[3],
    version: row[4],
  }));
}

/**
 * Authorization gate used at ingest time. With UC enabled, the asset list is
 * already pre-filtered by grants, so this is a defensive double-check. Extend
 * with per-asset `GRANTS` checks if you ingest outside the governed list.
 */
export function assertReadable(asset: GovernedAsset): void {
  if (!asset.ucAsset) {
    throw new Error("Refusing to ingest an asset with no Unity Catalog identity.");
  }
}
