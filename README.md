<p align="center">
  <img src="public/icons/128.png" width="88" height="88" alt="FocusLock icon">
</p>

<h1 align="center">FocusLock</h1>

<p align="center"><strong>Block distracting websites in Microsoft Edge for as long as you choose.</strong></p>
<p align="center">Start a quick timer, create a weekly schedule, or commit to a deadline with Strict Mode.</p>

<p align="center">
  <a href="downloads/FocusLock-edge.zip?raw=true"><strong>Download for Microsoft Edge</strong></a>
  · <a href="#see-focuslock-in-action">Screenshots</a>
  · <a href="#install-on-windows">Installation</a>
  · <a href="#build-from-source">Build from source</a>
</p>

> Requires Microsoft Edge on Windows 10 or 11. FocusLock runs locally without an account or backend.

## See FocusLock in action

![FocusLock dashboard in dark mode with focus time, a normal session, and an active Strict Mode commitment](docs/screenshots/dashboard.png)

The dashboard brings active sessions, countdowns, and today’s focus time into one view.

<table>
  <tr>
    <th>Toolbar popup</th>
    <th>Blocked page</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/screenshots/popup.png" width="280" alt="Toolbar popup showing a countdown, Quick Block, and Start Focus Session"></td>
    <td valign="top"><img src="docs/screenshots/blocked-page-template.png" width="485" alt="One More PYQ GATE 2027 blocked page showing a Strict Mode countdown and the time access returns"></td>
  </tr>
  <tr>
    <td>Start a timer or block the current tab.</td>
    <td>See when the website will be available again.</td>
  </tr>
</table>

### Blocked-page templates

Open **Settings → Blocked-page template** and save your preferences. The next blocked page will use the selected design.

| GATE 2027 CS & IT | General study |
| --- | --- |
| **One More PYQ** (default), **Revision Desk** | **Just Five Minutes**, **Study Sprint**, **Back on Track** |

Each template shows the blocked site, time remaining, and when access returns. Choosing a template is a display preference and has no effect on an active block or its expiration.

## A week in focus

![FocusLock’s seven-day bar chart with sample daily totals of 45, 70, 35, 80, 50, 65, and 55 minutes](docs/screenshots/focus-statistics.png)

*Example data from a seven-day demo. FocusLock totals completed focus time from session records stored in your Edge profile.*

## Pick how you want to focus

| Quick block | Recurring schedules | Pomodoro |
| :--- | :--- | :--- |
| Block the current tab’s domain from the toolbar, or save a single path such as `youtube.com/shorts`. Each timer has its own deadline. | Group websites and block them on selected weekdays. Schedules use local time and support overnight windows. | Start a focus session and take an automatic break when it ends. Defaults are 25 minutes of focus, a 5-minute break, and a 15-minute break after every fourth focus period. |

Use **Focus Sessions** to see what’s active and **Statistics** to review your focus time and streaks. **Settings** includes light and dark themes, optional notifications, and JSON export. Exports include site targets and session history. Import restores configuration while preserving local history and active commitments.

### Strict Mode

> [!IMPORTANT]
> Review the websites, duration, and exact expiration before you commit. An active Strict Mode session cannot be edited, shortened, or cancelled through FocusLock. Edge and Windows administration controls remain available.

```mermaid
flowchart LR
    A["Choose sites and a deadline"] --> B["Review and confirm"]
    B --> C["Sites stay blocked until the deadline"]
    C --> D["Commitment expires"]
```

Select **Enable Strict Mode** when creating or editing a schedule to apply Strict Mode during each occurrence. While it runs, FocusLock locks the schedule and its effective targets until the window ends. Schedules follow your local time. Allowed domains take effect during normal blocks. Strict timers and schedules take precedence. [Matching rules and threat model](ARCHITECTURE.md)

## Install on Windows

1. Download and extract [FocusLock-edge.zip](downloads/FocusLock-edge.zip?raw=true).
2. Open `edge://extensions`, turn on **Developer mode**, and select **Load unpacked**.
3. Select the extracted directory containing `manifest.json`. In the **Extensions** menu, choose **Show in toolbar** and keep FocusLock’s site access set to all sites.
4. Open the dashboard, go to **Websites**, add a site, and select **Set timer**. Pick **Custom duration** and enter one minute. FocusLock opens its blocked page in matching tabs when the timer starts and on new navigations to the site.

<details>
<summary>Try Strict Mode and check restart persistence</summary>

End the normal test session. Start a one- or two-minute Strict Mode session and review the confirmation. The active session displays its countdown and hides the editing and cancellation controls. Fully exit and reopen Edge in the same profile before the deadline to verify the block persists. After expiration, navigate to the site again.

</details>

[Microsoft’s guide to loading unpacked Edge extensions](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)

## Build from source

Open PowerShell in the repository with Node.js 22.13 or later and npm installed.

```powershell
npm ci
npm test
npm run build
```

Load the generated `dist` folder in Edge. The extension uses Manifest V3, React, TypeScript, and Vite.

| Command | Use |
| --- | --- |
| `npm install` | Install dependencies when updating the project |
| `npm run dev` | Watch and rebuild into `dist`. Reload the unpacked extension after changes |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` / `npm run test:watch` | Run Vitest and React Testing Library once or in watch mode |
| `npm run test:edge` | Run the browser smoke test in a temporary Edge profile |

### Check the unpacked extension in Edge

Run `npm run test:edge` after `npm run build`. The smoke test reads `dist/manifest.json` before opening a temporary Edge profile. Rebuild after changing the source so the test exercises your latest changes.

The default executable is `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`. If Edge is installed elsewhere, set the path for this PowerShell session. For example, for a 64-bit installation under Program Files, run

```powershell
$env:FOCUSLOCK_EDGE = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
Test-Path $env:FOCUSLOCK_EDGE
```

Once the path check returns `True`, run `npm run test:edge` again.

<details>
<summary>Package for Microsoft Edge Add-ons</summary>

After building, run `Compress-Archive -Path dist\* -DestinationPath FocusLock-edge.zip`. Check that `manifest.json` is at the ZIP root. In Microsoft Partner Center, upload the ZIP, complete the listing and privacy details, and submit for certification. Increment the manifest version for later submissions. [Microsoft’s publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

</details>

## Troubleshooting and recovery

| What you see | What to check |
| --- | --- |
| The site still opens | Check that a timer is active, then reload. Verify the path, allow exceptions, all-sites access in Edge, and other filtering extensions. Profiles and private windows have separate extension settings. |
| Edge reports a rule update error | Choose **Settings → Reconcile blocking rules**. FocusLock retries in the background. Persistent errors appear under the extension’s service worker in `edge://extensions`. |
| A block is still active just after expiry | Open the popup to trigger reconciliation. If FocusLock reports a clock change, correct Windows time and let Edge run so the countdown can advance. |
| The popup can’t reach the worker | Reload the extension from the same unpacked path and profile. Rebuild if Edge reports missing files. |
| FocusLock reports storage damage | Export readable data if possible and reload the same extension. FocusLock reconstructs state from a valid copy and salvages readable strict commitments. |

<details>
<summary>Emergency recovery when both state copies are unreadable</summary>

Existing dynamic rules may be held for up to seven days of observed elapsed time. The dashboard is read-only during that hold. Keep Edge running so the hold can advance. If access is urgent or the worker cannot recover, preserve any readable data first, then use Edge’s extension management controls to disable or reinstall FocusLock. Removing it may erase local storage.

For developer-assisted recovery, copy the `focuslock`, `focuslockMirror`, and `focuslockQuarantine` storage entries before making changes. Newer storage versions require a matching or newer FocusLock build. Import a saved configuration after recovery is complete.

</details>

---

[Architecture and security](ARCHITECTURE.md) · [Browser tests and manual checks](QA.md) · [Source file guide](FILES.md)
