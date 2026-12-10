---
title: Troubleshooting
description: Find a problem by its symptom or its message, read the cause, and do the fix, for install, models, the agent, files and the editors.
section: Help
order: 1
---

This page lists problems by symptom. Each entry gives the cause and the fix. Messages appear here with the same words that TellOffice shows, so you can search this page for a message.

If your problem is not on this page, open an issue at <https://github.com/mvplab-ai/telloffice/issues>. Include the message, the steps that you did, and the version of Node.js. Do not include a key.

## Start and install

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Port 4300 is already in use. Set PORT to another number and try again.` | A different program, or a second TellOffice, uses port 4300. | Stop the other program, or start with a different port: `PORT=4301 pnpm start`. |
| `pnpm: command not found` | pnpm is not installed. | Install pnpm. Refer to [Install TellOffice](get-started/install.md). |
| The install or the start fails, and `node --version` shows a version before 22.13 | Node.js is too old. | Install Node.js 22.13 or later. Then do `pnpm install` again. |
| The browser cannot open `http://127.0.0.1:4300` | TellOffice is not in operation, or it uses a different port. | Look at the terminal. The line `TellOffice is running at` gives the correct address. |
| A different computer cannot open TellOffice | TellOffice accepts connections only from its own computer. | Set `HOST=0.0.0.0`. Read [Security](self-host/security.md) first. |
| Your files are not there after a restart | TellOffice started in a different folder, so it uses a different data folder. | Start TellOffice from the same folder, or set `TELLOFFICE_DATA` to the full path of your data folder. |
| Each connected model fails after you moved the data folder | The file `secret.key` is not there, or it is not the original. TellOffice cannot read the saved keys. | Put back the original `secret.key`. If you do not have it, remove each model and add it again. |

## The save status

| Symptom | Cause | Fix |
| --- | --- | --- |
| The header shows **Offline. Your edits are kept and sent when the server is back** | The browser cannot reach the server. | Make sure that TellOffice is in operation and that the network works. Keep the browser tab open. TellOffice sends your edits when the connection is back. |
| A banner shows **TellOffice was updated on this server. Your work is saved.** | The server has a newer version than the page in your browser. | Click **Reload to update**. |
| The page shows **This file does not exist** | A person removed the file, or the address is wrong. | Click **Go to your files**, and open the file from the Home screen. |

## Models and keys

| Symptom | Cause | Fix |
| --- | --- | --- |
| **The agent needs a model before it can write.** | No model is connected. | Click **Connect a model**. Refer to [Connect a model](get-started/connect-a-model.md). |
| `No model is connected yet. Add one on the Models screen first.` | You sent an instruction, but no model is connected. | Click **Open Models**, and add a model. |
| `The provider answered 401 Unauthorized. Check the key.` | The provider rejected the key. | Paste the key again, with no space before or after it. Make sure that the key is active at the provider. |
| `The provider answered 403` and `Check the key.` | The key does not have permission for this request. | Make sure that the key is active and that it can use this API. |
| `The provider answered 404` | The server address is wrong. | Correct **Server address**. For most OpenAI-compatible servers, the address ends in `/v1`. |
| `The provider answered 429` | The provider limits your requests. | Wait, then try again. Look at your usage at the provider. |
| `The server address is not a full web address. It should start with http:// or https://` | The address has no scheme. | Type the full address, for example `http://localhost:11434/v1`. |
| `This provider needs a server address.` | **Server address** is empty. | Type the address of the server. |
| `The provider answered, but listed no models. Type the model name instead.` | The provider has no list of models for this key. | Type the model name in **Model name**. |
| **Find** shows an error for Ollama | Ollama is not in operation. | Start Ollama. Refer to [Local models with Ollama](models/local-models.md). |
| The test is good, but each run fails or changes nothing | The model cannot call tools. | Use a model that supports tool calls. |
| A server rejects a request after you set **Thinking** | The server does not accept the thinking setting. | Set **Thinking: default** on the row of the model. |
| `The demo model is not enabled on this server.` | The demo model needs a setting. | Start with `TELLOFFICE_DEMO_MODEL=1 pnpm start`. |

## Sign-ins

| Symptom | Cause | Fix |
| --- | --- | --- |
| `This sign-in was not started here, or it took longer than ten minutes. Start it again from the Models screen.` | The sign-in took more than 10 minutes, or the server restarted during the sign-in. | Start the sign-in again. |
| `You did not allow TellOffice to use your ChatGPT plan, so nothing was connected.` | You declined the request on the OpenAI page. | Start the sign-in again, and approve the request. |
| `That is not a whole address. Copy everything in the address bar, starting with http://127.0.0.1` | The pasted text is not the full address. | Copy the full address from the address bar, and paste it again. |
| After the ChatGPT sign-in, the browser shows a page that cannot open | TellOffice is on a different computer than your browser. | This is correct. Copy the address of that page, and paste it in TellOffice. Refer to [Sign in with ChatGPT](models/sign-in-with-chatgpt.md). |
| `Your ChatGPT sign-in has ended. Sign in with ChatGPT again on the Models screen.` | OpenAI ended the sign-in. | Click **Test**, then **Sign in with ChatGPT again**. |
| `The usage limit of your ChatGPT plan, or the limit you set for this app, is reached.` | Your plan has no usage left for now. | Review the limit at <https://chatgpt.com/settings/usage>, or use a different model. |
| `OpenRouter did not send a code back. Start the sign-in again.` | The approval at OpenRouter did not complete. | Start the sign-in again. |
| `GitHub Copilot support is an add-on that is not installed on this server.` | The Copilot add-on is not installed. | Refer to [GitHub Copilot](models/github-copilot.md). |
| `You are not signed in to GitHub Copilot.` | The server computer is not signed in. | Do `copilot` in a terminal on the server computer, and type `/login`. |

## The agent

| Symptom | Cause | Fix |
| --- | --- | --- |
| The send button stays a stop button | A run is in progress in this tab. A tab can have 1 run at a time. | Wait for the run, or click the stop button. |
| A run shows **Could not finish** | The model or the provider returned an error. The message is below the label. | Read the message. Click **Undo** if the run changed a part of the tab. Then try again. |
| A run shows **Stopped before it finished.** | You stopped the run, or the server stopped. | Click **Keep** to keep the changes that the run made, or **Undo** to remove them. |
| The run completes with "Nothing needed changing." | The agent found nothing to change. | Give a more specific instruction. Name the part and the result that you want. |
| The agent changes the wrong part | The instruction does not name the part. | Select the part first, then give the instruction. The chip must show **Selection:**. |
| A long run stops before the work is complete | A run can have a maximum of 30 steps. | Give the rest of the work as a new instruction. Use smaller tasks. |
| `This run can no longer be undone on its own. Restore the version from before it instead.` | The server restarted after the run, so the exact changes are not known. | Click **Restore the version before**. This also removes edits that you made after the run. |
| `There is no saved version from before this run.` | The saved version is not available. | Correct the content by hand, or give the agent an instruction that reverses the change. |
| **Undo** is not on a run | You clicked **Keep** on that run. | Correct the content by hand or with a new instruction. |
| The agent cannot change a second tab | The agent writes only in the open tab. | Open the second tab, and give the instruction there. |
| **Ask the agent** is not available in a comment | No model is connected, or the agent is busy in this tab. | Connect a model, or wait for the run to stop. |

## Open a file

| Message | Cause | Fix |
| --- | --- | --- |
| `TellOffice cannot open .pdf files yet.` (or a different type) | TellOffice opens only `.docx`, `.md`, `.txt`, `.xlsx` and `.csv`. | Save the content in one of these types. |
| `That file is empty.` | The file has 0 bytes. | Use a file with content. |
| `That file is larger than 30 MB.` | The file is larger than the limit. | Make the file smaller. Large pictures are a frequent cause. |
| `This is an old Word file (.doc). Open it in Word, save it as a Word Document (.docx) and try again.` | The file has the old Word format. | Save it as `.docx`. |
| `This file is not a Word document (.docx), or it is damaged. Open it in Word, save it again as .docx and try once more.` | The file is not a correct `.docx` file. | Open it in Word, and save it again. |
| `This is an older Excel file (.xls) or a workbook locked with a password. Save it as .xlsx without a password and open that.` | The file has the old Excel format or a password. | Save it as `.xlsx` with no password. |
| `The file is damaged, or it is not a real .xlsx file. Open it in Excel and save it again.` | The file is not a correct `.xlsx` file. | Open it in Excel, and save it again. |
| `This workbook has more than 400,000 filled or formatted cells, which is more than TellOffice opens. Remove the sheets or rows you do not need and try again.` | The workbook is too large. | Remove sheets or rows that you do not need. |
| `This workbook unpacks to more than 300 MB, which is more than TellOffice opens.` | The content of the workbook is too large. | Remove sheets, rows or pictures. |
| `This file is not text, so it cannot be read as CSV.` | The file is not a text file. | Export the data as CSV again. |
| `This file has more than 50,000 rows` or `more than 702 columns` | The CSV file is larger than a sheet. | Divide the file into smaller files. |

After you open a file, some content can be absent. [Files in and out](use/files-in-and-out.md) lists what each format keeps.

## Docs

| Symptom | Cause | Fix |
| --- | --- | --- |
| `That file is not a picture this document can show. Use a PNG, JPEG, GIF, WebP or SVG file.` | The file type is not accepted. | Change the picture to one of the listed types. |
| `That picture is larger than 10 MB. Make it smaller and try again.` | The picture is too large. | Make the picture smaller. |
| A font looks different on a different computer | The font is from the group **On this computer only**. | Use a font from the other groups. These fonts come with TellOffice. |
| A click on a link does not open the page | The editor does not open links, so that you can edit the link text. | Copy the address, and open it in a new browser tab. |
| A Word file from TellOffice has no headers, footers or page numbers | These items are not available. | Add them in Word. The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) lists page setup. |
| The **Comment** item in the **Insert** menu is grey | No text is selected. | Select text first. |

## Sheets

| Symptom | Cause | Fix |
| --- | --- | --- |
| A cell shows `#NAME?` | The formula uses a function that TellOffice does not have, or a name with a wrong letter. | Correct the name. Refer to [Formula functions](reference/formula-functions.md). |
| A cell shows `#REF!` | The formula refers to a cell or a sheet that does not exist. | Correct the reference. This occurs after you remove a row, a column or a sheet. |
| A cell shows `#CYCLE!` | The formula reads its own cell, directly or through other cells. | Change the formula so that it does not read its own result. |
| A cell shows `#DIV/0!` | The formula divides by zero or by an empty cell. | Use `IF` to test the divisor, for example `=IF(B2=0,"",A2/B2)`. |
| A number shows as text, on the left of the cell | The cell has the **Plain text** format, or the content starts with an apostrophe. | Set the format to **Automatic**, and type the number again. |
| A code such as `00123` loses its zeros | TellOffice reads it as a number. | Set the format to **Plain text** first, or type an apostrophe before the code. |
| `A filter needs a header row with rows under it. Select the table, or a cell inside it, first.` | The active cell is not in a table. | Click a cell in the table, then create the filter. |
| `Cells inside a filtered table cannot be merged. Remove the filter first.` | The selection is in a table with a filter. | Remove the filter, merge the cells, then create the filter again. |
| A message tells you to split a merged cell before a sort or a filter | The rows contain a merged cell. | Select the merged cell, and click **Unmerge cells**. |
| Some rows are not visible, and the row numbers have gaps | A filter hides the rows. | Click **Data** > **Clear filter, show all rows**. |
| The Excel file from TellOffice has no charts | Excel files do not include charts. | Keep the charts in TellOffice. The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) lists charts in Excel files. |
| A formula from an Excel file is now a fixed number | The formula used a function that TellOffice does not have. | Write the formula again with functions that TellOffice has. |

## Tabs and files

| Symptom | Cause | Fix |
| --- | --- | --- |
| `A file can hold at most 20 tabs.` | The file has 20 tabs. | Remove a tab, or start a new file. |
| **Delete tab** is not available | The file has only 1 tab. | To remove the last tab, remove the file on the Home screen. |
| A format on the Home screen shows **Planned** | The format is not built. | Use **Doc** or **Sheet**. The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) shows the order of the other formats. |

## Downloads

| Message | Cause | Fix |
| --- | --- | --- |
| A message starts with `The Word file could not be made` | TellOffice cannot build the `.docx` file. | Try again. If it fails again, download the doc as a web page, and report the problem. |
| A message starts with `The Excel file could not be made` | TellOffice cannot build the `.xlsx` file. | Try again. If it fails again, download each sheet as CSV, and report the problem. |
| `That download is not available.` | The tab does not have this download type. | Use a download item from the **File** menu of the tab. |

## Known problems in this release

The project knows about these problems. Each problem has an issue. The issue tells you when the problem is corrected.

| Problem | What to do until it is corrected | Issue |
| --- | --- | --- |
| In a doc, **Insert** > **Link** puts the text `[label](https://)` in the doc when the selection is not a web address. | Type or paste the full web address in the doc, select it, and then click **Insert** > **Link**. As an alternative, ask the agent: `Make "our website" a link to https://example.com`. | [#77](https://github.com/mvplab-ai/telloffice/issues/77) |
| The **Models** screen removes a model immediately. It does not ask you to confirm. | Make sure that you click the correct row. If you remove a model by mistake, add it again. | [#78](https://github.com/mvplab-ai/telloffice/issues/78) |
| `XLOOKUP` takes a sixth input, the search mode, and does not use it. The search always starts at the first item. | Do not give the sixth input. To find the last match, sort the range in the opposite order. | [#81](https://github.com/mvplab-ai/telloffice/issues/81) |
| The **Models** screen cannot change the key of a model. | Remove the model, and add it again with the new key. | [#82](https://github.com/mvplab-ai/telloffice/issues/82) |
| The project did not test the three sign-ins (ChatGPT, OpenRouter, GitHub Copilot) with real accounts. | If a sign-in fails, connect the model with a key. Then report the problem. | [#36](https://github.com/mvplab-ai/telloffice/issues/36) |

## Get more help

If this page does not have your problem, do these steps.

1. Read the [frequently asked questions](faq.md).
2. Search the open issues at <https://github.com/mvplab-ai/telloffice/issues>.
3. If you have a question about how to use TellOffice, ask it in the discussions at <https://github.com/mvplab-ai/telloffice/discussions>.
4. If TellOffice does something incorrectly and no issue has your problem, open a new issue. Give the steps that you did, the result that you expected, and the result that you got.

> **Caution:** Do not put a key, a password or a private file in an issue or a discussion. All persons can read them.

To report a security problem, use the **Security** tab of the repository. Do not open a public issue for a security problem.
