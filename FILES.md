# FocusLock files

Each link opens the complete file. The source ZIP contains the same inventory. Vite generates the separate production directory.

| Relative path | Purpose |
| --- | --- |
| [.gitignore](.gitignore) | Keeps generated files and dependencies out of version control. |
| [package.json](package.json) | Defines dependencies and development commands. |
| [package-lock.json](package-lock.json) | Locks the npm dependency graph. |
| [tsconfig.json](tsconfig.json) | Enables strict TypeScript checks. |
| [vite.config.ts](vite.config.ts) | Bundles all three UI surfaces and the worker. |
| [popup.html](popup.html) | Action popup entry. |
| [dashboard.html](dashboard.html) | Options and dashboard entry. |
| [blocked.html](blocked.html) | DNR redirect destination. |
| [public/manifest.json](public/manifest.json) | MV3 permissions, browser action, worker and resources. |
| [public/icons/16.png](public/icons/16.png) | Packaged FocusLock logo at 16 pixels. |
| [public/icons/32.png](public/icons/32.png) | Packaged FocusLock logo at 32 pixels. |
| [public/icons/48.png](public/icons/48.png) | Packaged FocusLock logo at 48 pixels. |
| [public/icons/128.png](public/icons/128.png) | Packaged FocusLock logo at 128 pixels. |
| [scripts/icons.mjs](scripts/icons.mjs) | Generates bundled PNG icons using Node. |
| [src/main.tsx](src/main.tsx) | Selects, loads and themes the current React surface. |
| [src/style.css](src/style.css) | Responsive layout, themes and interaction styles. |
| [src/ui/client.ts](src/ui/client.ts) | Typed browser messages, refresh and countdown formatting. |
| [src/ui/components.tsx](src/ui/components.tsx) | Shared controls, active session editor and commitment dialog. |
| [src/ui/Popup.tsx](src/ui/Popup.tsx) | Quick-block and focus controls for the toolbar. |
| [src/blocked-templates.ts](src/blocked-templates.ts) | Names, labels, and study prompts for the five templates. |
| [src/ui/blocked-page.css](src/ui/blocked-page.css) | Responsive styling for the five blocked-page designs. |
| [src/ui/Blocked.tsx](src/ui/Blocked.tsx) | Read-only blocked destination and countdown. |
| [src/ui/Dashboard.tsx](src/ui/Dashboard.tsx) | Overview, focus controls, history, statistics and settings. |
| [src/ui/management.tsx](src/ui/management.tsx) | Website, exception, group and weekly schedule management. |
| [src/background/worker.ts](src/background/worker.ts) | Lifecycle listeners, sender validation, alarms and notifications. |
| [src/background/controller.ts](src/background/controller.ts) | Serialized state transitions and rule reconciliation. |
| [src/background/sessions.ts](src/background/sessions.ts) | Session lifecycle, strict mutation guard and Pomodoro phases. |
| [src/background/clock.ts](src/background/clock.ts) | Wall-clock and monotonic discrepancy detection. |
| [src/background/scheduler.ts](src/background/scheduler.ts) | Local-time recurring schedule window evaluation. |
| [src/background/statistics.ts](src/background/statistics.ts) | Focus totals, streaks, milestones and frequency calculations. |
| [src/blocking/targets.ts](src/blocking/targets.ts) | Website input normalization and matching. |
| [src/blocking/rules.ts](src/blocking/rules.ts) | Rule compilation, precedence and atomic rule updates. |
| [src/storage/schema.ts](src/storage/schema.ts) | Versioned persistent schemas, defaults and limits. |
| [src/storage/repository.ts](src/storage/repository.ts) | Local persistence, schema migration entry and corruption recovery. |
| [src/messaging/protocol.ts](src/messaging/protocol.ts) | Validated request types and typed view responses. |
| [tests/unit/core.test.ts](tests/unit/core.test.ts) | URL, DNR, controller, restart simulation, clock and schedule tests. |
| [tests/unit/ui.test.tsx](tests/unit/ui.test.tsx) | Popup, navigation, countdown, themes and Strict confirmation tests. |
| [tests/integration/edge.mjs](tests/integration/edge.mjs) | Isolated Edge integration harness using local HTTP fixtures. |
| [README.md](README.md) | Installation, use, packaging and troubleshooting. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical architecture, threat model and limits. |
| [QA.md](QA.md) | Automated and manual verification matrix. |
| [FILES.md](FILES.md) | Project file inventory. |
