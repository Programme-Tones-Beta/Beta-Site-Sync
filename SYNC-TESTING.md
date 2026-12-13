# Shared stock in SiteSync Tracker

Open SiteSyncTracker.slnx in Visual Studio. SiteSyncTracker.csproj builds the MAUI app for Windows and Android. The separate Gradle app also uses InventoryUi. The website serves the same files. Use the signed-in client page at https://app.beta-tech-sync.cloud/workspace/index.html?mode=client and the same account on both devices. Use a dedicated test account first.

## What moves

- Stock & deliveries opens device storage first. Sign in to shared inventory reads the account inventory. Signing in does not upload device records.
- Shared changes go to the existing authenticated /api/workspace endpoint using its revision. Reload checks immediately. The updated UI also checks every 30 seconds while visible and on focus, outside open editors. Older website builds need manual reload.
- Device and browser demo records stay local. Offline changes do not automatically enter a cloud queue. A failed save requires reloading and checking what reached the server before retrying. Sign out returns to the device workspace. Sign in again after the page is closed.
- Only the same account shares records. There is no team membership or cross-account sharing in this change.

## Existing inventory

Before any live transfer, export and verify separate JSON backups of each device and the signed-in workspace. Keep backups private. Compare stock codes, barcodes, balances and movement IDs. Matching counts alone are insufficient.

Use Compare device with cloud to inspect additions. Cancel leaves the account unchanged. Only choose Add to cloud after checking that new lines and signed records are distinct. The comparison blocks conflicting definitions and IDs. It preserves existing cloud entries and never writes back into device storage. Different IDs for the same physical event need manual reconciliation. Resolve discrepancies before proceeding. Do not treat a CSV of current balances as a replacement for a signed history.

## Verification

Run dotnet test Web.Tests/SiteSyncTracker.Web.Tests.csproj, then node --test InventoryUi/tests/core.test.cjs Web.Tests/sync-flow.test.cjs with Node 22 or newer. The flow uses loopback, fresh SQLite databases and simulated bridge transports. It does not access Azure.

On isolated devices and a dedicated empty account, confirm that login alone creates no stock changes. Add one test SKU per device and check the website. Add one from the website and reload both devices. Try simultaneous edits and verify the stale one is refused. Compare and cancel, then approve only disposable additions. Repeat and verify zero new records. Test offline and expiry before using real data.
