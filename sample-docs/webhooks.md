# Troubleshooting Webhooks

Webhooks deliver event notifications to a URL you configure. This guide covers
the most common delivery failures.

## 401 Unauthorized

A `401` from your endpoint means signature verification failed on your side, or
the platform could not authenticate to your URL.

Most often this is a **signing secret mismatch**: each webhook endpoint has its
own signing secret, and the secret is rotated whenever the endpoint URL is
changed. If you recently edited the endpoint, copy the new signing secret from
**Settings → Webhooks → [endpoint] → Signing secret** and update your verifier.

Checklist:

- Confirm you are verifying against the secret for the correct endpoint.
- Ensure your server compares the `X-Signature` header using the raw request
  body, before any JSON parsing or middleware reformatting.
- Check that the timestamp in the signature is within the 5-minute tolerance;
  large clock skew on your server will fail verification.

## 5xx and retries

If your endpoint returns a `5xx` or times out, the platform retries with
exponential backoff for up to 24 hours. Return a `2xx` as soon as you have
accepted the event; do heavy processing asynchronously so deliveries don't time
out.

## Inspecting deliveries

The **Webhooks → Deliveries** log shows each attempt, the response code, and the
payload, and lets you replay any event for debugging.
