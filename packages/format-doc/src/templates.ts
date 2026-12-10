// Starting points for docs. Each is one insert_blocks call, the same call the agent makes, so a template
// can never hold anything the agent could not have written or cannot change afterwards.
import type { Template } from '@telloffice/kernel/kit';
import type { BlockInput } from './model.ts';

type Look = Pick<BlockInput, 'align' | 'font' | 'size' | 'color'>;
const h1 = (text: string, look: Look = {}): BlockInput => ({ type: 'heading', level: 1, text, ...look });
const h2 = (text: string, look: Look = {}): BlockInput => ({ type: 'heading', level: 2, text, ...look });
const h3 = (text: string, look: Look = {}): BlockInput => ({ type: 'heading', level: 3, text, ...look });
const p = (text: string, look: Look = {}): BlockInput => ({ type: 'paragraph', text, ...look });
const ul = (...items: string[]): BlockInput => ({ type: 'bullet_list', items });
const ol = (...items: string[]): BlockInput => ({ type: 'numbered_list', items });
const quote = (text: string): BlockInput => ({ type: 'quote', text });
const rule: BlockInput = { type: 'divider' };
/** A table whose first row is its header row. */
const table = (...rows: string[][]): BlockInput => ({ type: 'table', rows });

/** `body` is the font for running text and `display` the font for headings. Blocks that set their own font keep it. */
function doc(id: string, name: string, category: string, description: string, fonts: { body?: string; display?: string; accent?: string }, blocks: BlockInput[]): Template {
  const dressed = blocks.map(b => {
    const font = b.font ?? (b.type === 'heading' ? fonts.display ?? fonts.body : fonts.body);
    const color = b.color ?? (b.type === 'heading' && b.level !== 3 ? fonts.accent : undefined);
    return { ...b, ...(font ? { font } : {}), ...(color ? { color } : {}) };
  });
  return { id: `doc-${id}`, format: 'doc', name, category, description, steps: [{ tool: 'insert_blocks', input: { after: 'end', blocks: dressed } }] };
}
const small = { size: 10, color: '#6B6A63' } as const;

export const DOC_TEMPLATES: Template[] = [
  doc('proposal', 'Project proposal', 'Business', 'Problem, approach, timeline, budget and the decision you need.', { display: 'Fraunces', body: 'Source Sans', accent: '#1E3A8A' }, [
    p('Proposal · Prepared for Northfield Foods · 12 March', small),
    h1('A faster ordering system for wholesale customers'),
    p('**In one line:** replace phone and email ordering with a self-service portal, so wholesale customers can order in two minutes and the sales team gets its mornings back.'),
    h2('The problem'),
    p('Wholesale orders arrive by phone, email and text. Each one is typed into the stock system by hand, which takes the sales team about three hours a day and produces an error in roughly one order in twenty.'),
    ul('Customers cannot see stock or prices without calling.', 'Orders placed after 4 pm wait until the next morning.', 'Mistakes are found at delivery, when they cost the most to fix.'),
    h2('What we propose'),
    p('A simple ordering portal connected to the existing stock system. Customers sign in, see their own prices, reorder from past orders and get a confirmation straight away.'),
    h3('What is included'),
    ol('Customer sign-in with each customer’s price list', 'Live stock levels and delivery days', 'Reorder from any past order', 'Order confirmations by email, and a daily summary for the warehouse'),
    h2('Timeline'),
    ul('**Weeks 1 to 2:** interviews with five customers, final scope', '**Weeks 3 to 8:** build, with a working preview every Friday', '**Weeks 9 to 10:** pilot with ten customers', '**Week 11:** open to all wholesale customers'),
    h2('Budget'),
    p('**£38,500** fixed price for the work above, in three payments. Hosting and support after launch are £450 a month.'),
    table(['Payment', 'When', 'Amount'], ['First, 30%', 'At the start', '£11,550'], ['Second, 40%', 'When the pilot begins', '£15,400'], ['Final, 30%', 'At launch', '£11,550'], ['**Total**', '', '**£38,500**']),
    h2('What we need from you'),
    ul('A decision by 28 March, to keep the April start', 'One person who can answer questions within a day', 'Read access to the stock system'),
    rule,
    p('Questions: Maya Okafor, maya@example.com, 020 7946 0321', small),
  ]),
  doc('meeting-notes', 'Meeting notes', 'Team', 'Attendees, decisions, and actions with an owner and a date.', { body: 'Inter', display: 'Inter' }, [
    h1('Weekly product sync'),
    p('Tuesday 14 May · 10:00 to 10:45 · Notes by Sam', small),
    p('**Present:** Priya, Sam, Jonas, Elena. **Away:** Marco.'),
    h2('Decisions'),
    ul('The export feature ships on 3 June without the PDF option. PDF follows in July.', 'Support hours stay as they are until the new hire starts.'),
    h2('Discussed'),
    h3('1. Launch date for export'),
    p('Testing found two problems with large files. Jonas expects both to be fixed this week. Elena asked that we tell the three pilot customers before the public notice.'),
    h3('2. Onboarding drop-off'),
    p('Forty percent of new accounts never create a first project. Priya showed a shorter first-run flow with one question instead of five. Everyone preferred it; the open question is what to do with the answers we stop collecting.'),
    h3('3. Hiring'),
    p('Two final-round interviews for the support role are booked for Thursday.'),
    h2('Actions'),
    ul('**Jonas:** fix the large-file problems, by Friday 17 May', '**Elena:** write to the pilot customers about the export date, by Thursday 16 May', '**Priya:** prototype the one-question flow and test it with five people, by 24 May', '**Sam:** share interview feedback forms, today'),
    h2('Next meeting'),
    p('Tuesday 21 May, 10:00. First item: results of the onboarding test.'),
  ]),
  doc('brief', 'One-page brief', 'Planning', 'Goal, audience, message, deliverables and deadline on a single page.', { display: 'DM Serif Display', body: 'DM Sans', accent: '#B4532E' }, [
    h1('Brief: spring campaign', { align: 'center' }),
    p('Owner: Lena Hart · Due: 2 April · Budget: £12,000', { align: 'center', ...small }),
    rule,
    h2('Why we are doing this'),
    p('Sales of the reusable range dip every March. Last year a two-week campaign lifted them by 18%. This year we want the same lift with half the discount.'),
    h2('Who it is for'),
    p('People who bought once in the last year and have not come back. They liked the product; they have not built the habit.'),
    h2('The one thing to say'),
    quote('It lasts for years, so the second one is for someone else.'),
    h2('What we need'),
    ul('Three emails across two weeks', 'One landing page', 'Six social posts with photography from the autumn shoot', 'A card to go in every parcel'),
    h2('How we will know it worked'),
    ul('Repeat orders up 15% on the same two weeks last year', 'Discount no deeper than 10%', 'At least 300 gift orders'),
    h2('Dates'),
    ul('**18 March:** first drafts', '**25 March:** final copy and design', '**2 April:** campaign starts'),
  ]),
  doc('resume', 'Résumé', 'Personal', 'A clean one-page résumé with experience, skills and education.', { display: 'Playfair Display', body: 'Lato' }, [
    h1('Amara Nwosu', { align: 'center' }),
    p('Product designer · Manchester · amara@example.com · 07700 900123', { align: 'center', ...small }),
    rule,
    h2('Profile'),
    p('Product designer with seven years of experience in health and finance software. I work best close to engineers and customers, and I care most about making complicated tasks feel short.'),
    h2('Experience'),
    h3('Senior product designer, Calder Health'),
    p('*2021 to now*', small),
    ul('Led the redesign of appointment booking, which cut the steps from nine to four and missed appointments by 22%.', 'Built the design system now used by four product teams.', 'Mentored three designers, two of whom were promoted.'),
    h3('Product designer, Tallow Bank'),
    p('*2018 to 2021*', small),
    ul('Designed the first mobile onboarding flow, taking completion from 54% to 81%.', 'Ran monthly usability sessions with customers and published the findings to the whole company.'),
    h2('Skills'),
    p('Interaction design, prototyping, usability research, accessibility, design systems, working HTML and CSS.'),
    h2('Education'),
    p('**BA Graphic Design**, University of Leeds, 2017'),
  ]),
  doc('letter', 'Business letter', 'Personal', 'A formal letter with sender, date, recipient and sign-off.', { body: 'EB Garamond', display: 'EB Garamond' }, [
    p('Hollis & Reed Ltd\n14 Canal Street\nBristol BS1 4QA', { align: 'right', size: 12 }),
    p('9 September', { size: 12 }),
    p('Ms Jane Whitfield\nOperations Director\nHarbour Logistics\n200 Quay Road\nBristol BS2 0JP', { size: 12 }),
    p('Dear Ms Whitfield,', { size: 12 }),
    p('**Renewal of our delivery contract**', { size: 12 }),
    p('Thank you for meeting us last week. As we discussed, our current contract ends on 31 October, and we would like to renew it for a further two years on the terms set out below.', { size: 12 }),
    p('We propose to keep the present rates for the first twelve months, with a review in line with fuel costs after that. We would also like to add a Saturday collection from our Avonmouth site, starting in November.', { size: 12 }),
    p('If these terms suit you, please let me know by 30 September and I will send the contract for signature. I am glad to talk through any point by phone.', { size: 12 }),
    p('Yours sincerely,', { size: 12 }),
    p('Daniel Reed\nManaging Director', { size: 12 }),
  ]),
  doc('prd', 'Product requirements', 'Product', 'Problem, goals, requirements, open questions and what is out of scope.', { body: 'IBM Plex Sans', display: 'IBM Plex Sans', accent: '#0F766E' }, [
    p('Requirements · Draft 2 · Owner: Tomas Lind', small),
    h1('Saved searches'),
    h2('Problem'),
    p('People run the same search every morning and rebuild its filters by hand each time. In interviews, six of eight customers kept their filters in a note outside the product.'),
    h2('Goals'),
    ul('Someone can save a search and run it again in one click.', 'A saved search can send an email when it has new results.'),
    h3('Not goals'),
    ul('Sharing saved searches with other people (a later release)', 'Changing how search results are ranked'),
    h2('Requirements'),
    ol('**Save:** a “Save search” button appears once any filter is set. A name is asked for, with a sensible default.', '**List:** saved searches appear in the sidebar, most recently used first, up to 50.', '**Run:** clicking one restores every filter and the sort order.', '**Alerts:** each saved search has an on/off switch for a daily email, sent only when there are new results.', '**Edit and delete:** rename, update to the current filters, or delete, with undo for ten seconds.'),
    h2('How we will measure it'),
    ul('30% of weekly active users have at least one saved search after eight weeks.', 'Median time from opening the app to the first result falls by a third for those users.'),
    h2('Open questions'),
    ul('Should alerts also be available weekly?', 'What happens to a saved search when a filter it uses is removed from the product?'),
    h2('Timeline'),
    p('Design review on 6 June, build from 10 June, beta on 8 July.'),
  ]),
  doc('status-report', 'Weekly status report', 'Team', 'Progress, what is next, risks and help needed, in a form people read.', { display: 'Bricolage Grotesque', body: 'Figtree', accent: '#2D6A4F' }, [
    h1('Warehouse move: week 6 of 10'),
    p('Friday 21 June · Prepared by Ines Carvalho', small),
    p('**Overall: on track.** Racking is finished two days early. The one risk is the delayed lift inspection, described below.'),
    h2('Done this week'),
    ul('All racking installed and signed off', 'Network and scanners working in zones A and B', '60% of stock labelled for the move'),
    h2('Next week'),
    ul('Finish labelling the remaining stock', 'Train both shifts on the new pick routes', 'Trial move of one aisle on Thursday'),
    h2('Risks'),
    ul('**Lift inspection is a week late.** If it slips past 1 July, upper-level racking cannot be used on moving day. Inspector is booked for 27 June; a second firm is on standby.', '**Agency cover** for moving weekend is confirmed for 8 of the 12 people needed.'),
    h2('Help needed'),
    p('A decision by Wednesday on whether to pay the weekend rate to secure the last four agency staff (£1,900).'),
    h2('Numbers'),
    table(['Measure', 'This week', 'Last week'], ['Budget spent, of £230,000', '£141,000', '£118,000'], ['Days ahead of plan', '2', '0'], ['Stock labelled', '60%', '35%'], ['Open issues, none blocking', '5', '8']),
  ]),
  doc('report', 'Report', 'Writing', 'A longer piece with a summary, findings, recommendations and next steps.', { display: 'Merriweather', body: 'Merriweather', accent: '#141413' }, [
    h1('Customer support in 2025: what the year showed'),
    p('Annual review · Support team · January', small),
    h2('Summary'),
    p('Support handled 41,200 conversations in 2025, 12% more than the year before, with the same number of people. Satisfaction rose from 88% to 91%. Most of the gain came from two changes: a rewritten help centre and answering billing questions inside the product.'),
    quote('Three in ten conversations were about something the product could have explained itself.'),
    h2('What we found'),
    h3('Volume grew, but unevenly'),
    p('Growth came almost entirely from new customers in their first month. Conversations from customers older than a year fell by 9%.'),
    h3('Billing is the largest single topic'),
    p('Billing made up 27% of conversations. After invoices became available inside the product in August, that share fell to 19% by December.'),
    h3('Response time matters less than resolution'),
    p('Satisfaction tracked whether the first reply solved the problem far more closely than how fast it arrived.'),
    h2('Recommendations'),
    ol('Put a guided setup in front of every new account, aimed at the five most common first-month questions.', 'Give support staff the ability to issue refunds up to £100 without escalation.', 'Measure first-reply resolution as the main target, in place of response time.'),
    h2('Next steps'),
    p('The support and product leads will agree owners and dates for each recommendation by the end of February, and report progress each quarter.'),
  ]),
];
