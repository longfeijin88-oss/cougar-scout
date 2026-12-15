# Cougar Scout · FRC 623

Offline scouting and match planning for Oakton Cougar Robotics. The four tabs share a season and event. Choose the event and your scout ID from the top-left settings button.

## Windows quick start

Extract the entire ZIP. Install Node.js 24 and double-click **Start-Cougar.cmd**. Allow npm to finish, then open http://127.0.0.1:3000. Keep the terminal open while you use the local server. The first installation needs internet access.

For manual installation, team accounts, PostgreSQL and hosting, follow [SERVER.md](SERVER.md). A fresh TBA Read API key goes in the server's .env file as TBA_AUTH_KEY. Restart after editing. Never put a key in client code or a commit. Without a key, add six robots in Matches → Manual match.

## Competition checklist

- Sign in on each trusted device. Confirm the event, local time zone and all six stations for the first match. Open one team profile to review its assignment.
- Refresh Matches while connected. Reload offline once and check the schedule. Avoid private browsing and do not clear site data.
- Record only the assigned robot's observed points. Include endgame once in Teleop. Use zero for an observed zero and leave unseen metrics blank. Report breakdowns and no-shows separately.
- Review, save and confirm the next robot. Keep the event open on reconnect until the queue clears. Reopen any other events with pending reports.
- Leads review conflicting reports in Records and approve one. Station changes need a manual check. A profile shows all reports, including superseded ones.
- Export raw reports from Records and filtered summaries from Team Averages. A report's QR image can also be imported from Records. Shared transfers require the original scout account. Very long reports may require CSV for backup.
- Keep team devices secure. Signing out does not erase local caches. Avoid concurrent edits to the same picklist or plan.

## Development

Run npm ci, npm run build, then npm start. The production build generates the offline cache. Run npm test for unit tests and see SERVER.md for the optional database test. For the browser workflow run npx playwright install chromium followed by node tests/browser.js after building. The test starts its own isolated server.

Season-specific endgame labels, optional actions and scoring rules live in Scout.tsx. Match IDs such as sf2m1 keep their set number and combine with the event key for TBA links. Filtered statistics use resolved reports only, with one entry per match and robot. Box plots use linear interpolation at (n−1)p and 1.5 IQR whiskers. Student t intervals estimate a mean and cannot predict a single match.

Powered by [The Blue Alliance](https://www.thebluealliance.com).
