# R251: V-91 completed (on R250)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes. One style sheet changes.

## What round r250a found

The crawl's layout check compares the tops of the inputs in one row, not the tops of the labels. R250 lined up the labels on Upload Statement. Inside the drop zone, though, the file input sits below 15 px of padding and a 1.5 px border, plus 8 px of margin. That put it 24 px below the account picker beside it. All 16 crawl runs at 1440 and 1920 px reported it, for both Import Transactions and the Bank Statement Converter.

## Fix (`tegh-src/styles/tegh-r27.css`)

From 821 px up, the account field beside a drop zone gets the same top spacing as the drop zone: 15 px padding, a transparent 1.5 px border and 8 px above its picker. The drop zone's content also starts at the top. The labels and inputs then sit on one line.

Below 821 px both forms are one column (`tegh-mobile-r30.css`), and nothing changes there. The 821–900 px range is still two columns, because the base rule's `!important` outranks the 900 px one-column rule, so the new rule covers it too. No `!important` is added.

## Proof before the package

This ran on gate with the sheet served through a browser route. The crawler's own layout review (`coverage/layout.mjs`) ran on the page.

| Width | R250: label text / input top, account vs file | R251 | Layout review, R250 → R251 |
|---|---|---|---|
| 1920 px | 625 / 647 vs 641 / 671 | 641 / 671 vs 641 / 671 | 2 misaligned → 0 |
| 1440 px | same | same | 2 misaligned → 0 |
| 1024 px | — | 660 / 690 vs 660 / 690 | — |
| 900, 880, 830 px (two columns) | 24 px apart | level | 2 misaligned → 0 (880 px) |
| 820, 768 px (one column) | one column | one column | 0 → 0 |
