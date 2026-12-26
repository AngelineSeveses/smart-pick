# Lucky 6

Secure random picks for the five PCSO 6-number games, with honest statistics on past draws.

Open `lucky-6.html` with a double-click. It is one file and works offline.

## How a pick is made

1. `crypto.getRandomValues` supplies random bits from the operating system. If it is missing, the app stops; it never falls back to `Math.random`.
2. Rejection sampling turns those bits into a number with no bias.
3. The first six steps of a Fisher-Yates shuffle choose six different numbers.

**Pure Random** returns that pick. **Smart Pick** returns the same kind of pick with past-draw statistics beside it. If "Skip common patterns" is on, a pick that matches a listed rule is thrown away whole and drawn again. History never weights a pick, and no AI is involved.

**Several tickets** (Smart Pick, up to 7) come from one longer shuffle cut into sixes, so no number appears twice. Seven is the limit because 6/42 has only 42 numbers. If the filter is on and any ticket matches a rule, the whole set is dealt again.

Compared with the same number of separate random picks, tickets that share no numbers win at least one prize slightly more often (6/42, 5 tickets: 14.46% against 13.71%). The jackpot chance and the average number of winning tickets do not change. The page shows all three.

## Files

| Path | What it does |
|---|---|
| `src/engine.js` | Generator, ticket dealing, filter rules, exact odds |
| `src/stats.js` | Frequency, gaps, pairs, odd/even, low/high, sums, consecutive runs, evenness test, hot/overdue replay |
| `src/app.js`, `src/styles.css`, `index.html` | The page |
| `src/data.js` | Generated from the newest CSV. Do not edit |
| `tests/` | 31 tests. `filter-count` lists all 97 million combinations, and `tickets` checks the odds for 1 to 7 tickets against every possible draw |

## Commands

These need Node 22 or newer. Nothing has to be installed.

```bash
node --test tests/*.test.mjs
```

To update the draws, save the LottoResulta year pages you need (for example `https://lottoresulta.com/6-42-lotto/history/2026`) as `.html` files in one folder. Include every year for all five games, because the new file replaces the old one. Then run these three:

```bash
node scripts/read-pages.mjs path/to/saved-pages data/pcso-draws-NEW.csv
```

```bash
node scripts/build-data.mjs data/pcso-draws-NEW.csv
```

```bash
node scripts/build-page.mjs
```

The first two stop on any row they cannot fully read, a repeated date, or anything but six different numbers in range.

## Data

3,854 draws from January 2022 to 25 December 2026, in `data/pcso-draws-2026-12-26.csv`.

- **Source:** [LottoResulta](https://lottoresulta.com/), year pages saved on 26 Dec 2026. Free to use with a credit link. Independent, not an official PCSO record.
- **Complete against the schedule:** every scheduled date without a draw is in Holy Week, at Christmas or at New Year.
- **Checked against** the older [LottoLens PH snapshot](https://data.pssc.org.ph/?p=1987) (CC BY 4.0, `data/pcso-draws-2026-08-12.csv`). Of 3,464 draws with the same date in both, 3,463 have the same numbers. The two may share an original source.
- **Fixed by the change:** 12 draws had wrong dates in the snapshot. 6/42 on 6 Feb 2025 had 28 where LottoResulta and Philstar have 23.
- **Checked against GMA News:** 23 draws, 15 of them after July 2026. All matched. GMA has no pages for late 2022, so the draws filled in there rest on LottoResulta alone.
- **6/55 is less even than a fair game usually is** (p = 0.009). With five games checked, the chance that at least one looks this uneven is about 4%.
