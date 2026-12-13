# SiteSync project flow

## What is in this repository

The main product is the .NET MAUI **SiteSync Tracker** app. `Web` is its ASP.NET
Core API and browser dashboard. The Kotlin projects (`app`, `app-compose`, and
`shared`) are a separate Trackr sample; they are not the Android target for the
SiteSync MAUI app.

```mermaid
flowchart LR
    subgraph Phone["Android phone - SiteSync MAUI"]
        Shell["AppShell / MainPage"]
        Stock["StockWorkspacePage"]
        UI["Packaged InventoryUi\nHTML / CSS / JavaScript"]
        Bridge["HybridWebView native actions"]
        Store["WorkspaceStore\nvalidation + revision checks"]
        LocalDB[("On-device SQLite\nstock workspace")]
        Device["Android features\ncamera / NFC / location / share"]
        Legacy["InventoryService\nlegacy inventory"]
        LegacyDB[("On-device SQLite\nsitesync.db")]

        Shell --> Stock --> UI
        UI <--> Bridge
        Bridge --> Store --> LocalDB
        Bridge --> Device
        Legacy --> LegacyDB
    end

    subgraph Server["ASP.NET Core Web"]
        Dashboard["Browser dashboard\nWeb/wwwroot"]
        WebUI["InventoryUi static files"]
        API["Web/Program.cs\nIdentity + inventory API"]
        WorkspaceAPI["Workspace endpoints"]
        AuthDB[("Identity SQLite")]
        InventoryDB[("Inventory / workspace SQLite")]

        Dashboard --> API
        WebUI --> WorkspaceAPI
        API --> AuthDB
        API --> InventoryDB
        WorkspaceAPI --> InventoryDB
    end

    Remote["RemoteSyncService\nsign-in + inventory requests"]
    Remote -->|"HTTPS in production\n(login, /api/inventory)"| API
```

The phone's stock workspace is stored locally by `WorkspaceStore`. The browser
workspace is stored server-side per account. They are separate paths; the
current MAUI `RemoteSyncService` only signs in and reads the legacy inventory
API.

## Stock-entry flow

```mermaid
flowchart TD
    A["Open Stock & deliveries"] --> B["InventoryUi loads packaged UI"]
    B --> C{"User action"}
    C -->|"Load / save"| D["HybridWebView native request"]
    D --> E["WorkspaceStore"]
    E --> F{"Validate schema,\nstock and signed movements"}
    F -->|"Valid + revision matches"| G[("Save local workspace SQLite")]
    F -->|"Invalid or stale"| H["Return an error to the UI"]
    C -->|"Scan / locate / export"| I["Android camera, GPS,\nfile picker or share sheet"]
    I --> D
```

## Run and inspect on a USB-connected Samsung S24

The S24 is a **physical device**, not an Android emulator. A USB-C cable is
enough only when it supports data. Run these steps on the computer that can
actually see the phone over USB (a remote VS Code container usually cannot see
the host computer's USB devices):

1. Install .NET 10, the `maui-android` workload, a JDK, and Android SDK Platform
   Tools / Android SDK on that computer.
2. On the S24, enable Developer options and USB debugging. Connect the cable,
   select a data/Android mode if prompted, and accept the RSA debugging prompt.
3. In a terminal at the repository root, confirm the phone is listed as
   `device` (not `unauthorized`):

   ```sh
   adb devices -l
   ```

4. Build, deploy, and launch the MAUI app:

   ```sh
   dotnet build SiteSyncTracker.csproj -f net10.0-android -c Debug -t:Run
   ```

5. To inspect Android runtime output while reproducing an issue:

   ```sh
   adb logcat
   ```

   Stop the log stream with Ctrl+C. For managed-code breakpoints, use an IDE
   configured for .NET MAUI Android debugging; `adb logcat` provides device
   logs, not source-level breakpoints. The existing VS Code launch
   configurations may be workspace-specific.

If `adb devices -l` is empty, check the data cable/USB mode and whether the
computer running the terminal has USB passthrough. If the build reports a
missing workload, install it with `dotnet workload install maui-android` on the
computer that will build and deploy the app.
