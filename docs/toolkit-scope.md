# Toolkit-first workspace

The toolkit catalog is managed through reviewed source-code changes in
`apps/web/lib/tool-catalog.ts`. It starts empty; new tools are added individually.
The app no longer contains a tool registration or edit form. Existing valid
browser registrations remain visible and cannot override code-managed entries.
Categories, search, work panels and saved results remain available.

The executable options are fixed, browser-local utilities: SHA-256 text digest,
JSON formatting, offline HTTP URL inspection and text statistics. Reference records
are non-executable. Registration never installs software. There is no shell,
binary-path execution, target scanning, arbitrary command template or remote
process runner. These are deliberate scope boundaries, not implemented features.

Legacy tool records and run metadata are stored in browser localStorage; only explicitly
saved outputs are persisted. Input text is not persisted. Storage is capped and
validated on read. Browser-local storage is not account isolation or shared-device
security; do not store sensitive data. Cross-computer sync, authentication, production
storage, and account-scoped persistence are not implemented. Backend health checks
remain accessible under Settings.

The existing Vercel/Render/PostgreSQL foundation and database migrations are unchanged.
