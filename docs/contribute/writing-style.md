---
title: Writing style
description: The rules for the words in the TellOffice documentation and in the product, with examples and a list of approved words.
section: Contribute
order: 6
---

All the text of TellOffice uses simple English. This includes the documentation, the text in the browser app, and the messages that the server gives. This page gives the rules.

The rules come from ASD-STE100 Simplified Technical English. That standard was made for maintenance manuals. Its readers must understand each sentence the first time, and many of them do not have English as their first language. Our readers have the same needs.

## Why we write this way

- Many people who use TellOffice do not have English as their first language.
- Simple sentences are easy to translate, for a person and for a program.
- A person who is in the middle of a task reads only a small part of a page. Each sentence must be clear without the sentences near it.
- A language model also reads our messages. A clear sentence helps the model to correct its work.

## The rules for sentences

### Keep sentences short

- A sentence in a procedure has 20 words at most.
- A sentence that describes something has 25 words at most.
- A paragraph has one topic and 6 sentences at most.

### Give one instruction in each sentence

Write an instruction as a command. Start with the verb.

| Do not write | Write |
| --- | --- |
| The server should be stopped and then the folder can be copied. | 1. Stop the server. 2. Copy the folder. |
| You will want to make sure that you have clicked Save. | Select **Save**. |

If a step has a condition, put the condition first:

| Do not write | Write |
| --- | --- |
| Set `PORT` if the port is not free. | If the port is not free, set `PORT`. |

### Use the active voice

Tell who or what does the action.

| Do not write | Write |
| --- | --- |
| The file is saved by the server. | The server saves the file. |
| The key must be entered. | Enter the key. |

### Use simple verb forms

Use the present, the past and the simple future. Do not use the forms with "have" or with "-ing".

| Do not write | Write |
| --- | --- |
| The agent has changed the doc. | The agent changed the doc. |
| The server is starting. | The server starts. |
| After having saved the file, close it. | Save the file. Then close it. |

A word with "-ing" is permitted as a name or in a technical name, for example "the formatting" or "the **Thinking** setting".

### Do not use contractions

Write "do not", "cannot" and "it is". Do not write "don't", "can't" and "it's".

### Keep the articles

Write "the", "a" and "an". Do not write in a short style.

| Do not write | Write |
| --- | --- |
| Open file, select tab. | Open the file. Select the tab. |

### Use must, can and will correctly

| Word | Meaning | Example |
| --- | --- | --- |
| must | It is necessary. | You must stop the server first. |
| can | It is possible. | The agent can read a different tab. |
| will | It is certain to occur. | The server will make the folder. |

Do not use "should", "may", "might", "could" and "would". They do not tell the reader if a thing is necessary or only possible.

| Do not write | Write |
| --- | --- |
| You should back up the folder. | Back up the folder. |
| This may take a minute. | This can take a minute. |

### Do not put many nouns together

A group of nouns has 3 words at most. Use "of" or "for" to make a long group clear.

| Do not write | Write |
| --- | --- |
| the model provider key encryption file | the file that encrypts the keys of the model providers |

### Use digits

Write "3 files" and "20 tabs". Do not write "three files".

## The rules for words

### One word has one meaning

When you select a word for a thing, use the same word each time. Do not change the word for variety.

| Thing | Our word | Do not use |
| --- | --- | --- |
| One document or workbook on the Home screen | file | document, project, item |
| One part of a file | tab | page, sheet (for a tab) |
| What you tell the agent | instruction | prompt, command, request |
| The work of the agent for one instruction | run | job, task, session |
| A connected language model | model | LLM, engine, AI |
| The company or program that gives the model | provider | vendor, backend |
| The folder with all the data | data folder | data directory, storage |

For more product words, see the [Glossary](../glossary.md).

### Approved verbs

Use these verbs. Each one has one meaning.

| Verb | Use it for |
| --- | --- |
| do | an action in general |
| make | something new |
| make sure | a check |
| use | a tool or a function |
| show | what the screen or a program gives to the reader |
| start, stop | a program or a run |
| give | information or input from one side to the other |
| get | something that comes to you |
| put | something in a place |
| remove | something that goes away |
| change | something that becomes different |
| keep | something that stays |
| tell | information for a person or a program |
| select | a button, a menu item or an option |
| open | a file, a page or a panel |

### Words that we do not use

| Do not write | Write |
| --- | --- |
| utilize, leverage | use |
| ensure, verify | make sure |
| display | show |
| launch, run (for a program that starts) | start |
| terminate, kill | stop |
| delete (for a thing that is not data) | remove |
| modify, alter | change |
| in order to | to |
| via | through, with |
| simply, just, easily | (no word) |
| powerful, seamless, robust, blazing | (no word) |

Do not use idioms, jokes or marketing words. A reader in a different country does not always understand them.

### Technical names

Keep a technical name as it is. Put a name from the code or a command in code format: `PORT`, `pnpm start`, `secret.key`.

Put a name from the screen in bold, with the same letters as on the screen: **Models**, **Keep**, **Reload to update**.

## The rules for a page

### The start of the file

Each page starts with 4 fields:

```text
---
title: Back up and restore
description: One sentence that tells what the page gives the reader.
section: Run it for a team
order: 3
---
```

| Field | Rule |
| --- | --- |
| `title` | The name of the page. Use a command for a task ("Add a format") and a noun for reference ("Limits"). |
| `description` | One sentence. Search results show it. |
| `section` | One of the sections: `Start here`, `Get started`, `Use TellOffice`, `Models`, `Run it for a team`, `Reference`, `Contribute` or `Help`. |
| `order` | The place of the page in its section. |

### The body

- Do not put a level 1 heading in the body. The title field is the heading of the page.
- Start with a short paragraph that tells what the page is for.
- Use level 2 headings (`##`) for the main parts and level 3 headings for their parts.
- Link to a different page with a relative path to the `.md` file: `[Limits](../reference/limits.md)`.
- Do not use emojis.
- Do not use a long dash. Write 2 sentences, or use a comma or a colon.

### Procedures

- Number the steps.
- Put one action in each step.
- Start each step with a verb.
- Tell the reader what they see after an important step.
- Put a command in a code block of its own, with the language: `sh`, `text`, `ts`, `nginx`, `ini` or `dockerfile`.

### Lists

If you have more than 2 items, use a vertical list or a table. Use a table when each item has 2 or more properties.

### Notes, cautions and warnings

Write each one as a quote block that starts with the word in bold.

| Word | Use it for |
| --- | --- |
| `**Note:**` | Information that helps, with no risk. |
| `**Caution:**` | A risk of lost work, lost money or a wrong result. |
| `**Warning:**` | A risk to the security of the data, or a loss that cannot be undone. |

In a caution or a warning, give the command or the risk first. Then give the reason.

```text
> **Caution:** Stop the server before you copy the database. The server writes to the database while you copy, and the copy can be damaged.
```

### Screenshots

Mark the place of a screenshot with a comment. Tell what the picture must show.

```text
<!-- screenshot: the Models screen with one connected model -->
```

### Do not describe what is not built

Write only about what the code does today. Make sure of each command, path, setting and limit in the code before you write it. If you cannot make sure of a fact, leave it out.

Do not write about a plan. Plans are on the [roadmap](https://github.com/deepmehta11/telloffice/blob/main/ROADMAP.md).

## The rules for text in the product

The same rules apply to the text in the browser app and to the messages of the server. These rules are added:

- **A button is a verb:** **Keep**, **Undo**, **Test**.
- **A message tells what is wrong and what to do.** Do not show only an error code.
- **A message is a full sentence with a period.**
- **Do not put the blame on the person.** Write "That file is larger than 30 MB.", not "You selected a file that is too large."

| Do not write | Write |
| --- | --- |
| Error 409 | No model is connected yet. Add one on the Models screen first. |
| Invalid input | A file can hold at most 20 tabs. |
| Something went wrong | That file could not be opened: it is not a Word document. |

A message for the model obeys the same rules. Also name the valid values in it, so that the model can correct its call.

## Text that is exempt

The descriptions of the agent tools are written for a language model, and they are copied into the 2 generated reference pages as they are. They do not have to obey all the rules on this page. Clear and short sentences are still better.

Text in a code block, a command, a file name and a quoted message of a different program stay as they are.

## A list before you send text

- Each sentence has 25 words at most, and 20 in a procedure.
- Each step has one action and starts with a verb.
- No sentence uses "should", "may", "might", "could" or "would".
- No sentence has a contraction or a long dash.
- Each name from the code is in code format, and each name from the screen is in bold.
- Each link goes to a page that exists.
- Each command, path and limit is the same as in the code.
