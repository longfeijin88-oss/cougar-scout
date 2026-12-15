# Running Cougar Scout

Use Node.js 24 and run these commands from the project directory.

```powershell
npm ci
Copy-Item .env.example .env
npm run build
npm start
```

Copy the example only on first setup. On macOS or Linux use `cp .env.example .env`. Open [localhost on port 3000](http://localhost:3000). Restart after changing the environment. Rebuild after changing frontend code.

## Single-device use

Leave DATABASE_URL empty for local storage. Set TBA_AUTH_KEY to a fresh Read API key in .env for schedule downloads. Manual schedules work without it. Never put secrets in public/, frontend code, or Git. The server reads .env from the project directory. It serves dist/ only. Keep the local server on loopback because local mode has no account checks.

## Shared team server

1. Provision a dedicated PostgreSQL database. Set DATABASE_URL to the provider's connection string and configure TLS verification for remote connections. The database user needs schema creation and table privileges. Back up before upgrades. The server and account command run migrations/001.sql automatically on startup.
2. Create individual accounts from the server terminal. Choose a unique password of 12 to 256 characters per person. PowerShell 7 example below. Replace the username and role with each person's details. Roles are scout, strategist, and lead.

```powershell
$env:COUGAR_PASSWORD = Read-Host 'Password' -MaskInput
try { node server.js user longfei lead } finally { Remove-Item Env:COUGAR_PASSWORD }
```

In Bash use the following.

```bash
read -rsp 'Password ' COUGAR_PASSWORD
export COUGAR_PASSWORD
node server.js user longfei lead
unset COUGAR_PASSWORD
```

3. Start with npm start. Use HTTPS behind a trusted reverse proxy. Set HOST to 0.0.0.0 only when required by your host, with access restricted to the proxy. Configure PORT if necessary. Confirm /api/config returns shared true before giving out the URL. All devices need the same origin. Static-only hosts such as GitHub Pages cannot run this backend.
4. Verify sign-in, offline reload, event download and a test sync before competition. Use dedicated devices or browser profiles. Offline records and login tokens remain on the device. Local-mode records do not automatically migrate into shared accounts.

All authenticated team members can view match and pit data. They can submit or revise their own records. Leads decide conflicts and manage assignments. Strategists and leads can access strategic notes and picks. Plan writes replace the value for that key. Coordinate simultaneous edits. Sessions expire after seven days. Rerunning the user command resets the password and revokes existing sessions.

## Testing

Run npm test. The proxy test uses simulated TBA responses. For optional database integration tests, install @electric-sql/pglite in a separate temporary directory and set TEST_PGLITE to the file URL of its dist/index.js before running npm test. Tests use an in-memory PostgreSQL engine and never touch DATABASE_URL. Verify hosted connectivity and concurrent uploads separately.
