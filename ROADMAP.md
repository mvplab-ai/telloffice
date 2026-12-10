# TellOffice roadmap

The first release is **Docs and Sheets**, done well. Everything else waits here until those two are solid. Each line below links to its GitHub issue: a title, then what "done" means. Sizes are S (a day or two), M (about a week), L (several weeks).

One rule holds for every item: a feature counts as done only when the agent can do it through a tool **and** a person can do it by hand, and both store the same thing.

## In the first release

**Docs**: writing and editing by the agent or by hand, with one-step undo of each agent run; fonts (66 bundled), sizes, colour, highlight, bold, italic, underline, strikethrough, superscript, subscript, alignment, line spacing; headings, lists, quotes, code, dividers, links; tables (rows, columns, merged cells, header row, shading); pictures (pasted, dropped or picked; resized, aligned, captioned; kept in the data folder); comments on a selection, to the agent or to a teammate; a menu bar and docked toolbar; a real page with zoom; outline; word count; Word files in and out; download as Markdown, HTML or text; print or save as PDF; eight templates.

**Sheets**: a grid with formulas (114 functions), number formats and cell formatting, several sheets in a workbook, sort, insert and delete rows and columns, copy and paste with other spreadsheets, a fill handle; charts (column, stacked column, bar, line, area, pie, doughnut, scatter) that live on the sheet; conditional formatting; a filter on a header row, by values and by conditions; frozen rows and columns; merged cells; comments on cells; Excel files in and out; CSV in and out; six templates. The agent does all of it through seventeen tools of its own.

**Both**: instruct from Home or inside a file, limit the agent to a selection, Keep / Undo / Stop / Restore, several tabs of different formats in one file, the agent can read the other tabs of the same file, open a file from your computer on Home.

**Models**: any model that speaks the OpenAI-compatible protocol or Anthropic's, with your own key (checked with Ollama, local and cloud). Or sign in with no key to paste: **Continue with ChatGPT** runs the agent on a ChatGPT plan through OpenAI's sign-in for open-source apps, **Sign in with OpenRouter** gives TellOffice a key of its own on your OpenRouter account, and **Use GitHub Copilot** runs it on the Copilot plan of the GitHub account the server's machine is signed in to (an add-on to install, because it brings GitHub's 245 MB runtime). All three are built and tested against stand-ins for the providers. None has been through a real sign-in yet: see "Next: the agent".

## Next: Docs

| Issue | Done when | Size |
|---|---|---|
| [Page setup](https://github.com/deepmehta11/telloffice/issues/1) | Page size (Letter, A4), orientation, margins; the page on screen and the printed page match | M |
| [Page breaks and pagination](https://github.com/deepmehta11/telloffice/issues/2) | Content flows onto separate pages on screen; manual page break; page count in the status line | L |
| [Headers, footers and page numbers](https://github.com/deepmehta11/telloffice/issues/3) | Per-document header and footer with page number and date fields; shown on screen and in print | M |
| [Ruler, indents and tab stops](https://github.com/deepmehta11/telloffice/issues/4) | First-line and hanging indents, left and right indent, paragraph spacing before and after | M |
| [Named styles](https://github.com/deepmehta11/telloffice/issues/5) | Edit Title, Heading 1 to 3, Normal and Quote once and every block using them follows; "update style to match" | M |
| [Find and replace](https://github.com/deepmehta11/telloffice/issues/6) | Find with match count, replace one or all, match case, whole word; agent equivalent exists (`edit_text`) | S |
| [Suggesting mode](https://github.com/deepmehta11/telloffice/issues/7) | Agent or person proposes edits that show as insertions and deletions; accept or reject each | L |
| [More of a Word file survives](https://github.com/deepmehta11/telloffice/issues/8) | Opening a `.docx` also keeps headers and footers, footnotes, tracked changes, text boxes and Word's own comments, which today are dropped or come in as plain paragraphs | M |
| [Font in new table cells](https://github.com/deepmehta11/telloffice/issues/9) | The empty cells of a new table take the font of the doc | S |
| [Equations](https://github.com/deepmehta11/telloffice/issues/10) | Write an equation in LaTeX or by instruction; it shows as typeset mathematics and survives a Word file | M |
| [Columns and sections](https://github.com/deepmehta11/telloffice/issues/11) | Two and three column layouts, and sections with their own page setup | M |
| [Checklists](https://github.com/deepmehta11/telloffice/issues/12) | A list with boxes that a person or the agent can tick | S |
| [Mail merge](https://github.com/deepmehta11/telloffice/issues/13) | One doc and one sheet make many letters, labels or emails: a field in the doc takes its value from a column | M |
| [Compare two versions](https://github.com/deepmehta11/telloffice/issues/14) | Show what changed between two versions of a doc, as insertions and deletions | M |
| [Table of contents, footnotes](https://github.com/deepmehta11/telloffice/issues/15) | Insert a contents list that updates; footnotes numbered automatically | M |
| [Spelling and word tools](https://github.com/deepmehta11/telloffice/issues/16) | Browser spellcheck language choice; word, character and reading-time counts for a selection | S |
| [Text appears while the agent writes](https://github.com/deepmehta11/telloffice/issues/17) | A long first draft streams into the page as it is produced, not after several seconds of nothing | M |

## Next: Sheets

| Issue | Done when | Size |
|---|---|---|
| [Filter views](https://github.com/deepmehta11/telloffice/issues/18) | Saved filters a person can switch between, and one filter per person so two people can filter differently (one shared filter per sheet is built) | M |
| [Charts in Excel files](https://github.com/deepmehta11/telloffice/issues/19) | A downloaded `.xlsx` carries the sheet's charts, and an opened one brings its charts in | L |
| [Charts follow the grid](https://github.com/deepmehta11/telloffice/issues/20) | A chart moves when a row or column before it is resized by hand, as it already does when one is inserted | S |
| [Filter button on right-aligned headers](https://github.com/deepmehta11/telloffice/issues/21) | The filter button no longer sits on top of a right-aligned header's text | S |
| [Merged cells across a frozen edge](https://github.com/deepmehta11/telloffice/issues/22) | A merged cell that crosses the frozen line draws as one cell in both panes | S |
| [Data validation and dropdowns](https://github.com/deepmehta11/telloffice/issues/23) | A cell accepts a list, number range or date range; shows a dropdown | M |
| [Sparklines and data bars](https://github.com/deepmehta11/telloffice/issues/24) | A small chart in a cell, and bars and icon sets in conditional formatting | M |
| [Data from a file or an address](https://github.com/deepmehta11/telloffice/issues/25) | A sheet that reads a CSV file or a web address again when you ask, and keeps the formulas beside it | M |
| [Goal seek](https://github.com/deepmehta11/telloffice/issues/26) | "What price gives a profit of 10,000?": the agent or a dialog finds the input that gives a result | S |
| [Locked ranges](https://github.com/deepmehta11/telloffice/issues/27) | Cells that the agent and people cannot change until someone unlocks them | S |
| [Named ranges and tables](https://github.com/deepmehta11/telloffice/issues/28) | Name a range and use it in formulas; structured tables with banded rows and a totals row | M |
| [Pivot tables](https://github.com/deepmehta11/telloffice/issues/29) | Summarise a range by rows, columns and values | L |
| [More functions](https://github.com/deepmehta11/telloffice/issues/30) | Dynamic arrays (FILTER, SORT, UNIQUE), LET and LAMBDA, more finance and statistics functions | M |
| [Find and replace across sheets](https://github.com/deepmehta11/telloffice/issues/31) | As in Docs, with "in formulas" as an option | S |
| [Print and PDF for sheets](https://github.com/deepmehta11/telloffice/issues/32) | Print area, fit to width, repeated header rows, page breaks | M |
| [Large sheets](https://github.com/deepmehta11/telloffice/issues/33) | 100,000 rows scroll and recalculate without a pause; recalculation moves off the main thread | L |
| [Line breaks and input methods in a cell](https://github.com/deepmehta11/telloffice/issues/34) | Alt+Enter starts a new line in a cell; typing with a Chinese, Japanese or Korean input method never drops a character | S |
| [Toolbar on narrow screens](https://github.com/deepmehta11/telloffice/issues/35) | The sheet toolbar folds its last groups into a "More" button, as the doc toolbar does, where today it scrolls sideways | S |

## Next: the agent

| Issue | Done when | Size |
|---|---|---|
| [Sign-ins checked for real](https://github.com/deepmehta11/telloffice/issues/36) | A real ChatGPT plan, a real OpenRouter account and a real Copilot subscription each connect and complete an agent run, and the result is recorded in the documentation | S |
| [An account per person](https://github.com/deepmehta11/telloffice/issues/37) | On a shared server each person connects their own plan, where today everyone uses the one connected on Models (needs sign-in to TellOffice itself) | L |
| [Copilot in the Docker image](https://github.com/deepmehta11/telloffice/issues/38) | An image variant with the Copilot add-on installed, and a way to sign in to GitHub inside it | M |
| [Text appears while a plan model writes](https://github.com/deepmehta11/telloffice/issues/39) | Replies from a ChatGPT plan and from Copilot arrive in parts, as they do from a key | S |
| [Checked with more providers](https://github.com/deepmehta11/telloffice/issues/40) | The model check passes with Claude, OpenAI and Gemini keys, and the result is recorded in the documentation | S |
| [The agent asks before it guesses](https://github.com/deepmehta11/telloffice/issues/41) | When an instruction is ambiguous the agent can ask one short question in the activity list | M |
| [Work across tabs](https://github.com/deepmehta11/telloffice/issues/42) | "Turn this doc into a sheet": the agent reads one tab and writes another in the same run (reading is built; writing a second tab is not) | M |
| [Attach a file to an instruction](https://github.com/deepmehta11/telloffice/issues/43) | Give the agent a PDF, CSV or image to work from | M |
| [Version history](https://github.com/deepmehta11/telloffice/issues/44) | Browse and restore any earlier version, with the agent's runs named in the list | M |
| [Saved instructions](https://github.com/deepmehta11/telloffice/issues/45) | Save an instruction with a name and run it again on new data ("the Monday report"), from a list in the file | M |
| [Scheduled instructions](https://github.com/deepmehta11/telloffice/issues/46) | A saved instruction runs at a set time and leaves its result as a run that you can keep or undo | M |
| [The agent reviews](https://github.com/deepmehta11/telloffice/issues/47) | "Review this": the agent leaves comments on the parts it would change and changes nothing | S |
| [The agent reads a web page](https://github.com/deepmehta11/telloffice/issues/48) | Give the agent an address in an instruction; it reads that page and uses it. It opens only addresses that the person gave | M |
| [Pictures made by a model](https://github.com/deepmehta11/telloffice/issues/49) | "Add a picture of ...": the agent asks an image model and puts the result in the file | M |
| [Speak an instruction](https://github.com/deepmehta11/telloffice/issues/50) | Hold a key and speak; the words go in the instruction box | S |
| [Cost of a run](https://github.com/deepmehta11/telloffice/issues/51) | Each run shows the tokens it used, and the cost where the provider gives a price | S |
| [TellOffice as an MCP server](https://github.com/deepmehta11/telloffice/issues/52) | Another agent (a coding agent, a chat assistant) opens and edits TellOffice files through the same tools | M |
| [Custom instructions](https://github.com/deepmehta11/telloffice/issues/53) | A per-server and per-file note the agent always reads (house style, terminology) | S |

Subscriptions are connected only where the provider allows it. ChatGPT, OpenRouter and GitHub Copilot each publish a way for an app like this one to do so, and those are the three that are built. DeepSeek and Kimi sell API access only, so they are a key. Anthropic does not permit third-party apps to offer Claude.ai login or to route requests through Free, Pro or Max plans, so Claude stays an API key. Proxies that turn a subscription login into an API are not bundled or documented here.

## Later: more formats

The plug-in contract is built (`packages/kernel/src/kit.ts` for the server side, `apps/web/src/views.tsx` for the browser side), so each of these is a new package and a new folder, with no change to the rest.

| Issue | Done when | Size |
|---|---|---|
| [Slides](https://github.com/deepmehta11/telloffice/issues/54) | Decks on a fixed 16:9 canvas: themes, layouts computed by code, text that fits its box, speaker notes, Present mode; agent tools to add, change, move and restyle slides; `.pptx` in and out later | L |
| [Whiteboard](https://github.com/deepmehta11/telloffice/issues/55) | Infinite canvas with notes, shapes, text, frames, connectors and pen; auto-layout (flow, tree, mind map, grid) so the agent never needs coordinates | L |
| [Design](https://github.com/deepmehta11/telloffice/issues/56) | Single-page visual layouts (posters, social images, one-pagers) on the same canvas engine as Slides | L |
| [Data](https://github.com/deepmehta11/telloffice/issues/57) | Load a CSV or connect a database, ask questions in words, get tables and charts; a dashboard page | L |
| [Motion](https://github.com/deepmehta11/telloffice/issues/58) | Short animated videos made by instruction: scenes on a timeline, animated text, shapes, charts and pictures, a sound track, a preview in the browser, download as MP4 and GIF; agent tools to add, time and restyle scenes | L |
| [Forms](https://github.com/deepmehta11/telloffice/issues/59) | A form that people fill in from a link; the answers arrive as rows in a sheet of the same file | M |
| [PDF](https://github.com/deepmehta11/telloffice/issues/60) | Open a PDF to read, comment and fill; the agent answers questions about it and takes text and tables out of it into a doc or a sheet | L |

## Later: working together

| Issue | Done when | Size |
|---|---|---|
| [Passcode for a deployed instance](https://github.com/deepmehta11/telloffice/issues/61) | One instance passcode, set by an environment variable, required when the server is not on localhost | S |
| [Share links](https://github.com/deepmehta11/telloffice/issues/62) | A link to one file with view, comment or edit access; the visitor types a name, no account | M |
| [Live cursors and names](https://github.com/deepmehta11/telloffice/issues/63) | See who else is in a file and where; the agent appears as a participant | M |
| [Sign-in with your own identity provider](https://github.com/deepmehta11/telloffice/issues/64) | OpenID Connect for teams that want named accounts; no email-and-password accounts in TellOffice itself | M |
| [Comments addressed to a teammate](https://github.com/deepmehta11/telloffice/issues/65) | Mention a person in a comment; a list of what is waiting for you | M |

## Later: running it

| Issue | Done when | Size |
|---|---|---|
| [Docker image](https://github.com/deepmehta11/telloffice/issues/66) | `docker run` with one volume starts a working instance; image published for amd64 and arm64 | S |
| [One-line install](https://github.com/deepmehta11/telloffice/issues/67) | `npx telloffice` starts it with no clone and no build | S |
| [Backups](https://github.com/deepmehta11/telloffice/issues/68) | A documented way to copy the data folder while the server runs, and to restore it | S |
| [Translations](https://github.com/deepmehta11/telloffice/issues/69) | The interface text can be translated; a second language ships | M |
| [Accessibility pass](https://github.com/deepmehta11/telloffice/issues/70) | Keyboard reach and screen-reader names checked across both editors; issues fixed | M |

## Later: the product

| Issue | Done when | Size |
|---|---|---|
| [Hosted TellOffice](https://github.com/deepmehta11/telloffice/issues/71) | A hosted service at telloffice.com for people who do not want to run a server: sign up, bring a model or use one included, files private to an account. The self-hosted version stays free and complete | L |
| [Desktop app](https://github.com/deepmehta11/telloffice/issues/72) | A Mac, Windows and Linux app that starts the server and opens a window, with files on the computer | M |
| [Phone and tablet](https://github.com/deepmehta11/telloffice/issues/73) | Read, comment and instruct from a small screen; the editors fit a width of 390 pixels | M |
| [A stable API](https://github.com/deepmehta11/telloffice/issues/74) | The HTTP routes get a version and a written promise, with tokens for scripts | M |
| [Plug-ins](https://github.com/deepmehta11/telloffice/issues/75) | A format or a set of agent tools that is installed as a package, with no change to the TellOffice code | L |
| [Bring files from a drive](https://github.com/deepmehta11/telloffice/issues/76) | Open a file from Google Drive, OneDrive or Dropbox, and put the result back | M |

## How to propose something

Open an issue that says what you were trying to do and what got in the way. A change to the agent's tools should come with a test that runs without a model, like the ones in `packages/format-doc/test`.
