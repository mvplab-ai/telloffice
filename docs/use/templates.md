---
title: Templates
description: Start a doc, a sheet or a deck from one of the 22 templates, know what each template contains, and change it to fit your work.
section: Use TellOffice
order: 7
---

A template is a ready file with a structure, example content and a look. TellOffice has 22 templates: 8 for docs, 6 for sheets and 8 for decks of slides. When you start from a template, you get your own copy. The template does not change.

## Start from a template

1. Open the Home screen.
2. Scroll to **Start from a template**.
3. Click a template.

TellOffice makes a new file with the name of the template and opens it.

The gallery first shows 8 templates. To see all, click **Show all 22 templates**. To see only 1 format, click **Docs**, **Slides** or **Sheets** at the top of the gallery. Click **All** to see all formats again.

Each card shows a small picture of the template, its name, its format, its category and a short description.

<!-- screenshot: the template gallery on the Home screen with the All, Docs and Sheets buttons and 8 template cards -->

## Doc templates

| Template | Category | What it contains |
| --- | --- | --- |
| **Project proposal** | Business | The problem, the approach, a timeline, a budget and the decision that you need. |
| **Meeting notes** | Team | The attendees, the decisions, and actions with an owner and a date. |
| **One-page brief** | Planning | The goal, the audience, the message, the deliverables and the deadline on 1 page. |
| **Résumé** | Personal | A one-page résumé with experience, skills and education. |
| **Business letter** | Personal | A formal letter with sender, date, recipient and sign-off. |
| **Product requirements** | Product | The problem, the goals, the requirements, open questions and the items out of scope. |
| **Weekly status report** | Team | Progress, the next work, risks and the help that the team needs. |
| **Report** | Writing | A longer text with a summary, findings, recommendations and next steps. |

Each doc template has its own fonts. For example, **Project proposal** uses Fraunces for headings and Source Sans for body text.

## Sheet templates

| Template | Category | What it contains |
| --- | --- | --- |
| **Monthly budget** | Personal | Planned and actual income and spending, the amount that is left, and your savings rate. |
| **Project tracker** | Planning | Tasks with owner, priority, status and dates. It counts the tasks that are done and the tasks that are late today. |
| **Invoice** | Finance | Line items with quantity and unit price, a subtotal, tax and the total. The due date follows the invoice date. |
| **Sales pipeline** | Sales | Deals by stage with a weighted forecast. The chance to close comes from a table on a second sheet, **Stages**. |
| **12-month cash flow forecast** | Finance | Money in and out for each month. The closing balance of a month carries to the next month, and you set growth in 1 place. |
| **OKR tracker** | Planning | Objectives and key results with start, target and current values. Formulas calculate the progress and the status. |

The sheet templates use formulas. When you replace the example values with your own, the totals calculate again.

## Slides templates

The deck templates came after version 0.2.0. Each one has 6 to 8 slides, a theme of its own, and words that tell you what to write.

| Template | Category | Theme | What it contains |
| --- | --- | --- | --- |
| **Pitch deck** | Business | Midnight | Problem, solution, market, how it works, why us, the plan and the ask. |
| **Status update** | Work | Plain | A summary, what is done, the milestones as a table, risks and decisions, and the next steps. |
| **Quarterly review** | Business | Studio | The headline number, results against targets, what worked and what did not, and the priorities. |
| **Product launch** | Marketing | Signal | What the product is, what is new, a quote from a person who tried it, and the launch plan. |
| **Lesson** | Education | Forest | What you will learn, the main idea with a picture, practice and a recap. |
| **Research findings** | Work | Editorial | The question, the method, the main finding, a quote, what it means, and the recommendations. |
| **Team welcome** | Work | Clay | What the team does, who is who, the first month, and how the team works. |
| **Proposal** | Business | Slate | What the client asked for, the approach, the timeline, the price and the next step. |

Text in square brackets, such as `[size]`, is a place for a figure of your own. To change the look of a deck, select a different theme. See [Slides](slides.md#themes).

## Change a template to fit your work

A template is a start, not a form. You can change all of it, by hand or with the agent.

By hand:

- In a doc, click in the example text and type your own text.
- In a sheet, click a cell with an example value, type your value, and press Enter.

With the agent, give the facts in 1 instruction. Examples:

```text
Fill this proposal for a 3-month website redesign for Northwind, with a budget of 40,000 dollars
```

```text
Replace the example tasks with the 8 tasks of our office move, and set all of them to "Not started"
```

```text
Change the invoice currency to euros and set the tax rate to 21%
```

If the result is not correct, click **Undo** on the run in the **Activity** list.

## How the project makes templates

The agent tools make each template. A template is a list of the same tool calls that the agent uses. Thus a template holds nothing that the agent cannot read or change.

## What is not available

You cannot save your own file as a template in this release.
