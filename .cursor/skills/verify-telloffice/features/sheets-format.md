# Sheet formats

A person formats a number as currency, merges a header, freezes the first row and sorts names. Those results remain after a reload.

Recipe: sheets-format
Covers: apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Grid.tsx, packages/format-sheet/src/book.ts

## Sub-features

- `sheets-currency` shows `$12.50`.
- `sheets-merge` merges A1:B1.
- `sheets-freeze` freezes 1 row.
- `sheets-sort` sorts names so A2 is Amy.

## How to get to it (user POV)

- Use **Format as currency**, **Merge cells**, **View > Freeze 1 row** and **Sort A to Z**.

## Driving it with Playwright

Preconditions: a blank sheet is open.

- **Currency.** Enter 12.5 in B2 and format it as currency. The grid shows `$12.50`.
- **Merge.** Merge A1:B1. The toolbar button reads Unmerge cells.
- **Freeze.** Freeze 1 row. The View menu marks Freeze 1 row.
- **Sort.** Sort A to Z. A2 holds Amy.
- **Reload.** `$12.50`, the merge, the freeze mark and Amy in A2 remain.

## Gotchas

- The first row is a header of text over numbers, so sort keeps Name on row 1.
