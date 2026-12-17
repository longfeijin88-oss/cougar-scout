# Cougar Scout · FRC 623

Offline scouting and match planning for Oakton Cougar Robotics. The four tabs share a season and event. Choose the event and your scout ID from the top-left settings button.

## Test the shared app

[Deploy to Render](https://render.com/deploy?repo=https://github.com/longfeijin88-oss/cougar-scout)

The included blueprint requests a free web service and a free PostgreSQL database in Virginia. Review the plan before approving. [Free Render databases expire after 30 days](https://render.com/docs/free). Use a durable database for competition and keep backups.

1. Set FIRST_LEAD_PASSWORD to a new unique password of 12–256 characters and TBA_AUTH_KEY to a fresh Blue Alliance Read API key. Enter both privately in the host's settings.
2. When the service is ready, visit its HTTPS URL and sign in as **lead**. Open the event settings button at the top left and select **Add a teammate**. Give each person a distinct ID and password.
3. On a second device, sign in as the scout. Select the same event on both devices. Save a test report offline, reconnect and wait for Synced. Verify the lead's Team Averages before collecting real data.

The initial password only creates an account on an empty database. Remove FIRST_LEAD_PASSWORD from the service after setup. Later password changes require the account command in [SERVER.md](SERVER.md).

## Windows quick start

Extract the entire ZIP. Install Node.js 24 and double-click **Start-Cougar.cmd**. Allow npm to finish, then open http://127.0.0.1:3000. Keep the terminal open while you use the local server. The first installation needs internet access.

For manual installation, team accounts, PostgreSQL and hosting, follow [SERVER.md](SERVER.md). A fresh TBA Read API key goes in the server's .env file as TBA_AUTH_KEY. Restart after editing. Never put a key in client code or a commit. Without a key, add six robots in Matches → Manual match.

## Competition checklist

- Sign in on each trusted device. Confirm the event, local time zone and all six stations for the first match. Check Coverage for your match station. The separate pit scout field lives on each team profile.
- Refresh Matches while connected. Reload offline once and check the schedule. Avoid private browsing and do not clear site data.
- Record only the assigned robot's observed points. Include endgame once in Teleop. Use zero for an observed zero and leave unseen metrics blank. Report breakdowns and no-shows separately.
- Review, save and confirm the next robot. Keep the event open on reconnect until the queue clears. Reopen any other events with pending reports.
- Leads review conflicting reports in Records and approve one. Station changes need a manual check. A profile shows all reports, including superseded ones.
- Export raw reports from Records and filtered summaries from Team Averages. A report's QR image can also be imported from Records. Shared transfers require the original scout account. Very long reports may require CSV for backup.
- Keep team devices secure. Signing out does not erase local caches. Avoid concurrent edits to the same picklist or plan.

## Match brief and station coverage

1. In Matches, load the event or enter a manual match. Select a robot on the field to inspect its recent scores and latest note. The score filter controls the reports used for comparisons. The schedule selector controls which match appears.
2. With a lead account, open Coverage. Use Team accounts to add teammates. Pick a scout at each station, or select available accounts and preview a rotation for this match, up to five matches or the remaining round. Automatic rotation skips reported stations, keeps existing assignments and balances assignment counts. Review station changes and publish while online. Refreshing the page discards unpublished changes.
3. Everyone should open the same event while connected. The app checks for new assignments every 15 seconds. Published lineups are cached, including manual matches. If a local schedule conflicts with the published lineup, refresh the schedule and have a lead review the affected match. Leads can keep the same scouts by station and republish.
4. Scouts can open their next assignment in Scout, or filter Event coverage by Mine. Match, team and station are filled in. Start scoring collapses setup. Tap 0 for an observed zero. A blank phase leaves the combined total unavailable. Review and save, then continue to the next assignment.
5. Coverage tracks active reports by match and robot. Queued is visible on the originating device until sync. Missing can include an offline report still on another device. Review flags conflicts or station mismatches. Assignments guide scouts without preventing a substitute from reporting.

Published rotations use a separate versioned entry in the existing planning table. Lead-only writes reject a stale version or duplicate scout in one match. Single-device mode stores assignments locally.

## Development

Run npm ci, npm run build, then npm start. The production build generates the offline cache. Run npm test for unit tests and see SERVER.md for the optional database test. For the browser workflow run npx playwright install chromium followed by node tests/browser.js after building. The test starts its own isolated server.

Season-specific endgame labels, optional actions and scoring rules live in Scout.tsx. Match IDs such as sf2m1 keep their set number and combine with the event key for TBA links. Filtered statistics use resolved reports only, with one entry per match and robot. Box plots use linear interpolation at (n−1)p and 1.5 IQR whiskers. Student t intervals estimate a mean and cannot predict a single match.

Powered by [The Blue Alliance](https://www.thebluealliance.com).

## Delete or restore a report

Open Records or a team profile, select Delete to move a report to Trash immediately. Trash keeps the original report and its revision history. Deleted reports are excluded from active exports and performance calculations. Open Trash and select Restore to recover one immediately.

For permanent removal, open Trash, select Permanently delete and then Delete forever on the same row. Shared events require a lead. This removes the report, revisions and review decisions. The app retains only the event key and report ID to prevent replay. Other devices update on sync. This cannot erase copies already exported.

Shared accounts must be online and the report must be synced. Leads can manage all reports. Other users can delete their own reports and undo their own deletions. Only a lead can undo a lead deletion. In single-device mode, these actions work offline for all local records. If a restored report competes with another for the same robot and match, a lead must resolve the conflict before either counts.

## Import or sort a dataset

Choose the target event, open Records → Import data, then paste cells or choose CSV, TSV, XLSX, HTML or an EML with a table. Select a sheet, check the header setting, review the suggested columns and tap any heading to sort. Search and export a filtered CSV even if the file has no scouting fields. Files are read locally. The preview supports up to 5,000 data rows, 100 columns and 8 MB per file.

Tap a cell to fix it. Uncheck rows you want to omit. Search and filters affect the CSV and preview only. Save includes every ready row across pages. The signed-in importer owns the reports. Check the event and make sure shared records have synced before importing. Duplicate robot and match pairs are blocked, including matches already in Trash. Simultaneous submissions on different devices still follow normal lead review.

For the 20-column scouting form, verify G and J as Auto and Teleop. Defense zero is unobserved. Ratings are retained without rescaling. Climb and ranking points are recorded in Notes, never added to scores. To keep a range without inventing a score, enable the estimates option. Keep your original file for a complete backup.
