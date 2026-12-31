# Accessibility audit of the demo (demo/index.html)

Revision audited: `main` at 9234c87, with Node.js 24 and headless Chrome 159.0.8154.112 on Linux. Written by Claude (an AI). No human has reviewed this audit, and no disabled person or real assistive technology took part. All data was the demo's own fictional data.

"Ran" means the result came from Chrome with real key events. "Read" means it came only from reading the code. The code in brackets, such as H4, is the check in `check.cjs` that repeats it. To repeat everything (about 90 seconds):

```sh
node review/claude/demo-accessibility/check.cjs          # needs Chrome and a matching chromedriver on PATH
```

Set `CHROMEDRIVER` to name another driver. On the audited revision the run printed `TOTAL 60 passed, 16 failed` and exited 1. The failures were the two README label differences and the findings below. Several failures can belong to one finding.

## Update, 31 December 2026

Pull request 18 fixed five of the six findings and pull request 20 corrected the README button names. On `main` at `a7edae3` the same checks print `TOTAL 75 passed, 1 failed`.

| Finding below | State on `main` at `a7edae3` |
|---|---|
| 1. Switches invisible in forced colours | Fixed. The track has a border, the thumb and the ON track use system colours. |
| 2. "Advance 6 hours" is silent | Partly fixed. Each step of a lease that is running out is announced with the hours left. **With a healthy lease the text does not change, so nothing is announced.** This is the one remaining failure (S7). |
| 3. A long press repeats the action | Fixed for buttons, links and summaries. |
| 4. No headings and no main landmark | Fixed. |
| 5. The switch's name | Fixed. It starts with the visible label. |
| 6. Smaller points | Select border, selected tab and reduced motion are fixed. |

One correction to my own check. The forced-colours check measured in the first milliseconds after switching the mode, during the page's own 0.18 s animation. It now waits for the animation to end. The finding on the audited revision was real: there the switches stay white on white.

The rest of this file describes the audited revision, `9234c87`, and is kept as the record of what was found.

## Part A: README walkthrough

Every step in "Try the demo" works. The wording differs in a few small places. All rows were run unless marked otherwise.

| README sentence | Result |
|---|---|
| Start with **Try sandbox** in **Public settings** | Works. Both labels are exact. "Public settings" is a tab, already open. (A1, A2) |
| Use **Human verification → Clear demo settings** first | Works. Both labels are exact. The button is hidden until the section is opened. (A19, A21) |
| Choose **ON** | Works, but the button reads "ON · Continue". (A3) |
| Turn on **Breakthrough alerts** | Works. Exact label. (A5, A6) |
| If there is no storage warning, reload | No warning appeared, and both settings survived. (A6, A7) |
| Select **Withdraw preference**. The preference clears and the alert preview stays on | Works. The state reads "No preference". (A8, A9) |
| In **Global activation**, compare the seven examples. All stay locked | Works. There are seven, and every result ends in "Locked", including "Ready for review · Locked". (A10, A11) |
| Under **Your preference**, choose **OFF** | Works, but the button reads "OFF · Pause". (A4, A12) |
| Open **Collective result**, check for 12 of 20 OFF on both days | Works. It shows "Day 1 12 of 20 OFF (60%)" and the same for Day 2. (A13, A14) |
| **Preview the 24-hour lease**, then **Advance 6 hours** four times | Works. Exact labels. The first button also switches to the "Industry plug-in" tab, which the README does not mention. (A15, A17) |
| The simulator should say **Rollout paused** | Works: 18h, 12h, 6h, then "0h Rollout paused". (A18) |
| The preview starts with a full 24 hours | Works. (A16) |
| Choices are stored locally, with a sample 90-day period | Works. The saved record lasts exactly 90 days. (A20) |
| No connection to the test registry | Read only. The page contains no fetch, XMLHttpRequest, WebSocket or sendBeacon call and no web address. |

**The paragraph about two tabs is in REVIEW.md, not in README.md.** It is correct. A second tab showed the new choice and alerts, and its focus did not move (T1, T2). A tab that had not yet received the update refused to clear. It showed the newer choice and "The setting changed elsewhere. Review it and try again." (T3). For T3 the script blocked the browser's update event to create that situation. Simultaneous writes were not tested.

Step 3 needs step 1 to be finished. Without the withdrawal there is no "OFF" button, only the switch (read).

## Findings

Ordered by how much each one blocks a person.

### 1. The switches disappear in high-contrast themes

- **Experience.** Someone using a Windows contrast theme sees the words "Your preference, ON" and "Breakthrough alerts, Off" with empty space where the switches should be. The selected tab also looks the same as the other tab. The switches still work and still get a focus outline, but nothing shows that they exist until focus reaches them.
- **Where.** Lines 58–63 draw the switch only with background colours, which these themes replace. Lines 40–41 and 151–152 mark the selected tab only with background, shadow and text colour.
- **Checked.** Ran with Chrome's emulated `forced-colors: active`. Track, thumb and page were all `rgb(255, 255, 255)` (C4). Both tabs had identical colours, weight and borders (C5). A screenshot confirmed it. It was not tried on Windows.
- **Fix.** Inside `@media (forced-colors: active)`, give the track a border, the thumb a system colour such as `ButtonText`, and the selected tab an outline or underline.

### 2. Pressing "Advance 6 hours" can be silent for a screen-reader user

- **Experience.** On the README path, the first two presses leave the announced text unchanged: "Renewal withheld. The collective result is OFF." Sighted people see 24h become 18h and then 12h. With a healthy signal, the first press also leaves the text unchanged. The hours left are never in the announced area. A person can find them only by reading down to the event list, which is not announced either. This is the main demonstration of the pause.
- **Where.** The hours are in a drawing with `aria-hidden="true"` (lines 321–325, set at 1253). The announced text is set at lines 1254–1257. The event list at line 348 is not a live region.
- **Checked.** Ran. The script compared the text that assistive technology can read in the live region before and after each press: `[[], [], ["Renewal withheld The lease expires at the next check…"], ["Rollout paused…"]]` (S8), and `[]` for the healthy case (S7). The Chrome accessibility tree has no current hours outside the introduction and the log (S6). The page does rewrite the same text, and some screen readers might repeat it. Even then it would not include the hours.
- **Fix.** Put the hours in the announced text, for example "18 hours left", at line 1255.

### 3. A long press repeats the action outside the two switches

- **Experience.** Someone who releases a key slowly gets more than one action:
  - Holding Enter on **Advance 6 hours** ran the whole lease from 24h to "0h Rollout paused".
  - Holding Enter on **Close** closed the details and opened them again, so the dialog seems not to close.
  - Holding Enter on **Proposed rules** opened the rules and closed them again.
- **Where.** The protection at line 1026 covers only `sw` and `alerts`. The other handlers are at lines 1289 (advance), 1205 (close) and 1206–1212 (rules).
- **Checked.** Ran with one key press and automatic repeats sent through Chrome's input interface. H3: 2 steps from one repeat. H3b: "0h Rollout paused" from four. H4: focus on `d-title` with the dialog open. H5: `open: false`. The two protected switches changed once (H1, H2).
- **Fix.** Ignore repeated Enter for every button, link and summary with one page-level `keydown` handler. Space does not have this problem in native buttons, because it acts on release (from general browser behaviour, not tested here).

### 4. The industry view has no headings, and neither view has a main landmark

- **Experience.** Screen-reader users often jump by heading or to the main content. In "Industry plug-in" its five section titles are plain text, so there is nothing to jump to. In both views the "main" landmark is missing.
- **Where.** The titles at lines 318, 358, 367, 377 and 398 are `<div class="label">`. Lines 215 and 316 put `role="tabpanel"` on `<main>`, which replaces the main role.
- **Checked.** Ran. Headings found: `[]` (S11). Accessibility tree: `main: false, tabpanel: true, banner: true, contentinfo: true` (S10).
- **Fix.** Use `<h2 class="label">`. Wrap the two panels in one `<main>` and make the panels `<div role="tabpanel">`.

### 5. The preference switch cannot be called by its visible name

- **Experience.** The visible label is "Your preference". The name given to assistive technology is "Support continued AI rollout". Someone using voice control who says "click Your preference" may get no match. This is WCAG 2.5.3, Label in Name.
- **Where.** Lines 224–225.
- **Checked.** Ran (S3). Voice control itself was not tested.
- **Fix.** Use a name that begins with the visible words, such as "Your preference: support continued AI rollout".

### 6. Smaller points

- **The withdrawal confirmation is easily replaced.** "Withdrawn. Neither ON nor OFF will count for you." becomes "Choose once. Change or withdraw anytime. No daily check-in." as soon as the person switches alerts on, or returns to the tab. Turning alerts on therefore announces a sentence about choosing instead of the alert. Lines 953, 1037 and 1083. Ran for both cases (the INFO lines; the return to the tab was simulated with the browser's event).
- **Drop-down borders are faint.** The contrast is 2.42:1 and WCAG 1.4.11 asks for 3:1. Line 178. Ran (C3). A darker grey fixes it. The arrow and text remain visible.
- **The selected tab is a weak visual cue.** Its background differs from the bar by 1.21:1 and its text colour from the other tab by 2.37:1, with the same weight. Lines 41 and 151. Ran (figures printed with C2). Bold or an underline would fix it. The state is correct for screen readers.
- **Reduced motion misses the switches.** The dialog animation stops, but the switch still slides for 0.18 seconds, because `*` does not match `::before` and `::after`. Line 195. Ran (M2). Use `*, *::before, *::after`.
- **A larger browser text size has no effect.** The CSS fixes sizes in px in 47 rules. Page zoom works. Counted from the page's stylesheet; the browser preference itself was not changed. Use rem.
- **Some targets are small.** The six document links and "Proposed rules" are 17px high. They pass WCAG 2.5.8 through its spacing exception (Z1), but are hard to hit. The three detail-style buttons are 32px high.

## The preference switch in its three states

**All three states can be told apart, from the information Chrome gives to assistive technology.** The value `aria-checked="false"` with no preference is harmless. The switch is hidden in that state and is absent from the accessibility tree (S1).

| State | What Chrome exposes (ran) | Likely speech (my inference) |
|---|---|---|
| No preference | No switch. Text "No preference", then two buttons | "Your preference, No preference, ON · Continue, button, OFF · Pause, button" |
| ON | Switch, checked, description "ON · Continue rollout" | "Support continued AI rollout, switch, on, ON · Continue rollout" |
| OFF | Switch, not checked, description "OFF · Pause rollout" | "Support continued AI rollout, switch, off, OFF · Pause rollout" |

## How changes are announced

The live regions are `sw-status`, `ramp-result`, `proof-result` and the lease panel (role status), `storage-note` (role alert), and the sunset example (aria-live polite).

- Verification, a first choice and a withdrawal each change `sw-status` and move focus to the state text (S5). The focused text is a plain `span` without a role, so whether it is spoken needs a real screen reader.
- Flipping the switch from ON to OFF changes no live text. The switch reports its own new state.
- A storage failure fills the alert (S12).
- Lease steps are covered in finding 2.

## Claims in the repository

| Claim | Evidence |
|---|---|
| REVIEW: a second Enter after **Try sandbox** or withdrawal makes no choice | Supported. A scratch copy of `check-demo.cjs` passed, and so did all 14 tests in `settings.test.cjs`. |
| REVIEW: focus moves to **No preference** after withdrawal | Supported (K5, S5). |
| REVIEW: holding Enter on **Breakthrough alerts** changes it once | Supported (H1). It does not hold for other controls (finding 3). |
| REVIEW: Tab stays inside **Details**. Close or Escape returns to the same card | Supported for a normal press (D1–D3). A held Enter on Close reopens it. |
| REVIEW: **Proposed rules** moves focus to the expanded heading | Supported for a normal press. A held Enter collapses it. |
| REVIEW: another tab shows the update, and a stale clear asks for review | Supported (T1–T3). |
| REVIEW: switch controls and screen readers still need real devices | Accurate and still open. |
| README: the walkthrough | Supported, with the wording differences above. |

To run the repository's browser check here, I copied it to a scratch folder with a fixed port and `--no-sandbox`. The original was not changed.

## What passed, and existing test coverage

| Point | Result | Already covered by the repository? |
|---|---|---|
| Tab reaches every control, in visual order | Passed in four page states (K1, K3) | Partly, in `check-demo.cjs` |
| Enter and Space both work | Passed on 25 controls. Checkboxes work with Space (K4, K6) | Enter only |
| Visible focus | Every stop has an outline of at least 2px and at least 5.86:1 (K2, K8) | No |
| Focus after an action or update | Never lost (K5). A timed expiry moves focus only if its control disappears (U1, U2) | Yes, except the timer |
| Held Enter | Findings above | The two switches only, in `settings.test.cjs` |
| Roles, names, announcements | Findings above | No |
| Text contrast | Lowest measured is 6.07:1 (C1) | No |
| Switch contrast | ON 4.61:1, OFF 3.51:1 (C2) | No |
| Dark mode | None exists. The page keeps its light colours | No |
| 320px width | No sideways scrolling (R1) | No |
| 200% text on a 640px page | No sideways scrolling. Only the "RSI" logo is clipped (R2) | No |
| Colour alone | The lease ring's colour has matching text. The countdown bar has "Stage 3 of 4" (read) | No |
| Language, title, one h1 | Passed (S9) | No |
| Updates by themselves | Only midnight UTC, expiry, another tab, or return to the tab. Nothing moves or blinks (read; expiry ran) | Other-tab updates only |

At 320px with doubled text as well, which is stricter than WCAG asks, the public view scrolls sideways by 31px.

## What I could not check

- Real screen readers (VoiceOver, TalkBack, NVDA, JAWS). Speech in this report is inferred.
- Real switch hardware, scanning software, voice control and eye tracking. Held keys were simulated.
- A real Windows contrast theme, real phones, Safari and Firefox.
- Actual browser zoom. I doubled the font sizes and narrowed the page instead.
- The midnight UTC update. I tested the same code path with a verification expiry.
- Contrast of the "RSI" logo on its gradient, of disabled controls, and of hover styles.
- Whether people understand the wording. That needs participants, including disabled people.
