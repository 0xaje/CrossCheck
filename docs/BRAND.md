# Crosscheck brand guide

The source of truth for every token below is [`web/src/styles.css`](../web/src/styles.css). If the two ever differ, the stylesheet wins and this file is fixed.

## The idea

**"The ledger."** Crosscheck's whole promise is that every claim is a record anyone can check. The design borrows from records: a live price **ticket**, a verdict **stamp**, **receipts** for recorded transactions, a **ticker tape** of evidence, a footer that ends like the bottom of a receipt. Nothing decorative is invented: every number on screen is read from the ledger or links to the transaction behind it.

## Name and voice

- **Name:** Crosscheck, one word, capital C only. Never "CrossCheck" or "Cross-check" in copy. (The GitHub repository happens to be named `CrossCheck`.)
- **Tagline:** *Lend only when prices agree.* Closing line: *No agreement, no loan.*
- **Voice:** plain, short, exact. Say what happened and point to the proof. No hype words, no "revolutionary", no promises of safety.
- **Always say:** testnet only, not audited. "Built on Stellar", with the trademark notice below.

## Logo: "Overlap"

Three equal circles, one per price source (Reflector, RedStone, Chainlink), overlapping like a Venn diagram. A filled cobalt dot sits where all three meet: the price they agree on.

- **Construction** (32 × 32 grid): circles of radius 6.5 at (12.5, 13), (19.5, 13) and (16, 19), stroke 1.7, in the ink colour; dot of radius 2.3 at (16, 15), filled with `--agree`. Source: `Logo` in [`web/src/App.tsx`](../web/src/App.tsx); favicon: [`web/public/favicon.svg`](../web/public/favicon.svg).
- **Wordmark:** "crosscheck" in lower case, Geist, weight 600, next to the mark.
- **Clear space:** at least the width of one circle's radius around the mark.
- **Minimum size:** 16 px.
- **Don't:** recolour the circles, add a fourth circle, rotate the mark, or put the Stellar logo inside or touching it.

## Colour

Black stays black. Two signal colours carry meaning everywhere, and only that meaning:

| Role | Token | Dark | Light | Means |
|---|---|---|---|---|
| Agree | `--agree` | `#7c9cff` cobalt | `#2f55d4` | Prices agree; a loan is allowed; a fresh source |
| Refuse | `--refuse` | `#ff9a4a` ember | `#ad4a06` | Refused; outvoted; manipulated; lent against fake value |
| Stale | `--stale` | `#cfc8a2` khaki | `#6b5f33` | A source too old to count |
| Background | `--bg` | `#0b0b0c` | `#f4f2ec` | |
| Surfaces | `--surface` / `-2` / `-3` | `#121214` `#19191c` `#212125` | `#fbfaf7` `#efede6` `#e6e3da` | |
| Lines | `--line` / `--line-strong` | `#242428` `#36363c` | `#e0ddd4` `#cbc7bc` | |
| Text | `--ink` / `-2` / `-3` | `#f2f0ea` `#a8a59e` `#8a877f` | `#111113` `#56534d` `#6a665f` | |
| Receipt paper | `--paper` | `#f2f0ea` | `#ffffff` | Recorded transactions |

Cobalt and ember were chosen to stay distinguishable with the common forms of colour blindness (they differ in both hue and lightness, unlike green and red). Meaning is never carried by colour alone: every state also has a word ("Prices agree", "Refused", "Stale", "outvoted") or a mark (✓, ✕).

**Contrast** (WCAG 2.1, measured on `--bg`; all text tokens pass AA 4.5:1):

| Pair | Dark | Light |
|---|---|---|
| `--ink` | 17.3 | 16.9 |
| `--ink-2` | 8.0 | 6.9 |
| `--ink-3` | 5.5 | 5.1 |
| `--agree` | 7.6 | 5.6 |
| `--refuse` | 9.3 | 5.0 |
| `--stale` | 11.7 | 5.7 |
| Text on a filled agree / refuse tag | 6.8 / 8.3 | 6.2 / 5.6 |

## Type

All three families are open source (SIL OFL 1.1), bundled with the site through Fontsource, so nothing is loaded from a third-party server.

| Family | Token | Used for |
|---|---|---|
| Instrument Serif | `--serif` | Headlines and the big price. Key words are marked with a cobalt underline, not italics |
| Geist | `--sans` | Body text, buttons, navigation |
| Geist Mono | `--mono` | Numbers that must line up, addresses, hashes, labels in capitals |

Prices use tabular figures (`font-variant-numeric: tabular-nums`) so they don't jump as they update.

## Signature components

- **Ticket** (`web/src/components/Ticket.tsx`): one asset's live verdict. Big price or "No price", verdict tag, largest gap against the 2% limit, a perforation, one row per source (dot, name, price, age, status), and the ledger it was read from.
- **Stamp:** a round seal on the ticket. Cobalt with a ✓ when prices agree, ember with a ✕ when not; its ring text says how many sources agree.
- **Receipt:** one recorded transaction on paper with a torn edge. It looks the hash up on the ledger as it is shown and says "✓ on ledger N" only when the outcome matches what we claim.
- **Ticker tape:** every evidence transaction, scrolling, in mono capitals separated by `///`.

## Motion

Motion only ever means something: a live read (the ping next to "Live"), a verdict landing (the stamp presses in), a ring that turns while the ticket is live. Everything respects `prefers-reduced-motion`: animations stop and transitions are instant.

## Accessibility

- Light and dark themes, equal in care. The toggle is remembered (`localStorage` key `cc.theme`); the first visit follows dark.
- Keyboard: every control is a real button or link with a visible focus ring.
- Mobile to wide desktop: checked at 375, 768, 1366 and 1900 px wide.

## Stellar brand rules

From the [SDF Brand Policy](https://stellar.org/brand-policy):
- We may say **"Built on Stellar"**. If the Stellar logo is shown, it is unaltered and kept apart from ours.
- We never put "Stellar" in our product name or domain.
- The footer carries: *"Stellar" is a trademark of the Stellar Development Foundation. This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation.*
