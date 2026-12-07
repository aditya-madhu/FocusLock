# Verification and browser checks

## Automated

- `npm test` runs Vitest and React Testing Library. The controller tests inject an in-memory storage and DNR implementation. They exercise normalization, path and domain boundaries, precedence, independent and custom durations, concurrency, strict mutations, mirror recovery, missed expirations, browser API failures and retry, weekly windows, overnight overlap, Pomodoro and clock samples.
- `npm run build` type-checks the source and tests, then checks the actual Vite bundle.
- `npm run test:edge` starts the installed Microsoft Edge executable with a separate temporary directory and a local HTTP fixture. It checks live DNR redirects, boundaries, query stripping, normal exceptions, Strict Mode rejection and a complete Edge restart. Node.js 22.13+ provides the WebSocket used for the test. Set `FOCUSLOCK_EDGE` to the path of a different Edge executable if necessary. The harness exits if the browser or policy rejects command-line extension loading. Use the installed Edge manual check below if the executable cannot be loaded in this mode.

Unit tests cannot establish native DNR behavior, OS restart, OS sleep, notification toasts or Store behavior.

## Delivery results

- Production build and strict TypeScript checks passed.
- Vitest passed all 23 tests, including all five blocked-page templates and loading settings saved before templates were introduced.
- Microsoft Edge 159.0.4402.43 passed the isolated integration run. It verified HTTP navigation redirects, root and subdomain matching, path boundaries, query removal, exception priority, strict cancellation rejection, the saved theme, blocked-page template selection during an active strict session, and persistence after a full browser restart.
- A Windows reboot, device sleep, Windows notification display and the manual toolbar pinning flow remain manual checks. The timezone and DST cases were exercised in the automated calendar tests.

## Manual in Edge

Use a disposable Edge profile and short commitments. Start with the production directory and the README installation steps.

| Scenario | Expected result |
| --- | --- |
| Open an ordinary HTTP(S) tab, pin the action and quick block | The popup offers all presets and custom duration. The next navigation opens a FocusLock page with the right hostname and countdown. |
| Block `example.com` and check root, a subdomain, and an unrelated domain | The root and matching subdomain redirect. Unrelated hosts remain unaffected. A DNS error on an unconfigured test hostname is not an extension failure. |
| Block `example.com/shorts` | `/shorts` and `/shorts/trending` redirect. `/shortstory` and `/Shorts` do not. A query or original fragment is omitted from the redirect fragment. |
| Add an exception for an allowed subdomain, then overlap normal and strict rules | The normal rule yields. The strict rule continues blocking. The blocked page chooses the latest applicable deadline. |
| Start independent 1- and 2-minute timers and end another normal timer early | Each expires independently. Normal edits or ending take effect. Strict sessions hide edit and end and reject the equivalent worker messages. |
| Close Edge, restart Windows, reopen the same profile before expiration | The commitment remains active and the installed DNR rules continue blocking. For a second run, reopen after expiration and verify the rule clears on reconciliation. |
| Inspect the service worker in `edge://extensions` and close DevTools | Allow the worker to go idle. Reopen the popup to wake it and check that strict state, expiration and rules survive. |
| Sleep across a schedule activation, and later across an expiration | On wake, only windows active in the current device time are applied. Rules may lag until reconciliation. |
| Test separate windows on a weekday and weekend, with an overnight window | Boundaries apply on the chosen start weekdays, including after midnight, and overlapping windows preserve union coverage. |
| Change the test machine’s time zone and verify DST | Use a nonproduction test VM or isolated machine. Compare the same schedule in two zones. For America/New_York, check 02:30 during the spring gap and 01:30 during the fall repeat using the behavior in ARCHITECTURE.md. Restore the system setting afterward. |
| Turn on notifications, set light and dark themes, and run a one-minute Pomodoro | The chosen theme persists. A finished focus phase starts a break, contributes to statistics and emits notifications when Edge and Windows permit. |
| Import a saved configuration while a group is strictly blocked | The active strict snapshot remains protected. Settings and future sessions use the imported configuration. |
