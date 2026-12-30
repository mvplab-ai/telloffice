# Sheet formats

A person formats a number as currency, merges a header, freezes the first row, sorts names, fills down, copies a cell, wraps text and fits a column. Those results remain after a reload.

Recipe: sheets-format
Covers: apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Grid.tsx, packages/format-sheet/src/book.ts

## Sub-features

- `sheets-currency` shows `$12.50`.
- `sheets-merge` merges A1:B1.
- `sheets-freeze` freezes 1 row.
- `sheets-sort` sorts names so A2 is Amy.
- `sheets-fill` fills C2 from C1.
- `sheets-copy` copies C1 to D1.
- `sheets-wrap` wraps a long sentence.
- `sheets-fit` widens column E to its content.

## How to get to it (user POV)

- Use **Format as currency**, **Merge cells**, **View > Freeze 1 row**, **Sort A to Z**, **Fill down**, **Copy**, **Paste**, **Wrap text** and **Fit column width to content**.

## Driving it with Playwright

Preconditions: a blank sheet is open.

- **Currency.** Enter 12.5 in B2 and format it as currency. The grid shows `$12.50`.
- **Merge.** Merge A1:B1. The toolbar button reads Unmerge cells.
- **Freeze.** Freeze 1 row. The View menu marks Freeze 1 row.
- **Sort.** Sort A to Z. A2 holds Amy.
- **Reload.** `$12.50`, the merge, the freeze mark and Amy in A2 remain.
- **Fill.** Put `Seed` in C1 and fill down through C2. C2 holds `Seed`.
- **Copy.** Copy C1 and paste it into D1. D1 holds `Seed`.
- **Wrap.** Wrap a long sentence in E1. The cell has the wrap class.
- **Fit.** Fit column E. The column is wider than before.
- **Reload.** C2, D1 and the wrap remain.

## Gotchas

- The first row is a header of text over numbers, so sort keeps Name on row 1.
