# Toolkit-first workspace

This milestone replaces Applications and generic productivity navigation with a
manually managed toolkit. The catalog starts empty. Categories are Web Security,
Network Tools, Steganography and Custom Tools. The user explicitly registers,
edits or removes entries, searches the catalog, and opens a dedicated work panel.

The executable options are fixed, browser-local utilities: SHA-256 text digest,
JSON formatting, offline HTTP URL inspection and text statistics. Reference records
are non-executable. Registration never installs software. There is no shell,
binary-path execution, target scanning, arbitrary command template or remote
process runner. These are deliberate scope boundaries, not implemented features.

Tool records and run metadata are stored in browser localStorage; only explicitly
saved outputs are persisted. Input text is not persisted. Storage is capped and
validated on read. Browser-local storage is not account isolation or shared-device
security; do not store sensitive data. Cross-computer sync, authentication, production
storage, and account-scoped persistence are not implemented. Backend health checks
remain accessible under Settings.

The existing Vercel/Render/PostgreSQL foundation and database migrations are unchanged.
