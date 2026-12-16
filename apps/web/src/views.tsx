// What the file page needs from each format's editor, and the list of editors.
import type { ComponentType, ReactNode } from 'react';
import type * as Y from 'yjs';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { Format } from '@telloffice/kernel';
import { DocThumb, DocView } from './DocEditor.tsx';
import { SheetThumb, SheetView } from './sheet/SheetView.tsx';
import { SlidesView } from './slides/SlidesView.tsx';
import { SlidesThumb } from './slides/Slide.tsx';

/** What the person has selected, for limiting the agent to it. `chip` is the short text on the scope button. */
export interface ViewScope { chip: string; label: string; blockIds: string[]; text?: string | null }
/** A comment anchored to part of the tab: the same ids a selection reports through onScope, and the selected words if any. */
export interface ViewNote { id: string; blockIds: string[]; text?: string | null; /** Not resolved yet. */ open: boolean; /** The one picked in the comments list: mark it more strongly and scroll it into view. */ active: boolean }
export interface ViewProps {
  tabId: string; doc: Y.Doc; provider: HocuspocusProvider;
  /** Ids of parts changed by an agent run that is still working or waiting for Keep or Undo. Show them tinted. */
  tinted: string[];
  /** The instruction box. Render it as the last child of the view's <main className="main">. */
  dock: ReactNode;
  /** A place in the page header for this format's menu bar. Fill it with a React portal; null until the header has drawn. */
  menus?: HTMLElement | null;
  onScope(scope: ViewScope | null): void;
  onEmpty(empty: boolean): void;
  /** Where the person is when nothing is selected, in words the agent can read, such as the sheet and cell they are on. */
  onWhere?(where: string | null): void;
  /** Comments to mark in the content. Resolved ones (open: false) are marked only while active. */
  notes?: ViewNote[];
  /** The person clicked the mark of a comment. */
  onNote?(id: string): void;
  /** The person asked to comment, from a menu or a right-click. With no argument the comment is about the current selection. */
  onComment?(scope?: ViewScope): void;
}
export interface FormatUI {
  View: ComponentType<ViewProps>;
  /** Draws the miniature from the format's `thumb` data. Fills its parent, which is a 16:10 box. */
  Thumb: ComponentType<{ data: any }>;
  /** What a whole tab of this format is called in a sentence: doc, sheet, deck, board. */
  noun: string;
  ask: string; askSelected: string; blurb: string;
  /** Background and ink for this format's icon tile. */
  tint: [string, string];
  /** True when the suggestions for an empty tab still need a subject from the person. */
  emptyAsks: boolean;
  suggest: { empty: string[]; some: string[]; selected: string[] };
  examples: string[];
}

export const UI: Partial<Record<Format, FormatUI>> = {
  doc: { noun: 'doc', tint: ['#E3EAF8', '#2B55B8'], emptyAsks: true, View: DocView, Thumb: DocThumb, ask: 'Tell the agent what to write or change', askSelected: 'Tell the agent what to do with the selection', blurb: 'Reports, plans, letters and notes',
    suggest: { empty: ['Draft an outline for this', 'Write a first version', 'Start with a summary'], some: ['Tighten the whole doc', 'Add a summary at the top', 'Set the whole doc in Inter'], selected: ['Make this shorter', 'Make this plainer', 'Highlight this in yellow'] },
    examples: ['A launch plan with a timeline and a budget', 'Meeting notes for a weekly team sync', 'A one-page brief for a new website'] },
  sheet: { noun: 'sheet', tint: ['#DDEEE4', '#2D6A4F'], emptyAsks: false, View: SheetView, Thumb: SheetThumb, ask: 'Tell the agent what to build or change in this sheet', askSelected: 'Tell the agent what to do with the selected cells', blurb: 'Budgets, trackers and calculations',
    suggest: { empty: ['Build a monthly budget with totals', 'Make a project tracker with status and owner', 'Set up a simple invoice'], some: ['Add a totals row', 'Format the header row', 'Explain the formulas in this sheet'], selected: ['Sum these cells below', 'Format these as currency', 'Sort these rows'] },
    examples: ['A monthly household budget with totals and a savings rate', 'A sales pipeline tracker with stages and expected value', 'A 12-month cash flow forecast'] },
  slides: { noun: 'deck', tint: ['#FBE6D4', '#B4531C'], emptyAsks: true, View: SlidesView, Thumb: SlidesThumb, ask: 'Tell the agent what to make or change in this deck', askSelected: 'Tell the agent what to do with the selected part', blurb: 'Pitches, updates and lessons to present',
    suggest: { empty: ['Make a 6-slide deck about this', 'Start with a title slide and an agenda', 'Outline the story first'], some: ['Add speaker notes to each slide', 'Make each slide shorter', 'Add a closing slide'], selected: ['Make this shorter', 'Turn this into three points', 'Make this the title'] },
    examples: ['A 7-slide pitch for a neighbourhood bike repair shop', 'A project update with progress, risks and next steps', 'A lesson on how volcanoes work, for 12-year-olds'] },
};
export const READY = Object.keys(UI) as Format[];
