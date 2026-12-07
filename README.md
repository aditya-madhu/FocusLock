# FocusLock

FocusLock is a local-first Microsoft Edge extension for blocking distracting websites with timers, recurring schedules and optional Strict Mode commitments. It uses Manifest V3, React, TypeScript, Vite and Edge’s Chromium-compatible extension APIs. There is no account or backend.

## Install on Windows 10 or 11

1. Install Node.js 22.13 or later with npm. Open PowerShell in the extracted source project.
2. Run `npm install` and then `npm run build`. For a locked install with the included lockfile, use `npm ci`.
3. In Microsoft Edge, open `edge://extensions`. Turn on **Developer mode** and select **Load unpacked**.
4. Select the generated `dist` directory, the one containing `manifest.json`. If using the ready-built ZIP, extract it and select the directory containing its manifest.
5. Open the Extensions menu and choose **Show in toolbar** for FocusLock. Keep FocusLock’s site access set to all sites.
6. In the dashboard, open **Websites**, save a website and choose **Set timer**. For a short test choose **Custom duration** and set it to one minute. Navigate to the site in a new tab. If it was already open, reload it. The timer should appear on the FocusLock blocked page.
7. End the normal session. Start a one- or two-minute Strict Mode session, review its deadline, check the acknowledgment and commit. The active session should have no edit or end controls. For a restart test, fully exit Edge and reopen the same profile before the deadline. Verify the website is still blocked and becomes available after expiration.

For the full browser checks, see [QA.md](QA.md). Microsoft documents [sideloading in Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading).

## Use FocusLock

- Save domains or paths under **Websites**. Start each timer independently, or create a group to block several destinations together. Saving a website or group does not start a timer.
- **Quick block current website** takes the host from the current Edge tab. It blocks future navigations after activation. Reload an already-open page to apply its block.
- A domain covers its root and subdomains. A path such as `youtube.com/shorts` covers that path and its descendants, including on subdomains. `youtube.com/shortstory` remains available unless another rule matches it.
- Allowed domains and their subdomains override normal and scheduled rules. Strict commitments take priority over exceptions. For example, allowing `learn.example.com` works inside a normal block on `example.com`. A strict block on `example.com` still covers `learn.example.com`.
- On **Schedules**, choose weekdays, local start and end times, and websites or groups. An end earlier than the start means the following day. Multiple active windows have cumulative coverage. A group edit applies to schedule windows, while already-started manual sessions retain their original snapshots.
- A focus session is a timed block tracked in focus statistics. Pomodoro defaults to 25 minutes of focus and 5 minutes of break, with a 15-minute break after every fourth completed focus period. A break starts automatically when a focus period finishes. The next focus period starts when you choose. Other sessions and schedules can still block sites during a break.
- **Settings** includes theme, timer defaults, notifications and JSON export. Export includes readable history and active commitments for diagnostics. Import replaces configuration only and leaves active sessions and history intact. Treat exports as private because they contain your targets and session history.

## Develop, test and package

| Command | Result |
| --- | --- |
| `npm install` | Install project dependencies |
| `npm run dev` | Watch files and rebuild into `dist`. Reload the unpacked extension in Edge after rebuilds |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run Vitest and React Testing Library checks |
| `npm run test:watch` | Run tests in watch mode |
| `npm run build` | Type-check and build the production extension |
| `npm run test:edge` | Run the Windows Edge browser smoke test in a temporary profile |

To package for Edge Add-ons, build, then run `Compress-Archive -Path dist\* -DestinationPath FocusLock-edge.zip` in PowerShell. The ZIP root must contain `manifest.json`. Exclude source, test fixtures and dependencies. Upload the ZIP to a new extension in Microsoft Partner Center, enter listing and privacy details, and submit for certification. Increment the manifest version for later submissions. No store submission is included in this project. [Microsoft publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

## Troubleshooting and emergency recovery

| Symptom | Actions |
| --- | --- |
| A site still opens | Start an active session and navigate again. Check the path, overlapping exceptions, Edge site access, and any other network-filtering extension. Private windows and other Edge profiles have independent extension availability. |
| The dashboard reports an Edge rule update error | Keep the session visible, restore all-sites access if needed, then choose **Settings → Reconcile blocking rules**. The watchdog also retries. Check the FocusLock service-worker errors in `edge://extensions` if the error persists. |
| A block still applies just after expiry | Open the popup or dashboard to trigger reconciliation, or wait for Edge’s next alarm and navigate again. If the warning mentions a clock change, correct Windows time and leave Edge available so the worker can advance the countdown. |
| The popup cannot reach the worker | Reload the same unpacked extension in `edge://extensions`. Rebuild if Edge reports missing files. Retain the same profile and unpacked path to keep the extension identity. |
| The dashboard reports storage damage | Export readable data if available. Reload the same extension. FocusLock validates both stored copies, reconstructs from a valid copy when available, salvages individually readable strict commitments and retains a bounded diagnostic copy of damaged data. |
| Both state copies are unreadable | Existing dynamic rules are held for up to seven days of observed elapsed time when possible. Salvaged commitments remain enforceable. The dashboard becomes read-only during the hold. Keep Edge available to advance recovery. If you urgently need access or the worker cannot recover, use Edge’s extension management controls to disable it, preserve whatever data you can, then reload or reinstall the current build from a trusted source. Removal may erase the profile’s extension storage. Import a saved configuration only after confirming that recovery is complete. |

Disabling or removing an extension for emergency recovery is an Edge administration action. FocusLock has no in-app exception or cancellation path for an active strict commitment. Developer-assisted recovery should copy the stored values `focuslock`, `focuslockMirror` and `focuslockQuarantine` before making any changes. A newer storage version requires a matching or newer FocusLock build.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the threat model and implementation details, and [FILES.md](FILES.md) for the source inventory.
