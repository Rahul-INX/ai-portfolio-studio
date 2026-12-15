# Admin interaction deletion API contract

## `DELETE /api/admin/interactions`

Permanently delete explicitly selected admin interaction records. The endpoint
is restricted to an authenticated `ADMIN` session, matching the existing
interaction read routes.

### Request

```json
{
  "items": [
    { "type": "portfolio-chat", "id": "conversation-id" },
    { "type": "job-fit", "id": "inquiry-id" }
  ]
}
```

- `items`: required array with 1–50 entries.
- Each entry has a non-empty `id` (maximum 128 characters) and a `type` of
  `portfolio-chat` or `job-fit`.
- Duplicate `(type, id)` entries are rejected.
- Unknown object keys are rejected.

### Authorization and outcomes

| Status | Meaning | Body |
|---:|---|---|
| 200 | Request processed; some or all records may have been deleted | `{ "deleted": [{"type":"…","id":"…"}], "failed": [{"type":"…","id":"…","error":"…"}] }` |
| 400 | Invalid JSON or selection | `{ "error": "…" }` |
| 401 | No authenticated user session | `{ "error": "Unauthorized" }` |
| 403 | Authenticated user is not an admin | `{ "error": "Forbidden" }` |
| 503 | Interaction database is unavailable before processing | `{ "error": "Interaction storage is unavailable." }` |

Missing or already deleted records are reported under `failed` as
`not found or no longer available`; a storage or Drive cleanup failure is
reported with a safe generic message. A failed Job Fit deletion keeps its
inquiry and message history. Successful Job Fit deletion cascades to its chats,
processing events, and share links. A successful portfolio-chat deletion
cascades to its turns. Job Fit Drive assets are removed when unreferenced by
other content; shared assets are retained.

### Processing limits

- Up to 50 selected records per request.
- The UI asks for confirmation before submitting a permanent deletion.
- Results are per record so partial failures remain visible and retryable.
- The endpoint returns `Cache-Control: no-store` and does not echo message
  content, filenames, tokens, or database/Drive error details.

## Review checklist

- Matches the existing admin role guard.
- Validates type, ID, batch size, and duplicate entries at the API boundary.
- Bounds concurrent work and exposes partial results without hiding failures.
- Does not report a Job Fit record deleted if its required Drive cleanup fails.
- Cascades only data owned by the selected interaction and protects shared
  portfolio assets.
