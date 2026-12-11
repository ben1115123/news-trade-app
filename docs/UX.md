# UX decisions (Ben, 2026-12-12)

- **Home screen:** a **Today** overview is the first tab. From top to bottom it shows:
  - a bot strip (Live or Stale, state, cumulative R, trades, faults, cost),
  - **Needs attention** (stale status, health problems, problem alerts from the last 24 h, CISA KEV and vendor news from the last 48 h),
  - the 4 latest cyber headlines,
  - NBA live and final scores plus trade, injury and milestone headlines.
- **Look:** the **ops console** style. Dark background, one amber accent, monospaced tabular numbers. Green and red are used only for P&L and problems.
- **Bot tab:** a **hero card**, then fold-out sections:
  - The hero card shows Live or Stale, the day state, the next event, cumulative R, trades n/30, faults and a progress bar.
  - The sections are Today's levels, v2 detail, Health, Recent trades and Also running.
  - Sections **open themselves** when something is wrong: a health issue, a fault state, a cost ratio at 80 % or more of the kill line, or the calendar not OK.
  - Stale at 10 min turns amber; at 30 min it turns red.
  - "Needs attention" flags stream drops only at 3 or more a day. One or two recovered drops are normal.

## Phase B push notifications (to build later)

Ben chose to get pushes for:
- **Problems:** execution faults, ERROR alerts, watchdog warnings, and stale status (no snapshot for 30 min or more).
- **Trades:** opened and closed.
- **Big cyber news:** new CISA KEV entries, and stories tagged `vendor` (WithSecure, Palo Alto, Proofpoint).

The daily summary does **not** push; it stays visible in the app and on Telegram.
