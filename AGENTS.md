# Project notes

freecode reads this file before every change. Add anything it should always remember about this project.

- Keep privacy and Terms of Service claims aligned with `server.js`. Update `public/privacy.html`, `public/terms.html`, and the README together when data handling or limits change.
- Google sign-in stores the Google account identifier, display name, and optional avatar URL; it does not persist the email address, ID token, or password.
- Typed drafts and PDF contents are sent to Groq for evaluation but are not stored in SQLite. Saved roast results and account records have no automatic expiry; the history endpoint displays only the latest 100 results. There is no self-service deletion flow.
- Current live-roast allowance is five successful roasts per account per UTC day. PDF limits and retention details are documented in the privacy page and README; verify implementation before changing those claims.
- On Embarko, keep SQLite under the injected persistent `DATA_DIR`; `server.js` uses it automatically unless `SQLITE_PATH` is explicitly set.
- Do not inspect or disclose `.env` or other secrets. For documentation-only edits, no test run is needed; run `npm test` for behavior changes.
