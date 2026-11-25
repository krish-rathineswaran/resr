# resr — Pitch and Resume Roaster

The resr homepage reuses the full-screen fluid hero and staggered reveals. From the hero, choose Resume or Pitch, or use the navigation to see an example or sign in. The homepage is self-contained in `public/index.html` and uses Onest from Google Fonts and Lenis from unpkg. Serve the whole `public` folder so the links can open the roaster at `/roaster.html` (sample-only in the workspace Worker preview).

The full roaster uses Express, Google Identity Services, Groq, and a local SQLite file. Use a Node.js host with a durable writable disk for the Express app. The Cloudflare Worker serves the static site; set its `API_ORIGIN` variable to the Express app's HTTPS origin to proxy sign-in and other API requests. Without that variable, the Worker remains a sample-only preview.

VS Code Live Server is configured to serve `public`, so its root URL opens the app instead of showing the repository file listing. Live Server only serves static files; use `npm start` and open `http://localhost:3000` for Google sign-in and live roasts.

## Run the full app

1. Use Node.js 22 or newer. Run `npm ci` (or `npm install` if no lockfile is present).
2. In Google Cloud, configure your OAuth consent screen and create a **Web application** OAuth client. Add the full site origin as an authorized JavaScript origin (`http://localhost:3000` for local testing; add the HTTPS origin for deployment). The popup uses a JavaScript credential callback; it does not require a redirect URI.
3. In the **Environment Variables** or **Secrets** settings for your Node/Express host, add `GOOGLE_CLIENT_ID` (the public Web application client ID from Google Cloud) and `GROQ_API_KEY` (the private API key from the Groq Console). For local runs, set those variables in the environment that launches Node. The `.env.example` file is a placeholder reference, not a place for real credentials. No Google client secret, SQLite key, or other API key is needed. The workspace preview cannot use these credentials; configure them on the Node app.
4. Set `NODE_ENV=production`. On Embarko's default `https://{APP_NAME}.embarko.app` address, the app derives `APP_ORIGIN` from Embarko's injected `APP_NAME`; if you use a custom domain, set `APP_ORIGIN` to that exact HTTPS origin. Embarko also provides a persistent `DATA_DIR`, which the app uses for SQLite automatically; you do not need to set `SQLITE_PATH`. On another Node host, attach a persistent disk/volume, then set `SQLITE_PATH` to a file inside its mount. For example, if the host says the mount path is `/var/data`, set `SQLITE_PATH=/var/data/resr.sqlite`. The app creates the database file and parent directory, but the mount must be writable and persist across deploys. Do not use the temporary app filesystem. Embarko does not back up app data, so keep your own backups if you need them. For a reverse proxy, set `TRUST_PROXY_HOPS` only if you know how many trusted proxy hops connect the browser and Express.
5. Run `npm start` and open `http://localhost:3000` for a local run, or open the configured HTTPS address for a deployed app. Optional setting: `PORT` (default 3000). The Groq model is `openai/gpt-oss-20b`.
6. If publishing the static site through the Cloudflare Worker, set its `API_ORIGIN` variable to the origin of the deployed Express app (for example, `https://api.example.com`). Set the Express app's `APP_ORIGIN` to the exact public site origin (for example, `https://resr.example.com`) and add that same site origin to the Google OAuth client's authorized JavaScript origins. Keep `GOOGLE_CLIENT_ID` and `GROQ_API_KEY` on the Express host; they are not Worker variables.

## Behavior and privacy

- Signed-out visitors can see both modes and view a labeled fixed example. Only verified Google accounts can submit live evaluations or access their own history.
- Live submissions accept either typed text or a text-based PDF (up to 5 MB and 20 pages), with 40–3,000 characters in either case. The server extracts PDF text in memory; scanned image-only PDFs are not supported.
- Five successful roasts per account per UTC day, one at a time; failed evaluations do not use a credit. The result history view shows the latest 100 verdicts.
- Typed text or text extracted from PDFs is sent to Groq for evaluation and is not stored in SQLite by resr. Saved scores, flags, verdicts, suggestions, mode, judge, and timestamps are associated with the account and do not automatically expire. Results can still contain sensitive details; review before sharing and remove anything sensitive before submitting.
- Sign-in stores the Google account identifier, display name, and optional profile picture URL; the app does not persist the email address, password, or sign-in token. Sessions expire after seven days or when the user signs out.
- There is no self-service account or history deletion feature. Users can contact the operator at `krishrathineswaran@gmail.com` to ask about data access, correction, or deletion. Hosting providers may retain operational logs under their own policies.
- The site uses Google sign-in and Google Fonts, Tailwind’s CDN, and unpkg for interface resources. See the [Privacy Policy](public/privacy.html) and [Terms of Service](public/terms.html) for the current disclosures. Both policy pages were updated on November 23, 2026.
- The app verifies Google tokens server-side, uses opaque sessions with hashed tokens, checks the origin of JSON writes, rate-limits requests, uses prepared SQL statements, and validates model output before storage. It has no prompt-triggerable tool actions.

## Tests

`npm test` runs the Express integration checks with real SQLite, simulated Google credentials, and a simulated Groq evaluator. It does not make calls to either service.

## Google Auth Platform: scopes and branding

- **Data Access → Add or remove scopes:** use only `openid`, `https://www.googleapis.com/auth/userinfo.email`, and `https://www.googleapis.com/auth/userinfo.profile`. Google may already show these basic sign-in scopes. Don't add Gmail, Drive, or other API permissions. Google Identity Services handles this sign-in flow; no scope string is needed in the frontend.
- **Branding:** use your actual production origin for Home page (`/`), Privacy Policy (`/privacy.html`), and Terms of Service (`/terms.html`). Replace `krishrathineswaran@gmail.com` in the privacy and terms pages with a monitored support email, and use that email on the Google consent screen. Verify your domain as required by Google before production. These pages are public and do not require app sign-in.
- **Before launch:** review the policy text for your operator, hosting and retention practices, and applicable law. Confirm that you can handle access, correction, and deletion requests. The current app has no automatic account/history deletion or self-service deletion flow.

Google references: [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies) and [Sign in with Google best practices](https://developers.google.com/identity/siwg/best-practices).

### Checking saved credentials

Freecode's shared credentials and Variables are not the environment of a separately hosted Express app. In that Node host's environment settings, use `GOOGLE_CLIENT_ID` for the public client ID and `GROQ_API_KEY` for the private key; restart or redeploy the Node app after saving. Set `APP_ORIGIN` to the same HTTPS origin listed under the Google Web application's Authorized JavaScript origins. Check on that origin by signing in, loading a sample, and running one live roast. A verdict confirms the Groq request succeeded; the Freecode preview can show only example verdicts.
