<div align="center">

<img src="public/icons/128.png" width="76" height="76" alt="FocusLock padlock">

# FocusLock

**Block distracting websites on your own schedule.**

A Microsoft Edge extension for blocking entire websites or just the parts that pull you away.

**[Download FocusLock for Edge ↓](downloads/FocusLock-edge.zip?raw=true)** · [Install on Windows](#install-on-windows) · [How blocking works](#how-blocking-works) · [Build from source](#build-from-source)

Windows 10 and 11 · Runs locally · No account required

</div>

## See FocusLock in action

![FocusLock dashboard with separate timers for social media and short videos, one editable and one in Strict Mode](docs/screenshots/dashboard.png)

Each timer has its own deadline. Here, you can end the Instagram and X timer early while Reddit and YouTube Shorts stay blocked for another 50 minutes.

## Install on Windows

1. Download [FocusLock-edge.zip](downloads/FocusLock-edge.zip?raw=true) and extract it to a folder you intend to keep.
2. Open `edge://extensions` in Microsoft Edge. Turn on **Developer mode** and select **Load unpacked**.
3. Choose the extracted folder containing `manifest.json`. Keep site access set to **On all sites** so FocusLock can redirect the websites you choose.
4. Open the **Extensions** menu and select **Show in toolbar** for FocusLock.

[Microsoft’s illustrated installation guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)

<table>
<tr>
<td width="37%" valign="middle">
<img src="docs/screenshots/popup.png" width="320" alt="Toolbar popup with a countdown, Quick block current website and Start focus session">
</td>
<td valign="middle">

### Try a one-minute block

Open <code>example.com</code>, select the FocusLock toolbar icon and choose **Quick block current website**.

Choose **Custom duration**, set **Hours** to 0 and **Minutes** to 1, leave **Enable Strict Mode** unchecked and select **Start session**.

The matching tab should show a countdown. After it expires, reopen the original address. You can also end a normal timer early from **Open dashboard → Focus Sessions**.

</td>
</tr>
</table>

## Pick how you want to focus

| What you want to do | Where to start | Example |
| --- | --- | --- |
| Pause the current website | **Quick block current website** | Block a news site for the next 30 minutes. |
| Block one section of a site | **Websites → Add website → Set timer** | Enter `youtube.com/shorts` to leave regular video pages available. |
| Block several websites together | **Groups** | Save a group called *Social media* and start one timer for the whole list. |
| Repeat a routine | **Schedules** | Block shopping sites on weekdays from 9 am to noon, or set an overnight window from 10 pm to 7 am. |
| Work in intervals | **Focus Sessions → Start Pomodoro** | Focus for 25 minutes, then take a 5-minute break. Every fourth break lasts 15 minutes by default. |

Choose **15 minutes**, **30 minutes**, **1 hour**, **2 hours** or a custom duration from one minute to seven days. Schedules use local time. An overnight window belongs to the day it starts. Pomodoro breaks start automatically, and you decide when to start the next focus period.

### Strict Mode

Use a normal timer when plans might change. You can edit the sites, adjust the remaining time or end the session early.

For a fixed deadline, select **Enable Strict Mode → Review commitment**. Check the websites and expiration time, tick the confirmation box and select **Start strict session**. The deadline is set when you review the commitment, so time spent confirming counts toward it.

> [!IMPORTANT]
> An active strict session cannot be edited, shortened or cancelled through FocusLock. A strict schedule also locks its settings and covered sites during each active window. You still control the extension through Edge.

### Blocked-page templates

When a rule matches, FocusLock shows the website, remaining time and expected return time. For a simple reminder, choose **Settings → Blocked-page template → Back on Track**, then **Save preferences**. Switching designs leaves active timers unchanged. You can also set the theme, notifications and default timer lengths here.

## How blocking works

**Quick block** uses the current tab’s hostname. To cover an entire domain and its subdomains, enter the root domain in **Websites**. For more control, include a path.

| Rule | Matches | Leaves available |
| --- | --- | --- |
| `example.com` | `example.com` and `news.example.com` | `anotherexample.com` |
| `example.com/feed` | `/feed` and `/feed/latest` on that domain | `/feedback`, `/Feed` and other paths |
| Block `example.com`, allow `docs.example.com` | The rest of the domain | The documentation subdomain during normal blocks |

Paths are case-sensitive. Ports, query strings and fragments do not narrow a rule. For example, entering a video URL that differs from others only by its query string can block every video at that path. **Allowed domains** accepts hostnames only.

```mermaid
flowchart TD
    A["Open a website in Edge"] --> B{"Strict block matches?"}
    B -->|Yes| C["Show the countdown"]
    B -->|No| D{"Allowed domain?"}
    D -->|Yes| E["Allow navigation"]
    D -->|No| F{"Normal block matches?"}
    F -->|Yes| C
    F -->|No| E
```

FocusLock also checks matching open tabs when a block starts. If multiple blocks apply, the countdown shows the latest applicable deadline. Ending one timer might leave another block in effect.

**Scope**

Blocking applies to top-level HTTP and HTTPS navigation in the Edge profile where FocusLock is enabled. If a site changes views without loading a new page, a path rule may miss the change. Embedded content, browser settings, other browsers and other profiles are outside its scope.

## A week in focus

![Example statistics showing seven days of focus time, a seven-day streak and milestones](docs/screenshots/focus-statistics.png)

**Statistics** adds up recorded focus sessions and Pomodoro work periods, counting overlapping minutes once. The sample above shows 6 hours and 40 minutes across seven days. Ordinary website timers and recurring schedules do not add to focus time.

## Privacy and backups

- Your sites, groups, schedules, preferences and session history stay in your Edge profile. FocusLock uses no account or external server.
- The extension needs HTTP and HTTPS access to apply your rules, read the current hostname for Quick Block and redirect matching tabs. It does not request browsing-history permission or count attempted visits.
- The blocked-page address can appear in Edge history with the original host and path. FocusLock removes the original query string and fragment.
- **Settings → Export backup** creates a JSON file containing website targets and session history. Keep it private. **Import configuration** restores settings and lists while preserving local history and active commitments.

## Architecture

```mermaid
flowchart TD
    UI["Toolbar popup and dashboard"] -->|Commands| W["Background service worker"]
    T["Startup and alarms"] --> W
    W <-->|Save and restore| S["Local storage and mirror"]
    W -->|Update rules| R["Edge network rules"]
    W -->|Check matching tabs| O["Open tabs"]
    R -->|Redirect blocked requests| P["Blocked page"]
    O -->|Redirect matches| P
```

The worker saves session state before updating Edge’s rules. On startup, alarms and interface requests, it checks deadlines and brings the installed rules back in sync. This lets a timer survive a browser restart in the same profile.

| Component | Technology | Source |
| --- | --- | --- |
| Popup, dashboard and blocked page | React, TypeScript, CSS | [User interface](src/ui/) |
| Timers, schedules and recovery | Manifest V3 service worker, alarms and local storage | [Background](src/background/) · [Storage](src/storage/) |
| Website matching and redirects | Edge `declarativeNetRequest` | [Targets](src/blocking/targets.ts) · [Rules](src/blocking/rules.ts) |
| Validation, build and tests | Zod, Vite, Vitest and React Testing Library | [Package scripts](package.json) · [Tests](tests/) |

## Build from source

The downloadable ZIP is ready to load unpacked. For development, install Git, Node.js **22.13 or later** and npm. Run these commands in PowerShell.

```powershell
git clone https://github.com/aditya-madhu/FocusLock.git
cd FocusLock
npm ci
npm test
npm run build
```

Load the generated `dist` folder using the [installation steps](#install-on-windows). The build checks TypeScript before creating the extension.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Watch for changes and rebuild into `dist`. Reload the extension in Edge after a rebuild. |
| `npm run typecheck` | Check TypeScript without building. |
| `npm run test:watch` | Rerun unit and UI tests as files change. |
| `npm run test:edge` | Exercise the built extension in a temporary Microsoft Edge profile. |

### Check the unpacked extension in Edge

Run `npm run test:edge` after `npm run build`. The test looks for `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` by default. If Edge is installed elsewhere, set the executable path for the current PowerShell session.

```powershell
$env:FOCUSLOCK_EDGE = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
Test-Path $env:FOCUSLOCK_EDGE
```

If the path check returns `True`, rerun the test. If your browser policy prevents command-line extension loading, use the [manual checks](QA.md).

<details>
<summary>Package for Microsoft Edge Add-ons</summary>

From the repository root after building, run `Compress-Archive -Path dist\* -DestinationPath FocusLock-edge.zip`. Check that `manifest.json` is at the ZIP root. Increment the manifest version before building subsequent releases. See [Microsoft’s publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension).

</details>

## Troubleshooting and recovery

| Symptom | What to check |
| --- | --- |
| A site still opens | Verify the hostname, path, timer, allowed domains and site access. Reload the tab to trigger a full navigation. |
| Edge reports a rule update error | Choose **Settings → Reconcile blocking rules**. FocusLock also retries in the background. |
| A block outlasts its timer | Check for overlapping schedules and open the popup to refresh the rules. Sleep and clock changes can delay expiration. Check Windows time if a warning appears. |
| The popup cannot reach the worker | Reload the extension from the same folder and profile in `edge://extensions`. Rebuild if files are missing. |
| Local data is damaged | Export readable data if possible. Reload the same extension so it can recover from its second copy. |

<details>
<summary>Emergency recovery if both storage copies are unreadable</summary>

FocusLock may retain existing rules for up to seven days of observed elapsed time. The dashboard stays read-only during this period. Keep Edge running so the recovery clock can advance.

If access is urgent, preserve any readable data first and use Edge’s extension controls to disable FocusLock. Reinstalling can erase local storage. For developer-assisted recovery, preserve the `focuslock`, `focuslockMirror` and `focuslockQuarantine` entries privately. Newer storage versions require a matching or newer extension build.

</details>

---

[Architecture and limits](ARCHITECTURE.md) · [Browser checks](QA.md) · [Source file guide](FILES.md)
