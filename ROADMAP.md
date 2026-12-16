# TellOffice roadmap

The first release is **Docs and Sheets**, done well. Everything else waits here until those two are solid. Each line below links to its GitHub issue: a title, then what "done" means. Sizes are S (a day or two), M (about a week), L (several weeks).

TellOffice is built for a world where agents do most of the office work. A person gives the aim, sees the work and decides what stays. A person can also do each thing by hand, but the product is designed for the agent first.

One rule holds for every item: a feature counts as done only when the agent can do it through a tool **and** a person can do it by hand, and both store the same thing.

## The order of work

The roadmap has many rows. This is the order in which the project plans to do them. A later stage can start before an earlier stage is complete, when a contributor wants to do the work.

| Stage | Aim | Sections |
| --- | --- | --- |
| 1 | Docs and Sheets are as complete as the office suites that people know | Next: Docs, Next: Sheets |
| 2 | The agent does longer and larger tasks, and other agents can use TellOffice as their office suite | Next: the agent, Later: more models, Later: built for agents |
| 3 | Decks: the parts that Slides does not have yet | Later: Slides |
| 4 | Videos | Later: Motion, the video format |
| 5 | Boards, layouts, forms and large data | Later: Whiteboard and Design, Later: Forms, Later: Data |
| 6 | Teams work in TellOffice, on their own server or on a hosted service | Later: working together, Later: running it, Later: the product |
| From stage 2 | Things that other office suites do not do | Later: beyond other office suites |
| All stages | The base that the other work needs | Later: connections, Later: the API, Later: for developers, Later: trust and security, Later: quality |

## Pick up first

These rows come first when work starts again. The Docs and Sheets rows are the features that people expect from an office suite. The last group is work that other office suites do not have. The project plans to do the two kinds at the same time. Each of these issues has the label `priority`.

| Group | Rows |
| --- | --- |
| Docs | [Page setup](https://github.com/mvplab-ai/telloffice/issues/1), [Page breaks and pagination](https://github.com/mvplab-ai/telloffice/issues/2), [Headers, footers and page numbers](https://github.com/mvplab-ai/telloffice/issues/3), [Find and replace](https://github.com/mvplab-ai/telloffice/issues/6), [Named styles](https://github.com/mvplab-ai/telloffice/issues/5), [Suggesting mode](https://github.com/mvplab-ai/telloffice/issues/7), [Table of contents, footnotes](https://github.com/mvplab-ai/telloffice/issues/15) |
| Sheets | [Data validation and dropdowns](https://github.com/mvplab-ai/telloffice/issues/23), [Pivot tables](https://github.com/mvplab-ai/telloffice/issues/29), [Named ranges and tables](https://github.com/mvplab-ai/telloffice/issues/28), [More functions](https://github.com/mvplab-ai/telloffice/issues/30), [Charts in Excel files](https://github.com/mvplab-ai/telloffice/issues/19), [Print and PDF for sheets](https://github.com/mvplab-ai/telloffice/issues/32) |
| Only in TellOffice | [An identity for each agent](https://github.com/mvplab-ai/telloffice/issues/119), [Rules that a file must always meet](https://github.com/mvplab-ai/telloffice/issues/146) |

## In the first release

**Docs**: writing and editing by the agent or by hand, with one-step undo of each agent run; fonts (66 bundled), sizes, colour, highlight, bold, italic, underline, strikethrough, superscript, subscript, alignment, line spacing; headings, lists, quotes, code, dividers, links; tables (rows, columns, merged cells, header row, shading); pictures (pasted, dropped or picked; resized, aligned, captioned; kept in the data folder); comments on a selection, to the agent or to a teammate; a menu bar and docked toolbar; a real page with zoom; outline; word count; Word files in and out; download as Markdown, HTML or text; print or save as PDF; eight templates.

**Sheets**: a grid with formulas (114 functions), number formats and cell formatting, several sheets in a workbook, sort, insert and delete rows and columns, copy and paste with other spreadsheets, a fill handle; charts (column, stacked column, bar, line, area, pie, doughnut, scatter) that live on the sheet; conditional formatting; a filter on a header row, by values and by conditions; frozen rows and columns; merged cells; comments on cells; Excel files in and out; CSV in and out; six templates. The agent does all of it through seventeen tools of its own.

**Both**: instruct from Home or inside a file, limit the agent to a selection, Keep / Undo / Stop / Restore, several tabs of different formats in one file, the agent can read the other tabs of the same file, open a file from your computer on Home.

**Models**: any model that speaks the OpenAI-compatible protocol or Anthropic's, with your own key (checked with Ollama, local and cloud). Or sign in with no key to paste: **Continue with ChatGPT** runs the agent on a ChatGPT plan through OpenAI's sign-in for open-source apps, **Sign in with OpenRouter** gives TellOffice a key of its own on your OpenRouter account, and **Use GitHub Copilot** runs it on the Copilot plan of the GitHub account the server's machine is signed in to (an add-on to install, because it brings GitHub's 245 MB runtime). All three are built and tested against stand-ins for the providers. None has been through a real sign-in yet: see "Next: the agent".

**Running it**: a published image, `ghcr.io/mvplab-ai/telloffice`, for Intel and ARM, which CI starts and checks before it is published ([#66](https://github.com/mvplab-ai/telloffice/issues/66)); deploy to Render with one click, or to Fly.io with the `fly.toml` in the repo; one shared password for a server, `TELLOFFICE_PASSWORD`, with a warning at start when other machines can reach a server that has none ([#61](https://github.com/mvplab-ai/telloffice/issues/61)).

## In release 0.2.0

**The API for programs**: read and write the cells of a sheet, and add rows below a table ([#294](https://github.com/mvplab-ai/telloffice/issues/294)); read and write the parts of a doc, from JSON or from Markdown ([#295](https://github.com/mvplab-ai/telloffice/issues/295)); many changes to one tab in one request, all or none ([#296](https://github.com/mvplab-ai/telloffice/issues/296)); a sheet as a calculator, with nothing saved ([#297](https://github.com/mvplab-ai/telloffice/issues/297)); fill a template with data, one file or one for each item ([#298](https://github.com/mvplab-ai/telloffice/issues/298)); convert a file between Word, Markdown, text, Excel and CSV, with nothing saved ([#299](https://github.com/mvplab-ai/telloffice/issues/299)); access keys with a name, an end date, a list of files, and read or write access ([#300](https://github.com/mvplab-ai/telloffice/issues/300)); follow a run as a stream of events ([#301](https://github.com/mvplab-ai/telloffice/issues/301)); a request that is safe to send again, and lists in pages ([#302](https://github.com/mvplab-ai/telloffice/issues/302)); a setting for the websites whose pages can call the API ([#303](https://github.com/mvplab-ai/telloffice/issues/303)); a start page with five examples in curl, TypeScript and Python ([#304](https://github.com/mvplab-ai/telloffice/issues/304)). Each write through the API uses the tools of the agent: it is one run in the Activity list and one undo step.

## Built after release 0.2.0

These parts are in the code and in the image `ghcr.io/mvplab-ai/telloffice:edge`. The next release has them.

**TellOffice as an MCP server** ([#52](https://github.com/mvplab-ai/telloffice/issues/52)): a coding agent or an assistant connects to `/mcp` on your server and gets 25 tools. It makes and renames files, reads and writes cells and doc parts, uses a sheet as a calculator, fills templates, and uses each edit tool of the agent inside TellOffice (charts, formats, sort, filters and more) as one step. It can also give an instruction to the agent inside TellOffice. Each change is one entry in the Activity list and one undo step, and an access key limits the agent to some files or to reading. See [Connect an agent (MCP)](docs/use/connect-an-agent.md).

**Sign-in for assistants**: an assistant that cannot send a fixed key, such as a connector of the Claude apps or of ChatGPT, signs in to a server that has a password (OAuth 2.1 with PKCE and Client ID Metadata Documents). The person gives the password on a page of their own server and selects read, or read and change. A sign-in is an access key that the person can cancel.

**A check on the name of the server**: a server with no password accepts a request only for `localhost`, an address in numbers, or a name in the new setting `TELLOFFICE_ALLOWED_HOSTS`. This stops a page of another website that points its own name at your computer (DNS rebinding). A server behind a proxy that asks for the password needs the setting after an update.

**The Agents screen**: the browser app shows the MCP address of the server with the command for Claude Code, the assistants that signed in and the access keys, each with its last use. A person makes a key there, with read or write access, a list of files and an end date, and ends a connection or removes a key.

These limits are not rows yet. Sign-in has no Dynamic Client Registration, and it gives all the files of a server. A client with only the stdio transport needs a bridge program. The server does not tell a connected agent when a person changes a file.

**Slides** ([#54](https://github.com/mvplab-ai/telloffice/issues/54)): a third format, for decks that you present.

- The page and its parts ([#147](https://github.com/mvplab-ai/telloffice/issues/147)): a fixed 16:9 page with text, shapes (rectangle, rounded rectangle, ellipse, line, arrow), pictures and tables, stored as one shared document. A person selects, moves, sizes and types in the parts, with undo.
- Layouts that code computes ([#149](https://github.com/mvplab-ai/telloffice/issues/149)): 16 layouts. The agent or the person names a layout, and code puts each part in its place. Long text gets a smaller size so that it stays in its box, and the agent gets a message when a text is too long.
- Themes ([#152](https://github.com/mvplab-ai/telloffice/issues/152)): 8 original themes. A theme sets the fonts and the colours, and each slide follows it.
- Speaker notes and a speaker view ([#154](https://github.com/mvplab-ai/telloffice/issues/154)): notes for each slide, and a view with the next slide, the notes and a clock.
- Present mode ([#156](https://github.com/mvplab-ai/telloffice/issues/156), in part): the slide fills the screen, with a fade between slides.
- Templates ([#165](https://github.com/mvplab-ai/telloffice/issues/165)): 8 deck templates.
- A PowerPoint download ([#162](https://github.com/mvplab-ai/telloffice/issues/162), in part): real text boxes, shapes, pictures, tables and notes at the same places and sizes.
- The agent has 10 tools for a deck. Another agent gets the same tools through MCP and the API.

## Next: Docs

| Issue | Done when | Size |
|---|---|---|
| [Page setup](https://github.com/mvplab-ai/telloffice/issues/1) | Page size (Letter, A4), orientation, margins; the page on screen and the printed page match | M |
| [Page breaks and pagination](https://github.com/mvplab-ai/telloffice/issues/2) | Content flows onto separate pages on screen; manual page break; page count in the status line | L |
| [Headers, footers and page numbers](https://github.com/mvplab-ai/telloffice/issues/3) | Per-document header and footer with page number and date fields; shown on screen and in print | M |
| [Ruler, indents and tab stops](https://github.com/mvplab-ai/telloffice/issues/4) | First-line and hanging indents, left and right indent, paragraph spacing before and after | M |
| [Named styles](https://github.com/mvplab-ai/telloffice/issues/5) | Edit Title, Heading 1 to 3, Normal and Quote once and every block using them follows; "update style to match" | M |
| [Find and replace](https://github.com/mvplab-ai/telloffice/issues/6) | Find with match count, replace one or all, match case, whole word; agent equivalent exists (`edit_text`) | S |
| [Suggesting mode](https://github.com/mvplab-ai/telloffice/issues/7) | Agent or person proposes edits that show as insertions and deletions; accept or reject each | L |
| [More of a Word file survives](https://github.com/mvplab-ai/telloffice/issues/8) | Opening a `.docx` also keeps headers and footers, footnotes, tracked changes, text boxes and Word's own comments, which today are dropped or come in as plain paragraphs | M |
| [Font in new table cells](https://github.com/mvplab-ai/telloffice/issues/9) | The empty cells of a new table take the font of the doc | S |
| [Equations](https://github.com/mvplab-ai/telloffice/issues/10) | Write an equation in LaTeX or by instruction; it shows as typeset mathematics and survives a Word file | M |
| [Columns and sections](https://github.com/mvplab-ai/telloffice/issues/11) | Two and three column layouts, and sections with their own page setup | M |
| [Checklists](https://github.com/mvplab-ai/telloffice/issues/12) | A list with boxes that a person or the agent can tick | S |
| [Mail merge](https://github.com/mvplab-ai/telloffice/issues/13) | One doc and one sheet make many letters, labels or emails: a field in the doc takes its value from a column | M |
| [Compare two versions](https://github.com/mvplab-ai/telloffice/issues/14) | Show what changed between two versions of a doc, as insertions and deletions | M |
| [Table of contents, footnotes](https://github.com/mvplab-ai/telloffice/issues/15) | Insert a contents list that updates; footnotes numbered automatically | M |
| [Spelling and word tools](https://github.com/mvplab-ai/telloffice/issues/16) | Browser spellcheck language choice; word, character and reading-time counts for a selection | S |
| [Text appears while the agent writes](https://github.com/mvplab-ai/telloffice/issues/17) | A long first draft streams into the page as it is produced, not after several seconds of nothing | M |
| [Crop a picture and wrap text](https://github.com/mvplab-ai/telloffice/issues/84) | Crop a picture, and let text flow around it on the left or on the right | M |
| [Shapes and text boxes in a doc](https://github.com/mvplab-ai/telloffice/issues/85) | Insert a simple shape, an arrow or a text box; the agent can place one | M |
| [Diagrams from an instruction](https://github.com/mvplab-ai/telloffice/issues/86) | A flowchart, a sequence or an organisation chart made by instruction and drawn in the doc; a new instruction draws it again | M |
| [A chart in a doc from a sheet](https://github.com/mvplab-ai/telloffice/issues/87) | Insert a chart that takes its data from a sheet tab of the same file and follows it | M |
| [Fields that update](https://github.com/mvplab-ai/telloffice/issues/88) | Date, file name, page count and the value of a sheet cell as fields that update | M |
| [Citations and a reference list](https://github.com/mvplab-ai/telloffice/issues/89) | Add sources, cite them, and get a reference list in the style that you select | M |
| [Templates that you save](https://github.com/mvplab-ai/telloffice/issues/90) | Save a doc as a template for the server; it shows on Home | S |
| [Fold and move sections in the outline](https://github.com/mvplab-ai/telloffice/issues/91) | Fold a heading, and drag a heading in the outline to move its section | S |
| [PDF made by the server](https://github.com/mvplab-ai/telloffice/issues/92) | A PDF with the same pages as the screen, made by the server with no print dialog | M |
| [OpenDocument and EPUB files](https://github.com/mvplab-ai/telloffice/issues/93) | Open `.odt`; download a doc as `.odt` and `.epub` | M |
| [Translate a doc](https://github.com/mvplab-ai/telloffice/issues/94) | "Translate into German": the agent makes a translated tab and keeps the layout | S |
| [Read a doc aloud](https://github.com/mvplab-ai/telloffice/issues/95) | A voice model that you connect reads a doc or a selection aloud | S |
| [Focus mode and reading mode](https://github.com/mvplab-ai/telloffice/issues/96) | A mode with no toolbars for writing, and a mode for reading | S |
| [Fields to fill in and a signature line](https://github.com/mvplab-ai/telloffice/issues/97) | Fields that a person fills in and a signature line in a doc, kept in the PDF download | L |

## Next: Sheets

| Issue | Done when | Size |
|---|---|---|
| [Filter views](https://github.com/mvplab-ai/telloffice/issues/18) | Saved filters a person can switch between, and one filter per person so two people can filter differently (one shared filter per sheet is built) | M |
| [Charts in Excel files](https://github.com/mvplab-ai/telloffice/issues/19) | A downloaded `.xlsx` carries the sheet's charts, and an opened one brings its charts in | L |
| [Charts follow the grid](https://github.com/mvplab-ai/telloffice/issues/20) | A chart moves when a row or column before it is resized by hand, as it already does when one is inserted | S |
| [Filter button on right-aligned headers](https://github.com/mvplab-ai/telloffice/issues/21) | The filter button no longer sits on top of a right-aligned header's text | S |
| [Merged cells across a frozen edge](https://github.com/mvplab-ai/telloffice/issues/22) | A merged cell that crosses the frozen line draws as one cell in both panes | S |
| [Data validation and dropdowns](https://github.com/mvplab-ai/telloffice/issues/23) | A cell accepts a list, number range or date range; shows a dropdown | M |
| [Sparklines and data bars](https://github.com/mvplab-ai/telloffice/issues/24) | A small chart in a cell, and bars and icon sets in conditional formatting | M |
| [Data from a file or an address](https://github.com/mvplab-ai/telloffice/issues/25) | A sheet that reads a CSV file or a web address again when you ask, and keeps the formulas beside it | M |
| [Goal seek](https://github.com/mvplab-ai/telloffice/issues/26) | "What price gives a profit of 10,000?": the agent or a dialog finds the input that gives a result | S |
| [Locked ranges](https://github.com/mvplab-ai/telloffice/issues/27) | Cells that the agent and people cannot change until someone unlocks them | S |
| [Named ranges and tables](https://github.com/mvplab-ai/telloffice/issues/28) | Name a range and use it in formulas; structured tables with banded rows and a totals row | M |
| [Pivot tables](https://github.com/mvplab-ai/telloffice/issues/29) | Summarise a range by rows, columns and values | L |
| [More functions](https://github.com/mvplab-ai/telloffice/issues/30) | Dynamic arrays (FILTER, SORT, UNIQUE), LET and LAMBDA, more finance and statistics functions | M |
| [Find and replace across sheets](https://github.com/mvplab-ai/telloffice/issues/31) | As in Docs, with "in formulas" as an option | S |
| [Print and PDF for sheets](https://github.com/mvplab-ai/telloffice/issues/32) | Print area, fit to width, repeated header rows, page breaks | M |
| [Large sheets](https://github.com/mvplab-ai/telloffice/issues/33) | 100,000 rows scroll and recalculate without a pause; recalculation moves off the main thread | L |
| [Line breaks and input methods in a cell](https://github.com/mvplab-ai/telloffice/issues/34) | Alt+Enter starts a new line in a cell; typing with a Chinese, Japanese or Korean input method never drops a character | S |
| [Toolbar on narrow screens](https://github.com/mvplab-ai/telloffice/issues/35) | The sheet toolbar folds its last groups into a "More" button, as the doc toolbar does, where today it scrolls sideways | S |
| [Links and notes in cells](https://github.com/mvplab-ai/telloffice/issues/98) | A link in a cell, and a short note that shows when the pointer is on the cell | S |
| [Pictures in a sheet](https://github.com/mvplab-ai/telloffice/issues/99) | Put a picture in a cell, or let it float above the grid | M |
| [Tick boxes in cells](https://github.com/mvplab-ai/telloffice/issues/100) | A cell that is a tick box; formulas read it as TRUE or FALSE | S |
| [Custom number formats](https://github.com/mvplab-ai/telloffice/issues/101) | Format codes that you write, more currencies, and date formats for each region | M |
| [Region settings for a file](https://github.com/mvplab-ai/telloffice/issues/102) | A file has a region that sets the separators, the date order and the first day of the week | M |
| [Group rows and columns](https://github.com/mvplab-ai/telloffice/issues/103) | Group rows or columns and fold the group | M |
| [Formula tools](https://github.com/mvplab-ai/telloffice/issues/104) | Show all formulas, show the cells that a formula reads, and list all errors in a sheet | M |
| [Scenarios](https://github.com/mvplab-ai/telloffice/issues/105) | Named sets of input values that you switch between ("best case", "worst case") | M |
| [More chart types](https://github.com/mvplab-ai/telloffice/issues/106) | Combined charts, a second axis, histogram, waterfall, funnel, radar and treemap | M |
| [Chart settings by hand](https://github.com/mvplab-ai/telloffice/issues/107) | Titles, axes, colours, labels and the legend in a side panel | M |
| [Trend lines and forecasts](https://github.com/mvplab-ai/telloffice/issues/108) | A trend line on a chart, and forecast functions; the agent tells you the method that it used | M |
| [Clean data by instruction](https://github.com/mvplab-ai/telloffice/issues/109) | "Correct the dates and remove the duplicates": the agent shows what it will change before it changes it | M |
| [Explain a formula](https://github.com/mvplab-ai/telloffice/issues/110) | Select a cell and get the formula in words, with its inputs | S |
| [Paste special](https://github.com/mvplab-ai/telloffice/issues/111) | Paste only values, only formats, or rows as columns | S |
| [OpenDocument and TSV files](https://github.com/mvplab-ai/telloffice/issues/112) | Open and download `.ods` and `.tsv` | S |

## Next: the agent

| Issue | Done when | Size |
|---|---|---|
| [Sign-ins checked for real](https://github.com/mvplab-ai/telloffice/issues/36) | A real ChatGPT plan, a real OpenRouter account and a real Copilot subscription each connect and complete an agent run, and the result is recorded in the documentation | S |
| [An account per person](https://github.com/mvplab-ai/telloffice/issues/37) | On a shared server each person connects their own plan, where today everyone uses the one connected on Models (needs sign-in to TellOffice itself) | L |
| [Copilot in the Docker image](https://github.com/mvplab-ai/telloffice/issues/38) | An image variant with the Copilot add-on installed, and a way to sign in to GitHub inside it | M |
| [Text appears while a plan model writes](https://github.com/mvplab-ai/telloffice/issues/39) | Replies from a ChatGPT plan and from Copilot arrive in parts, as they do from a key | S |
| [Checked with more providers](https://github.com/mvplab-ai/telloffice/issues/40) | The model check passes with Claude, OpenAI and Gemini keys, and the result is recorded in the documentation | S |
| [The agent asks before it guesses](https://github.com/mvplab-ai/telloffice/issues/41) | When an instruction is ambiguous the agent can ask one short question in the activity list | M |
| [Work across tabs](https://github.com/mvplab-ai/telloffice/issues/42) | "Turn this doc into a sheet": the agent reads one tab and writes another in the same run (reading is built; writing a second tab is not) | M |
| [Attach a file to an instruction](https://github.com/mvplab-ai/telloffice/issues/43) | Give the agent a PDF, CSV or image to work from | M |
| [Version history](https://github.com/mvplab-ai/telloffice/issues/44) | Browse and restore any earlier version, with the agent's runs named in the list | M |
| [Saved instructions](https://github.com/mvplab-ai/telloffice/issues/45) | Save an instruction with a name and run it again on new data ("the Monday report"), from a list in the file | M |
| [Scheduled instructions](https://github.com/mvplab-ai/telloffice/issues/46) | A saved instruction runs at a set time and leaves its result as a run that you can keep or undo | M |
| [The agent reviews](https://github.com/mvplab-ai/telloffice/issues/47) | "Review this": the agent leaves comments on the parts it would change and changes nothing | S |
| [The agent reads a web page](https://github.com/mvplab-ai/telloffice/issues/48) | Give the agent an address in an instruction; it reads that page and uses it. It opens only addresses that the person gave | M |
| [Pictures made by a model](https://github.com/mvplab-ai/telloffice/issues/49) | "Add a picture of ...": the agent asks an image model and puts the result in the file | M |
| [Speak an instruction](https://github.com/mvplab-ai/telloffice/issues/50) | Hold a key and speak; the words go in the instruction box | S |
| [Cost of a run](https://github.com/mvplab-ai/telloffice/issues/51) | Each run shows the tokens it used, and the cost where the provider gives a price | S |
| [Custom instructions](https://github.com/mvplab-ai/telloffice/issues/53) | A per-server and per-file note the agent always reads (house style, terminology) | S |
| [A plan before a long run](https://github.com/mvplab-ai/telloffice/issues/113) | For a large instruction the agent shows a short plan; you approve it or change it | M |
| [A draft before the changes apply](https://github.com/mvplab-ai/telloffice/issues/114) | The changes of a run show as a draft that you apply or discard | L |
| [Notes that the agent keeps for a file](https://github.com/mvplab-ai/telloffice/issues/115) | The agent keeps notes for a file (decisions, names, style) and reads them in later runs; you can read and edit the notes | M |
| [Skills for the agent](https://github.com/mvplab-ai/telloffice/issues/116) | A named set of instructions and examples that the agent loads when a task needs it ("our proposal format") | M |
| [Tools from MCP servers](https://github.com/mvplab-ai/telloffice/issues/117) | The agent can use the tools of MCP servers that you add (a database, a search engine, a customer list), with a permission step for each server | L |
| [Research with sources](https://github.com/mvplab-ai/telloffice/issues/118) | The agent searches the web through a search provider that you connect, and cites each source in the doc | L |
| [Runs in more than one tab at the same time](https://github.com/mvplab-ai/telloffice/issues/120) | Two tabs of one file can each have a run in progress | M |
| [Batch runs](https://github.com/mvplab-ai/telloffice/issues/123) | One saved instruction runs on many files or many rows, and gives a list of results | M |
| [Runs that continue in the background](https://github.com/mvplab-ai/telloffice/issues/125) | A long run continues when you close the browser; you get a notice when it needs you | M |
| [A small model and a large model](https://github.com/mvplab-ai/telloffice/issues/128) | A small model does simple edits and a large model does long tasks, selected by a rule or by you | M |
| [A second model when the first fails](https://github.com/mvplab-ai/telloffice/issues/130) | When a model fails or is at its limit, the run continues on a second model that you named | S |
| [Limits for a run](https://github.com/mvplab-ai/telloffice/issues/132) | A limit on the steps, the time and the tokens of a run and of a day | S |
| [A public test set for the agent](https://github.com/mvplab-ai/telloffice/issues/135) | A public set of instructions with expected results that runs against a model on request, with a score page | M |
| [Protection against instructions in content](https://github.com/mvplab-ai/telloffice/issues/137) | Text in a file or on a web page cannot give instructions to the agent; a test set of attacks proves it | M |
| [The agent looks at the result](https://github.com/mvplab-ai/telloffice/issues/139) | The agent gets a picture of the page or the chart and corrects its own layout | M |
| [Download the record of a run](https://github.com/mvplab-ai/telloffice/issues/142) | The instruction, each tool call and each result of a run as one file | S |
| [Undo a kept run later](https://github.com/mvplab-ai/telloffice/issues/144) | Undo a run after Keep when no later edit changed the same parts | M |

Subscriptions are connected only where the provider allows it. ChatGPT, OpenRouter and GitHub Copilot each publish a way for an app like this one to do so, and those are the three that are built. DeepSeek and Kimi sell API access only, so they are a key. Anthropic does not permit third-party apps to offer Claude.ai login or to route requests through Free, Pro or Max plans, so Claude stays an API key. Proxies that turn a subscription login into an API are not bundled or documented here.

## Later: more models

More ways to connect a model. The rule does not change: TellOffice connects a subscription only where the provider permits an app like this one to do so. A row that says "Waits for the provider" does not start until the provider permits it. TellOffice does not use a different app's sign-in, and it does not use a proxy that changes a subscription login into an API.

| Issue | Done when | Size |
|---|---|---|
| [Sign in with Hugging Face](https://github.com/mvplab-ai/telloffice/issues/261) | Connect a Hugging Face account through the sign-in that Hugging Face publishes for apps; the agent runs on open models, and the cost goes to that account | M |
| [Buttons for more key providers](https://github.com/mvplab-ai/telloffice/issues/262) | Gemini, xAI, Fireworks, z.ai, MiniMax, Qwen Cloud, NVIDIA, Ollama Cloud and LM Studio each have a button with the server address already set, and each passes the model check | S |
| [Models from AWS Bedrock](https://github.com/mvplab-ai/telloffice/issues/263) | A company connects a model through its AWS account, with the usual AWS credentials | M |
| [Models from Google Vertex AI](https://github.com/mvplab-ai/telloffice/issues/264) | A company connects a model through its Google Cloud project, with a service account | M |
| [Models from Azure AI Foundry](https://github.com/mvplab-ai/telloffice/issues/265) | A company connects a model through its Azure address and key | M |
| [Sign in with a Grok plan](https://github.com/mvplab-ai/telloffice/issues/266) | xAI permits TellOffice to use its sign-in for SuperGrok and X Premium plans, and a run completes on such a plan. Waits for the provider | M |
| [Sign in with a Google AI plan](https://github.com/mvplab-ai/telloffice/issues/267) | Google lists TellOffice as an eligible app for Google AI plans, and a run completes on such a plan. Waits for the provider | M |
| [Sign in with Nous Portal](https://github.com/mvplab-ai/telloffice/issues/268) | Nous Research gives other apps a way to use a Nous Portal subscription, and a run completes on one. Waits for the provider | M |
| [Sign in with MiniMax](https://github.com/mvplab-ai/telloffice/issues/269) | MiniMax confirms that other apps can use its sign-in, and a run completes on a MiniMax account. Waits for the provider | S |
| [Sign in with a Claude plan](https://github.com/mvplab-ai/telloffice/issues/270) | Anthropic publishes a way for other apps to use a Claude plan, and a run completes on such a plan. Until then Claude stays an API key. Waits for the provider | M |

## Later: built for agents

TellOffice has an agent inside it. It must also be the office suite that other agents use. A coding agent, a chat assistant or an agent of your company can open a file, do work in it and give it back, with the same tools, the same Keep and Undo, and limits that you set. The MCP server is the first step, and it is built: see "Built after release 0.2.0".

| Issue | Done when | Size |
|---|---|---|
| [An identity for each agent](https://github.com/mvplab-ai/telloffice/issues/119) | Each agent that connects has a name, a key and a colour; the Activity list and the comments show which agent did what | M |
| [Permissions for an agent](https://github.com/mvplab-ai/telloffice/issues/121) | For each agent you set the files that it can open, the tools that it can use, and the changes that need your approval first | M |
| [Approval steps](https://github.com/mvplab-ai/telloffice/issues/122) | A tool call that deletes, sends or publishes waits for a person; the request shows in the app and in a notice | M |
| [A team of agents in one file](https://github.com/mvplab-ai/telloffice/issues/124) | A writer, a checker of facts and an editor work in one file, in turn or at the same time; each agent shows as a participant | L |
| [Decisions that wait for you](https://github.com/mvplab-ai/telloffice/issues/126) | One list of all the questions and approvals from agents, across all files; your answer continues the run | M |
| [Long tasks with checkpoints](https://github.com/mvplab-ai/telloffice/issues/127) | A task of some hours has a plan with steps; each step is a checkpoint that you can go back to, and the task continues after the server starts again | L |
| [Runs with no browser](https://github.com/mvplab-ai/telloffice/issues/129) | Start a run, wait for it and get the file through the API or the command line | M |
| [Results with a fixed structure](https://github.com/mvplab-ai/telloffice/issues/131) | A run can return JSON that agrees with a schema that you give, for use by other software | S |
| [A sandbox for code](https://github.com/mvplab-ai/telloffice/issues/133) | The agent can run Python for analysis in a sandbox with no network; the code and its result stay in the record of the run | L |
| [The agent-to-agent protocol](https://github.com/mvplab-ai/telloffice/issues/134) | TellOffice answers the A2A protocol, so an agent on a different system can give it a task and get the file | M |
| [Plug-ins for coding agents](https://github.com/mvplab-ai/telloffice/issues/136) | A plug-in for Claude Code, Codex and Cursor that makes and edits TellOffice files from a coding session | M |
| [Files that agents can read](https://github.com/mvplab-ai/telloffice/issues/138) | Each file has a text form (Markdown, CSV, JSON) at a stable address, and the documentation has an `llms.txt` file | S |
| [Events for agents](https://github.com/mvplab-ai/telloffice/issues/140) | An agent can wait for a change in a file or for a new comment, and then act | M |
| [A record of each agent action](https://github.com/mvplab-ai/telloffice/issues/141) | Each tool call of each agent is in a record that cannot be changed later | M |

## Later: more formats

Each row in this table is a full format. The sections after this one divide Motion, Whiteboard, Design, Forms and Data into parts. Slides is built, and its section lists what it does not have yet.

The plug-in contract is built (`packages/kernel/src/kit.ts` for the server side, `apps/web/src/views.tsx` for the browser side), so each of these is a new package and a new folder, with no change to the rest.

| Issue | Done when | Size |
|---|---|---|
| [Whiteboard](https://github.com/mvplab-ai/telloffice/issues/55) | Infinite canvas with notes, shapes, text, frames, connectors and pen; auto-layout (flow, tree, mind map, grid) so the agent never needs coordinates | L |
| [Design](https://github.com/mvplab-ai/telloffice/issues/56) | Single-page visual layouts (posters, social images, one-pagers) on the same canvas engine as Slides | L |
| [Data](https://github.com/mvplab-ai/telloffice/issues/57) | Load a CSV or connect a database, ask questions in words, get tables and charts; a dashboard page | L |
| [Motion](https://github.com/mvplab-ai/telloffice/issues/58) | Short animated videos made by instruction: scenes on a timeline, animated text, shapes, charts and pictures, a sound track, a preview in the browser, download as MP4 and GIF; agent tools to add, time and restyle scenes | L |
| [Forms](https://github.com/mvplab-ai/telloffice/issues/59) | A form that people fill in from a link; the answers arrive as rows in a sheet of the same file | M |
| [PDF](https://github.com/mvplab-ai/telloffice/issues/60) | Open a PDF to read, comment and fill; the agent answers questions about it and takes text and tables out of it into a doc or a sheet | L |

## Later: Slides

Slides is built: see "Built after release 0.2.0". The rows below are the parts that it does not have yet.

| Issue | Done when | Size |
|---|---|---|
| [Slides: present mode](https://github.com/mvplab-ai/telloffice/issues/156) | Steps in a slide: its parts show one after the other. Present mode with a fade between slides is built | S |
| [Slides: charts and tables from a sheet](https://github.com/mvplab-ai/telloffice/issues/159) | A chart or a table on a slide takes its data from a sheet tab and follows it | M |
| [Slides: PowerPoint files in and out](https://github.com/mvplab-ai/telloffice/issues/162) | Open a `.pptx` file with the text, the pictures and the notes. The download is built | L |
| [Slides: a deck from a doc](https://github.com/mvplab-ai/telloffice/issues/163) | "Make a deck from this doc": the agent reads a doc tab and builds the slides. The agent can read the other tabs of a file; this is not tested with a real model | S |
| [Slides: PDF and pictures](https://github.com/mvplab-ai/telloffice/issues/164) | Download one picture for each slide. A PDF through the print window of the browser is built | S |

These limits are not rows yet. A part cannot turn, and parts cannot be in a group. A line goes only from the top left to the bottom right of its box. A deck has one master: you cannot make your own layout or theme. The fonts are not in the PowerPoint file.

## Later: Motion, the video format

Motion makes videos by instruction. You tell the agent what the video must say, and the agent writes the script, builds the scenes and sets the timing. A person can change each part on a timeline. The rows below divide Motion into parts.

| Issue | Done when | Size |
|---|---|---|
| [Motion: scenes on a timeline](https://github.com/mvplab-ai/telloffice/issues/166) | A video is a list of scenes, each with a length; a scene holds layers (text, picture, shape, clip), stored as one shared document | L |
| [Motion: tools for the agent](https://github.com/mvplab-ai/telloffice/issues/167) | The agent adds scenes, sets the timing and animates layers through tools; one run is one step that you undo | L |
| [Motion: a video from one instruction](https://github.com/mvplab-ai/telloffice/issues/168) | "A 30-second launch video for this product": the agent writes the script, builds the scenes and sets the timing | L |
| [Motion: animation presets](https://github.com/mvplab-ai/telloffice/issues/169) | Enter, exit and emphasis animations with easing; text can animate by letter, by word or by line | M |
| [Motion: keyframes by hand](https://github.com/mvplab-ai/telloffice/issues/170) | A timeline with tracks where a person moves and trims layers, and sets keyframes for position, size, rotation and opacity | L |
| [Motion: preview in the browser](https://github.com/mvplab-ai/telloffice/issues/171) | Play, pause and move through the video at the full frame rate; the frame at a given time is always the same | M |
| [Motion: render to a video file](https://github.com/mvplab-ai/telloffice/issues/172) | The server renders MP4, WebM and GIF at 1080p, in wide, square and vertical frames, and shows the progress | L |
| [Motion: narration by a voice model](https://github.com/mvplab-ai/telloffice/issues/173) | The agent writes the narration, a voice model that you connect speaks it, and the scene lengths follow the words | M |
| [Motion: captions](https://github.com/mvplab-ai/telloffice/issues/174) | Captions made from the narration, timed by word, with styles; download them as `.srt` | M |
| [Motion: music and sound](https://github.com/mvplab-ai/telloffice/issues/175) | An audio track with volume and fades that goes quiet below the narration; your own files, or a music model that you connect | M |
| [Motion: your clips and pictures](https://github.com/mvplab-ai/telloffice/issues/176) | Bring video clips, pictures and screen recordings; trim them, crop them and put them in a scene | M |
| [Motion: clips made by a video model](https://github.com/mvplab-ai/telloffice/issues/177) | "Add a shot of a city at night": the agent asks a video model that you connect and puts the clip in the scene | M |
| [Motion: animated charts from a sheet](https://github.com/mvplab-ai/telloffice/issues/178) | A chart from a sheet tab that draws itself, counts up and moves between two states | M |
| [Motion: a video from a doc or a deck](https://github.com/mvplab-ai/telloffice/issues/179) | "Make a 60-second explainer from this doc": the agent reads a different tab and builds the video | M |
| [Motion: record the screen and the camera](https://github.com/mvplab-ai/telloffice/issues/180) | Record a screen, a window or the camera in the browser, and put the recording on the timeline | M |
| [Motion: edit a clip by its words](https://github.com/mvplab-ai/telloffice/issues/181) | The words of a clip show as text; remove words from the text to cut the clip | L |
| [Motion: brand kit](https://github.com/mvplab-ai/telloffice/issues/182) | The logo, the colours and the fonts set one time; each new video follows them | S |
| [Motion: templates](https://github.com/mvplab-ai/telloffice/issues/183) | Ten original video templates, for example launch, explainer, change list, quote and data story | M |
| [Motion: a version for each platform](https://github.com/mvplab-ai/telloffice/issues/184) | One video becomes wide, square and vertical versions, with the layout corrected for each | M |

## Later: Whiteboard and Design

Whiteboard and Design share one canvas engine. Slides and Motion use the same engine for a page.

| Issue | Done when | Size |
|---|---|---|
| [Canvas engine](https://github.com/mvplab-ai/telloffice/issues/185) | An infinite canvas with pan, zoom, selection, groups and layers, shared by Whiteboard and Design | L |
| [Whiteboard: notes, shapes and connectors](https://github.com/mvplab-ai/telloffice/issues/186) | Sticky notes, shapes, text, frames, and connectors that stay attached when you move a shape | L |
| [Whiteboard: automatic layout](https://github.com/mvplab-ai/telloffice/issues/187) | The agent arranges a board as a flow, a tree, a grid or a timeline | M |
| [Whiteboard: diagrams by instruction](https://github.com/mvplab-ai/telloffice/issues/188) | "Draw the sign-up flow": the agent makes the diagram and you move the parts | M |
| [Whiteboard: pen](https://github.com/mvplab-ai/telloffice/issues/189) | Draw by hand; a rough shape can become a clean shape | M |
| [Whiteboard: votes and a timer](https://github.com/mvplab-ai/telloffice/issues/190) | Dots for votes and a timer for a workshop | S |
| [Design: pages and sizes](https://github.com/mvplab-ai/telloffice/issues/191) | A page with a set size (poster, social picture, one page) and guides that objects snap to | M |
| [Design: layout by instruction](https://github.com/mvplab-ai/telloffice/issues/192) | "A poster for the spring sale": the agent puts the text and the pictures on a grid | L |
| [Design: download](https://github.com/mvplab-ai/telloffice/issues/193) | Download as PNG, JPG, SVG and PDF, with a transparent background on request | S |
| [Design: other sizes from one design](https://github.com/mvplab-ai/telloffice/issues/194) | One design becomes other sizes, with the layout corrected for each | M |

## Later: Data

Data answers questions about files and databases that are too large for a sheet.

| Issue | Done when | Size |
|---|---|---|
| [Data: load a large file](https://github.com/mvplab-ai/telloffice/issues/195) | Load a CSV or Parquet file of a million rows and see it as a table | L |
| [Data: connect a database](https://github.com/mvplab-ai/telloffice/issues/196) | A read-only connection to Postgres, MySQL and SQLite, with the credentials stored in encrypted form | L |
| [Data: ask in words](https://github.com/mvplab-ai/telloffice/issues/197) | "Sales by month for 2026": the agent writes the query, shows it, and gives a table and a chart | L |
| [Data: dashboards](https://github.com/mvplab-ai/telloffice/issues/198) | A page of charts and numbers that reads the data again on request | L |
| [Data: send a result to a sheet or a doc](https://github.com/mvplab-ai/telloffice/issues/199) | The result of a query becomes a sheet tab, or a chart in a doc, that can read the data again | M |
| [Data: notebooks](https://github.com/mvplab-ai/telloffice/issues/200) | Cells of text, queries and charts in order, written by you or by the agent | L |

## Later: Forms

Forms is a product in which you do not build the form. You explain what you want to know, for example "a sign-up form for the June workshop, ask for diet needs, at most 40 people", and the agent makes the form. To change it, you explain again: "make the phone number optional and add a question about parking". The answers arrive as rows in a sheet of the same file, so the agent can count them, chart them and write about them. You can also change each question by hand. The rows below divide Forms into parts.

| Issue | Done when | Size |
|---|---|---|
| [Forms: a form from one instruction](https://github.com/mvplab-ai/telloffice/issues/272) | "A sign-up form for the June workshop": the agent writes the questions, sets the types and marks the required ones | M |
| [Forms: change a form by instruction](https://github.com/mvplab-ai/telloffice/issues/292) | "Make the phone number optional and add a question about parking": the agent changes the form; answers that already arrived stay in their columns | M |
| [Forms: the agent improves a form](https://github.com/mvplab-ai/telloffice/issues/293) | The agent reads where people stop or give unclear answers, and proposes changes to the questions; you keep or undo each one | M |
| [Forms: questions and the form page](https://github.com/mvplab-ai/telloffice/issues/271) | A form is a list of questions (short text, long text, one choice, several choices, dropdown, number, date, rating, scale), stored as one shared document, with agent tools to add, change and order them | L |
| [Forms: answers go to a sheet](https://github.com/mvplab-ai/telloffice/issues/273) | Each answer is a new row in a sheet tab of the same file, as it arrives, with one column for each question | M |
| [Forms: required answers and checks](https://github.com/mvplab-ai/telloffice/issues/274) | Required questions, and checks for email, number range, length and a pattern, with a clear message for each | S |
| [Forms: sections and logic](https://github.com/mvplab-ai/telloffice/issues/275) | Divide a form into pages, and show or skip a question by the answer to an earlier one | M |
| [Forms: share a link](https://github.com/mvplab-ai/telloffice/issues/276) | A public link that needs no sign-in, an embed code for a website, and a setting that closes the form at a date or after a number of answers | M |
| [Forms: file upload](https://github.com/mvplab-ai/telloffice/issues/277) | A person can attach a file to an answer; the server keeps it, with a limit on size and type | M |
| [Forms: look of a form](https://github.com/mvplab-ai/telloffice/issues/278) | A form follows the theme of the file or the brand kit, with original layouts only | S |
| [Forms: protection against spam](https://github.com/mvplab-ai/telloffice/issues/279) | Limits for each address and a hidden trap field; a self-hosted challenge is an option; no third-party tracking by default | S |
| [Forms: notices for new answers](https://github.com/mvplab-ai/telloffice/issues/280) | An email or a webhook when an answer arrives, with the answer in it | S |
| [Forms: summary of answers](https://github.com/mvplab-ai/telloffice/issues/281) | A chart for each question, and on request the agent writes a summary of the text answers in a doc tab | M |
| [Forms: quizzes](https://github.com/mvplab-ai/telloffice/issues/282) | Correct answers, points and feedback for each question, and a score for each person | M |
| [Forms: fill a form by conversation](https://github.com/mvplab-ai/telloffice/issues/283) | The agent asks the questions one at a time in a chat and stores the answers in the same sheet as the form does | M |
| [Forms: a form from a paper or a screenshot](https://github.com/mvplab-ai/telloffice/issues/284) | Give a PDF, a photo of a paper form or a screenshot; the agent makes the same questions as a form | M |
| [Forms: forms that agents can fill](https://github.com/mvplab-ai/telloffice/issues/285) | Each form has a schema at a stable address, so that an agent can fill it through the API or MCP; agent answers are marked as such | S |
| [Forms: prefilled links and hidden fields](https://github.com/mvplab-ai/telloffice/issues/286) | A link can fill some answers before the person opens the form, and hidden fields record where the person came from | S |
| [Forms: one form in more languages](https://github.com/mvplab-ai/telloffice/issues/287) | The agent translates a form; each person sees the language of their browser, and all answers go to one sheet | S |
| [Forms: accessibility](https://github.com/mvplab-ai/telloffice/issues/288) | A form works with a keyboard and a screen reader, passes a contrast check, and fits a phone screen | S |
| [Forms: privacy for the people who answer](https://github.com/mvplab-ai/telloffice/issues/289) | The answers stay on the server; an owner can delete one answer or all answers, and set how long answers are kept | S |
| [Forms: payments](https://github.com/mvplab-ai/telloffice/issues/290) | The owner connects a payment provider, and a person pays a set amount when they send the form | L |

## Later: beyond other office suites

The other sections make TellOffice as complete as the office suites that people know. The rows in this section are things that those suites do not do. They are possible because the agent edits the live file, each run is a step that you can undo, all formats are tabs of one file, and you select the model.

| Issue | Done when | Size |
|---|---|---|
| [Numbers that stay true in each format](https://github.com/mvplab-ai/telloffice/issues/143) | A number in a doc, a deck or a video comes from a sheet cell; when the cell changes, the number changes, and the agent proposes new words for the sentence around it | L |
| [A source for each statement](https://github.com/mvplab-ai/telloffice/issues/145) | Each number and statement that the agent writes has a link to the cell, the file or the web page that it came from; a check lists the statements with no source | L |
| [Rules that a file must always meet](https://github.com/mvplab-ai/telloffice/issues/146) | You write rules in words ("the total is the sum of the parts", "the doc is not longer than two pages"); TellOffice checks them after each run and each edit, and shows the rule that fails | M |
| [Check this file](https://github.com/mvplab-ai/telloffice/issues/148) | The agent examines a file and lists the problems: formulas that do not follow the pattern, totals that are incorrect, numbers in the doc that are different from the sheet, old dates and broken links | M |
| [One instruction on more than one model](https://github.com/mvplab-ai/telloffice/issues/150) | The same instruction runs on two or three models side by side; you keep the result that is best | M |
| [Two versions of a file side by side](https://github.com/mvplab-ai/telloffice/issues/151) | Try an instruction two ways on two branches of a file, compare them, and keep one | L |
| [All formats from one brief](https://github.com/mvplab-ai/telloffice/issues/153) | "Make the launch kit from this brief": a doc, a budget sheet, a deck and a video from one instruction, with the numbers linked | L |
| [See what a run sent to the model](https://github.com/mvplab-ai/telloffice/issues/155) | Each run lists the content that went to the model and the provider that got it; a local-only switch refuses each model that is not on your computer | M |
| [A panel of reviewers](https://github.com/mvplab-ai/telloffice/issues/157) | "Review this as a lawyer, as a finance lead and as a new customer": each reviewer leaves comments, and no reviewer changes the file | M |
| [Replay how a file was made](https://github.com/mvplab-ai/telloffice/issues/158) | Play the runs of a file in order, and start a new file from a point in that history | M |
| [Do the same to a different file](https://github.com/mvplab-ai/telloffice/issues/160) | The runs that made one file become a recipe that you apply to new data | M |
| [An accessibility check with corrections](https://github.com/mvplab-ai/telloffice/issues/161) | The agent adds descriptions to pictures, checks the reading order and the contrast, and gives the reading level of the text | M |

## Later: working together

| Issue | Done when | Size |
|---|---|---|
| [Share links](https://github.com/mvplab-ai/telloffice/issues/62) | A link to one file with view, comment or edit access; the visitor types a name, no account | M |
| [Live cursors and names](https://github.com/mvplab-ai/telloffice/issues/63) | See who else is in a file and where; the agent appears as a participant | M |
| [Sign-in with your own identity provider](https://github.com/mvplab-ai/telloffice/issues/64) | OpenID Connect for teams that want named accounts; no email-and-password accounts in TellOffice itself | M |
| [Comments addressed to a teammate](https://github.com/mvplab-ai/telloffice/issues/65) | Mention a person in a comment; a list of what is waiting for you | M |
| [Roles in a file](https://github.com/mvplab-ai/telloffice/issues/201) | Owner, editor, commenter and viewer for each file | M |
| [Workspaces and folders](https://github.com/mvplab-ai/telloffice/issues/202) | Files in folders, and a workspace for a team with its own models | L |
| [Search across files](https://github.com/mvplab-ai/telloffice/issues/203) | Find a word or a meaning in all the files that you can open | M |
| [Activity of a file](https://github.com/mvplab-ai/telloffice/issues/204) | A list of who changed what and when, for people and for the agent | M |
| [Notices](https://github.com/mvplab-ai/telloffice/issues/205) | A notice in the app and by email when a person mentions you or a run needs a decision | M |
| [A comment as a task](https://github.com/mvplab-ai/telloffice/issues/206) | A comment with an owner and a date, and a list of the open tasks | M |
| [Approvals](https://github.com/mvplab-ai/telloffice/issues/207) | Ask a person to approve a file; an approved file is locked | M |
| [Publish to the web](https://github.com/mvplab-ai/telloffice/issues/208) | A public page of a doc, a sheet or a deck that people can read at a link | M |
| [Embed a file in a website](https://github.com/mvplab-ai/telloffice/issues/209) | A live doc, sheet or chart in a different website through an embed code | M |
| [Work with no connection](https://github.com/mvplab-ai/telloffice/issues/210) | Edit with no connection; the changes join the file when the connection comes back | L |

## Later: running it

| Issue | Done when | Size |
|---|---|---|
| [One-line install](https://github.com/mvplab-ai/telloffice/issues/67) | `npx telloffice` starts it with no clone and no build | S |
| [Backups](https://github.com/mvplab-ai/telloffice/issues/68) | A documented way to copy the data folder while the server runs, and to restore it | S |
| [Translations](https://github.com/mvplab-ai/telloffice/issues/69) | The interface text can be translated; a second language ships | M |
| [Accessibility pass](https://github.com/mvplab-ai/telloffice/issues/70) | Keyboard reach and screen-reader names checked across both editors; issues fixed | M |
| [Health and metrics](https://github.com/mvplab-ai/telloffice/issues/211) | An address that reports the health of the server, and metrics in the Prometheus format | S |
| [Logs with a structure](https://github.com/mvplab-ai/telloffice/issues/212) | JSON logs with a request id, and a setting for the log level | S |
| [Postgres as the database](https://github.com/mvplab-ai/telloffice/issues/213) | An option to keep the data in Postgres for large teams | L |
| [Files in object storage](https://github.com/mvplab-ai/telloffice/issues/214) | Pictures and video files in storage that is compatible with S3 | M |
| [More than one server process](https://github.com/mvplab-ai/telloffice/issues/215) | Several processes share the live documents, for more users and no single point of failure | L |
| [Backups on a schedule](https://github.com/mvplab-ai/telloffice/issues/216) | The server makes a backup at a set time and keeps a set number of backups | S |
| [Admin screen](https://github.com/mvplab-ai/telloffice/issues/217) | One screen for the models, the people, the storage and the settings | M |
| [Model limits for each person](https://github.com/mvplab-ai/telloffice/issues/218) | A limit on model use for each person on a shared server | M |
| [Compose file and Helm chart](https://github.com/mvplab-ai/telloffice/issues/219) | A Compose file and a Helm chart that CI tests | M |
| [Notice of a new version](https://github.com/mvplab-ai/telloffice/issues/220) | The app tells an admin when a new version exists; the check sends no data about your server | S |
| [Move a full server](https://github.com/mvplab-ai/telloffice/issues/221) | All files and settings of one server in one archive that a different server can load | M |

## Later: the product

| Issue | Done when | Size |
|---|---|---|
| [Hosted TellOffice](https://github.com/mvplab-ai/telloffice/issues/71) | A hosted service at telloffice.com for people who do not want to run a server: sign up, bring a model or use one included, files private to an account. The self-hosted version stays free and complete | L |
| [Desktop app](https://github.com/mvplab-ai/telloffice/issues/72) | A Mac, Windows and Linux app that starts the server and opens a window, with files on the computer | M |
| [Phone and tablet](https://github.com/mvplab-ai/telloffice/issues/73) | Read, comment and instruct from a small screen; the editors fit a width of 390 pixels | M |
| [A stable API](https://github.com/mvplab-ai/telloffice/issues/74) | The HTTP routes get a version and a written promise, with tokens for scripts | M |
| [Plug-ins](https://github.com/mvplab-ai/telloffice/issues/75) | A format or a set of agent tools that is installed as a package, with no change to the TellOffice code | L |
| [Bring files from a drive](https://github.com/mvplab-ai/telloffice/issues/76) | Open a file from Google Drive, OneDrive or Dropbox, and put the result back | M |
| [Hosted: plans and billing](https://github.com/mvplab-ai/telloffice/issues/222) | Plans with a clear limit for each, and billing through a payment provider; the self-hosted version stays complete and free | L |
| [Hosted: model use included](https://github.com/mvplab-ai/telloffice/issues/223) | A hosted plan includes model use, or you bring your own key | M |
| [Hosted: the region of your data](https://github.com/mvplab-ai/telloffice/issues/224) | You select the region that holds your data | M |
| [Hosted: status page](https://github.com/mvplab-ai/telloffice/issues/225) | A public status page and a written target for uptime | S |
| [Hosted: download everything](https://github.com/mvplab-ai/telloffice/issues/226) | One click downloads all your files in open formats, ready for a self-hosted server | S |
| [Template gallery](https://github.com/mvplab-ai/telloffice/issues/227) | A public gallery where people share templates for docs, sheets, decks and videos | M |
| [Browser extension](https://github.com/mvplab-ai/telloffice/issues/228) | Send a page or a selection to TellOffice with an instruction | M |
| [Command line tool](https://github.com/mvplab-ai/telloffice/issues/229) | `telloffice run "..."` makes or changes a file from a terminal or a script | M |

## Later: connections

TellOffice works with the tools that a team already uses.

| Issue | Done when | Size |
|---|---|---|
| [Webhooks](https://github.com/mvplab-ai/telloffice/issues/230) | The server calls your address when a file changes or a run ends | S |
| [Slack and Teams](https://github.com/mvplab-ai/telloffice/issues/231) | Send an instruction from a chat and get the link to the file; get a notice when a run needs you | M |
| [Email in and out](https://github.com/mvplab-ai/telloffice/issues/232) | Send a file by email as an attachment or as a link; forward an email to make a doc | M |
| [Meeting notes from a transcript](https://github.com/mvplab-ai/telloffice/issues/233) | Give a transcript and a calendar event; the agent writes the notes, the decisions and the actions | M |
| [Import a full workspace](https://github.com/mvplab-ai/telloffice/issues/234) | Bring all pages of a Notion or Confluence workspace, with their structure | M |
| [Automations](https://github.com/mvplab-ai/telloffice/issues/235) | "When a row is added, write a summary in the doc": a trigger, an instruction and a place for the result | L |
| [Automation tools](https://github.com/mvplab-ai/telloffice/issues/236) | Actions and triggers for Zapier, Make and n8n | M |
| [Markdown files in a Git repository](https://github.com/mvplab-ai/telloffice/issues/237) | A folder of Markdown files stays the same as a Git repository, in both directions | M |

## Later: the API

The first parts of an API for programs are built: see "In release 0.2.0". A program can read and write a file directly, fill a template, convert a file, follow a run, and use an access key with limits. The [API reference](docs/reference/api.md) lists each route, and [Use TellOffice from a program](docs/use/use-the-api.md) has complete examples.

These rows in other sections are the parts of the API that are not built: [A stable API](https://github.com/mvplab-ai/telloffice/issues/74), [Runs with no browser](https://github.com/mvplab-ai/telloffice/issues/129), [Results with a fixed structure](https://github.com/mvplab-ai/telloffice/issues/131), [Files that agents can read](https://github.com/mvplab-ai/telloffice/issues/138), [Events for agents](https://github.com/mvplab-ai/telloffice/issues/140), [Command line tool](https://github.com/mvplab-ai/telloffice/issues/229), [Webhooks](https://github.com/mvplab-ai/telloffice/issues/230), [Clients for TypeScript and Python](https://github.com/mvplab-ai/telloffice/issues/238), [OpenAPI description](https://github.com/mvplab-ai/telloffice/issues/240), [Playground for the API](https://github.com/mvplab-ai/telloffice/issues/243), [Rate limits](https://github.com/mvplab-ai/telloffice/issues/248).

One limit of the parts that are built is not a row yet. One request changes one tab, and not many tabs of a file as one step.

## Later: for developers

TellOffice is also a base that other software can build on.

| Issue | Done when | Size |
|---|---|---|
| [Clients for TypeScript and Python](https://github.com/mvplab-ai/telloffice/issues/238) | Typed clients for the API, published as packages | M |
| [The editors as components](https://github.com/mvplab-ai/telloffice/issues/239) | The doc editor and the sheet grid as components for a different application, with the agent | L |
| [OpenAPI description](https://github.com/mvplab-ai/telloffice/issues/240) | The HTTP API has an OpenAPI file made from the code; CI fails when the file and the code are different | S |
| [Custom functions for sheets](https://github.com/mvplab-ai/telloffice/issues/241) | A function that you write in JavaScript and that formulas can call, in a sandbox | M |
| [Your own look for a server](https://github.com/mvplab-ai/telloffice/issues/242) | A server can set its own logo, colours and fonts for the interface, in a light look only | S |
| [Playground for the API](https://github.com/mvplab-ai/telloffice/issues/243) | A public page where a developer can try the API with the demo model | S |

## Later: trust and security

A team must be able to trust the server with its files.

| Issue | Done when | Size |
|---|---|---|
| [Rules for outbound requests](https://github.com/mvplab-ai/telloffice/issues/244) | The server calls only the model addresses that an admin permits, and refuses private network addresses by default | S |
| [Audit log](https://github.com/mvplab-ai/telloffice/issues/245) | A record of sign-ins, shares, model changes and deletions that an admin can download | M |
| [Encrypted files in the data folder](https://github.com/mvplab-ai/telloffice/issues/246) | The files in the data folder are encrypted with a key that you hold | M |
| [Keys from the environment](https://github.com/mvplab-ai/telloffice/issues/247) | Model keys come from environment variables or from a secret manager, and are not stored | S |
| [Rate limits](https://github.com/mvplab-ai/telloffice/issues/248) | Limits for each address and each person on the API and on runs | S |
| [Rules for how long data stays](https://github.com/mvplab-ai/telloffice/issues/249) | Files and run records are deleted after a set time | S |
| [Mask private data before the model](https://github.com/mvplab-ai/telloffice/issues/250) | Names, email addresses and numbers that match a rule are masked before content goes to a model | M |
| [Security review by an outside firm](https://github.com/mvplab-ai/telloffice/issues/251) | A review by an outside firm, with a public report | M |
| [List of parts and signed releases](https://github.com/mvplab-ai/telloffice/issues/252) | Each release has a list of its software parts (SBOM) and a signature | S |
| [Trash](https://github.com/mvplab-ai/telloffice/issues/253) | A deleted file goes to a trash and stays there for 30 days | S |

## Later: quality

These rows keep TellOffice fast, correct and usable for all people.

| Issue | Done when | Size |
|---|---|---|
| [Right-to-left text](https://github.com/mvplab-ai/telloffice/issues/254) | Arabic and Hebrew text in docs and sheets, and a right-to-left interface | M |
| [More languages for the interface](https://github.com/mvplab-ai/telloffice/issues/255) | Ten languages, with a page that shows how complete each language is | M |
| [Speed targets](https://github.com/mvplab-ai/telloffice/issues/256) | A doc of 300 pages and a sheet of 100,000 rows open in less than two seconds; CI measures it | M |
| [Browser tests in CI](https://github.com/mvplab-ai/telloffice/issues/257) | Tests that operate the two editors in real browsers on each change | M |
| [Shortcut list and your own shortcuts](https://github.com/mvplab-ai/telloffice/issues/258) | A list of all keyboard shortcuts in the app; change a shortcut | S |
| [First-run tour](https://github.com/mvplab-ai/telloffice/issues/259) | A tour on the first start that makes a doc with the demo model | S |
| [Error reports that you control](https://github.com/mvplab-ai/telloffice/issues/260) | Errors go to an address that the owner of the server sets; this is off by default | S |

## How to propose something

Open an issue that says what you were trying to do and what got in the way. A change to the agent's tools should come with a test that runs without a model, like the ones in `packages/format-doc/test`.
