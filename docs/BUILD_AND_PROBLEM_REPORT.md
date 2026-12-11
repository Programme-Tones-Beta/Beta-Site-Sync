# SiteSync build, device-debug, and problem report

## Status and scope

- **Main Android app:** .NET MAUI SiteSync Tracker (`SiteSyncTracker.csproj`,
  package ID `com.sitesync.tracker`).
- **Not the target app:** `app`, `app-compose`, and `shared` are a separate
  Kotlin Trackr sample.
- **Target device:** physical Samsung S24 connected by USB-C. This is not an
  Android emulator.
- **What this session verified:** the web test suite passed. An Android build
  and deployment to the S24 were not possible from this Linux workspace.
- **Environment observed:** .NET SDK 10.0.405 is installed. No Java, `adb`,
  Android SDK, or MAUI Android workload was found. No Windows C: drive is
  mounted in this workspace.

## Problems found, resolutions, and reasoning

| Problem | Resolution / next action | Reason |
| --- | --- | --- |
| The repository has two Android codebases. | Identified the MAUI app as the SiteSync app and documented the Kotlin projects as a separate sample. | Building the wrong project would install a different application. |
| The Android build failed with `NETSDK1147`: `maui-android` is missing. | Install the workload on the computer that will build the app: `dotnet workload install maui-android`. Also install a compatible JDK and Android SDK. | The Android target cannot compile until its SDK workload and platform toolchain are available. |
| The S24 could not be enumerated or reached from this session. | Run ADB on the machine with USB access, or configure USB passthrough to the development environment. Check `adb devices -l` and authorize the RSA prompt on the phone. | The current workspace has no `adb` executable and no visible C: or USB mount; a cable connected to another host is not automatically exposed to a remote container. |
| Local API debug address is emulator-specific. | For physical-device API testing, configure a server URL reachable from the phone and set the app's `api_base_url` preference. | In Android Debug builds, `RemoteSyncService` defaults to `http://10.0.2.2:8080/`, the Android emulator's host alias. A physical phone normally cannot use that alias. No in-app editor for this preference was found. This does not block the phone's local stock workspace. |
| Device logs and source breakpoints are different debugging modes. | Use `adb logcat` for runtime logs. Use a .NET MAUI-capable IDE/debugger for managed-code breakpoints. | ADB log output does not attach a managed debugger or provide source-level breakpoint support. |
| Unrelated workspace edits are present in `.vscode/launch.json`, `.vscode/settings.json`, and `Web/SiteSyncTracker.Web.csproj`. | Left those files unchanged. | They are outside this documentation-only scope. The whitespace check also reports a trailing-space line in the launch configuration. |

### Why local and remote data are described separately

The phone's stock workspace is handled by `WorkspaceStore` and saved in local
SQLite. The browser workspace is saved server-side per account. The current
MAUI `RemoteSyncService` signs in and reads the legacy inventory API; it does
not synchronize the phone's stock workspace with the browser workspace.

## Build and run sequence on the computer connected to the S24

Complete these steps on the host that can access both this repository and the
phone over USB. If the repository is in a remote VS Code container, first
provide USB/ADB passthrough or use a local checkout on the connected computer.

### 1. Prepare the development host

1. Install the .NET 10 SDK selected by this repository's `global.json`.
2. Install the MAUI Android workload:

   ```sh
   dotnet workload install maui-android
   ```

3. Install a supported JDK and Android SDK, including Android SDK Platform
   Tools (`adb`) and the platform/build tools required by the MAUI workload.
4. Open a new terminal and verify the tools are available:

   ```sh
   dotnet --info
   dotnet workload list
   java -version
   adb version
   ```

### 2. Prepare and authorize the S24

1. Enable Developer options on the phone, then enable **USB debugging**.
2. Connect the phone with a USB-C data cable. Select a data/Android USB mode if
   the phone prompts for one.
3. Accept the RSA debugging authorization prompt on the unlocked phone.
4. From the repository root, confirm ADB reports the phone with state
   `device`:

   ```sh
   adb devices -l
   ```

   If it reports `unauthorized`, unlock the S24 and accept the prompt. If no
   device appears, check the cable, USB mode, host USB permissions, and
   passthrough configuration.

### 3. Build, install, and launch the MAUI app

From the repository root:

```sh
dotnet build SiteSyncTracker.csproj -f net10.0-android -c Debug -t:Run
```

This requests a Debug build and the MAUI `Run` target to deploy and launch on
the selected Android device. If multiple Android devices are attached, leave
only the S24 connected or select the intended target in the IDE.

### 4. Collect runtime logs

In another terminal:

```sh
adb logcat
```

Reproduce the problem on the phone, note the relevant timestamp and error, and
stop log streaming with Ctrl+C. Avoid sharing logs that contain account details
or other private data.

### 5. Set up API testing separately, if needed

The stock workspace can be exercised locally on the phone without the web API.
To test `RemoteSyncService` against a local API:

1. Run the API on a host/interface and port reachable from the S24.
2. Put the phone and host on a network that permits that connection, and allow
   the port through the host firewall as appropriate.
3. Set the MAUI `api_base_url` preference to that reachable base URL before
   testing sign-in or remote inventory.
4. Do not use `10.0.2.2` as the physical phone's host address; it is the
   emulator-only default in Android Debug builds.

The preference currently has no visible in-app editor, so setting it may
require a development-only configuration change or another controlled way to
seed MAUI Preferences. No such change was made as part of this report.

### 6. Use source-level debugging when required

Open the MAUI project in an IDE configured for .NET MAUI Android debugging,
select the S24 as the target, and start a Debug session to use C# breakpoints.
The existing workspace `launch.json` contains generic configurations and may
not be configured for this project; it was left unchanged.

## Verification performed in this session

| Check | Result |
| --- | --- |
| `dotnet build SiteSyncTracker.csproj -f net10.0-android -c Debug --no-restore` | Blocked: `NETSDK1147`, missing `maui-android` workload. |
| Android device discovery | Not run successfully: `adb` is not installed or available in this workspace. |
| `dotnet test Web.Tests/SiteSyncTracker.Web.Tests.csproj -c Debug --no-restore` | Passed: 8 tests, 0 failures. The output included existing NuGet security advisory and Entity Framework package-version conflict warnings. |
| Documentation whitespace check | Passed for this report and the README changes. A broader check also surfaced the pre-existing trailing whitespace in `.vscode/launch.json`. |

No Android APK was deployed and no live-device behavior is claimed as verified.

## Reusable workflow preference captured

For future repository work, provide a detailed, step-by-step report that records
the problems found, fixes or next actions, reasoning, and the complete build/run
sequence.

The requested C: location for storing this preference is not mounted in the
current environment. This portable copy is included in the report; a separate
user-wide preference file cannot be saved to that drive until its exact path is
available to the workspace.
