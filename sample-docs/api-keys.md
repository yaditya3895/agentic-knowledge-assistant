# Managing API Keys

API keys authenticate requests to the platform API. Each workspace can have
multiple keys, and keys can be scoped to specific environments.

## Creating a key

1. Open **Settings → API Keys** in the workspace dashboard.
2. Click **Create key**, give it a descriptive name, and choose a scope
   (Read-only, Read-write, or Admin).
3. Copy the key immediately. For security, the full key value is shown only
   once and cannot be retrieved later.

## Rotating or resetting a customer's key

Support agents with the Admin role can rotate a key on a customer's behalf:

1. Find the workspace in the Admin console and open the **API Keys** tab.
2. Select the key and click **Rotate**. A new key is generated and the old key
   is revoked after a 24-hour grace period to avoid breaking live integrations.
3. Notify the customer that the previous key will stop working after the grace
   period so they can update their integrations.

Resetting a key cannot be undone. If a key is suspected to be compromised, use
**Revoke immediately** instead of Rotate to end the grace period at once.

## Rate limits

Keys are subject to the workspace plan's rate limit. A `429 Too Many Requests`
response includes a `Retry-After` header indicating when to retry.
