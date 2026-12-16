// The deck templates. Each is a list of the same tool calls that the agent makes, so a template holds nothing that the agent cannot build.
import type { Template } from '@telloffice/kernel/kit';

type S = Record<string, unknown> & { layout: string };
const deck = (id: string, name: string, description: string, category: string, theme: string, slides: S[]): Template => ({ id: `slides-${id}`, format: 'slides', name, description, category, steps: [{ tool: 'set_theme', input: { theme } }, ...slides.map(input => ({ tool: 'add_slide', input }))] });

export const SLIDES_TEMPLATES: Template[] = [
  deck('pitch', 'Pitch deck', 'Problem, solution, market, plan and the ask', 'Business', 'midnight', [
    { layout: 'title', title: 'Company name', subtitle: 'One sentence that says what you do and for whom', notes: 'Say who you are and why you started this.' },
    { layout: 'content', title: 'The problem', body: '- Who has the problem\n- What it costs them today\n- Why the usual answer does not work' },
    { layout: 'content', title: 'Our solution', body: '- What the product does, in plain words\n- The one thing it does better\n- What a customer gets on the first day' },
    { layout: 'big-number', title: 'The market', number: '[size]', label: 'People or companies with this problem', body: 'Say where the number comes from, and which part of it you can reach in the first two years.' },
    { layout: 'cards', title: 'How it works', items: [{ heading: 'Step one', text: 'What the customer does first' }, { heading: 'Step two', text: 'What the product does for them' }, { heading: 'Step three', text: 'The result that they see' }] },
    { layout: 'comparison', title: 'Why us', left_heading: 'Today', left: '- How people do it now\n- What is slow or costly', right_heading: 'With us', right: '- What changes\n- What they save' },
    { layout: 'steps', title: 'The plan', items: [{ heading: 'Now', text: 'What is built and who uses it' }, { heading: 'Next 6 months', text: 'The next result' }, { heading: 'Next 18 months', text: 'Where this goes' }] },
    { layout: 'closing', title: 'The ask', subtitle: 'What you need, and what you will do with it' },
  ]),
  deck('status', 'Status update', 'Progress, risks and next steps for a project', 'Work', 'plain', [
    { layout: 'title', title: 'Project status', subtitle: 'Team name · date' },
    { layout: 'cards', title: 'Summary', items: [{ heading: 'On track', text: 'What goes to plan' }, { heading: 'At risk', text: 'What needs attention' }, { heading: 'Blocked', text: 'What waits for a decision' }] },
    { layout: 'content', title: 'Done since the last update', body: '- First result\n- Second result\n- Third result' },
    { layout: 'table', title: 'Milestones', rows: [['Milestone', 'Owner', 'Date', 'Status'], ['First milestone', 'Name', 'Date', 'Done'], ['Second milestone', 'Name', 'Date', 'On track'], ['Third milestone', 'Name', 'Date', 'At risk']] },
    { layout: 'two-columns', title: 'Risks and decisions', left: '**Risks**\n- A risk, and what we do about it\n- A second risk', right: '**Decisions we need**\n- A decision, and who makes it\n- By which date' },
    { layout: 'steps', title: 'Next steps', items: [{ heading: 'This week', text: 'The next piece of work' }, { heading: 'This month', text: 'The next milestone' }, { heading: 'After that', text: 'What follows' }] },
  ]),
  deck('review', 'Quarterly review', 'Results, what worked, what did not, and the next quarter', 'Business', 'studio', [
    { layout: 'title', title: 'Quarterly review', subtitle: 'Quarter and year' },
    { layout: 'big-number', title: 'The headline', number: '[number]', label: 'The result that matters most', body: 'One or two sentences on what moved the number.' },
    { layout: 'table', title: 'Results against targets', rows: [['Goal', 'Target', 'Result'], ['First goal', '[target]', '[result]'], ['Second goal', '[target]', '[result]'], ['Third goal', '[target]', '[result]']] },
    { layout: 'comparison', title: 'What we learned', left_heading: 'What worked', left: '- A thing to do more\n- A second one', right_heading: 'What did not', right: '- A thing to change\n- A second one' },
    { layout: 'section', title: 'Next quarter', subtitle: 'Where the time goes' },
    { layout: 'cards', title: 'Priorities', items: [{ heading: 'First priority', text: 'Why it comes first' }, { heading: 'Second priority', text: 'What it needs' }, { heading: 'Third priority', text: 'How we know it worked' }] },
  ]),
  deck('launch', 'Product launch', 'What is new, who it is for, and the launch plan', 'Marketing', 'signal', [
    { layout: 'title', title: 'Product name', subtitle: 'What is new, in one line' },
    { layout: 'picture-right', title: 'What it is', body: '- The main thing it does\n- Who it is for\n- When they can get it', picture_alt: 'A picture of the product in use' },
    { layout: 'cards', title: 'What is new', items: [{ heading: 'First feature', text: 'What it lets a person do' }, { heading: 'Second feature', text: 'What it lets a person do' }, { heading: 'Third feature', text: 'What it lets a person do' }] },
    { layout: 'quote', quote: 'A sentence from a person who tried it, in their own words.', attribution: 'Name, role' },
    { layout: 'steps', title: 'Launch plan', items: [{ heading: 'Before', text: 'What must be ready' }, { heading: 'Launch day', text: 'Where we tell people' }, { heading: 'After', text: 'What we measure' }] },
    { layout: 'closing', title: 'Questions', subtitle: 'Who to ask, and where to find more' },
  ]),
  deck('lesson', 'Lesson', 'A class or a workshop: goals, content, practice and a recap', 'Education', 'forest', [
    { layout: 'title', title: 'Lesson title', subtitle: 'Course · teacher' },
    { layout: 'content', title: 'What you will learn', body: '1. The first thing you can do after this lesson\n2. The second thing\n3. The third thing' },
    { layout: 'section', title: 'Part one', subtitle: 'The idea' },
    { layout: 'picture-left', title: 'The main idea', body: 'Explain the idea in two or three short sentences. Use one example that the class knows.', picture_alt: 'A diagram or a photo that shows the idea' },
    { layout: 'two-columns', title: 'Practice', left: '**Try it**\n- A first task\n- A second task', right: '**Check your answer**\n- What a good answer has\n- A common mistake' },
    { layout: 'content', title: 'Recap', body: '- The first point to remember\n- The second point\n- What comes next time' },
  ]),
  deck('research', 'Research findings', 'A question, the method, what was found and what to do', 'Work', 'editorial', [
    { layout: 'title', title: 'What we found', subtitle: 'Study name · date' },
    { layout: 'content', title: 'The question', body: 'Say in one or two sentences what you wanted to know, and why it matters now.' },
    { layout: 'cards', title: 'How we did it', items: [{ heading: 'Who', text: 'The people or the data in the study' }, { heading: 'How', text: 'Interviews, a survey, a test' }, { heading: 'When', text: 'The dates' }] },
    { layout: 'big-number', title: 'The main finding', number: '[number]', label: 'What the number counts', body: 'What this means, in one or two sentences.' },
    { layout: 'quote', quote: 'A sentence from a person in the study that shows the finding.', attribution: 'Participant, role' },
    { layout: 'comparison', title: 'What this means', left_heading: 'What we know', left: '- A finding we trust\n- A second one', right_heading: 'What we do not know', right: '- An open question\n- How to answer it' },
    { layout: 'steps', title: 'Recommendations', items: [{ heading: 'Do first', text: 'The change with the most effect' }, { heading: 'Do next', text: 'The second change' }, { heading: 'Study more', text: 'What to look at next' }] },
  ]),
  deck('onboarding', 'Team welcome', 'A welcome for a new person: the team, the first weeks and who to ask', 'Work', 'clay', [
    { layout: 'title', title: 'Welcome to the team', subtitle: 'What you need for your first weeks' },
    { layout: 'content', title: 'What we do', body: 'Say in two or three sentences what the team is for, and who depends on its work.' },
    { layout: 'cards', title: 'Who is who', items: [{ heading: 'Name', text: 'Role, and what to ask them' }, { heading: 'Name', text: 'Role, and what to ask them' }, { heading: 'Name', text: 'Role, and what to ask them' }, { heading: 'Name', text: 'Role, and what to ask them' }] },
    { layout: 'steps', title: 'Your first month', items: [{ heading: 'Week 1', text: 'Meet people and set up your tools' }, { heading: 'Week 2', text: 'A first small task' }, { heading: 'Week 3', text: 'Work with a teammate' }, { heading: 'Week 4', text: 'Your own piece of work' }] },
    { layout: 'two-columns', title: 'How we work', left: '**Each week**\n- The meetings, and what each is for\n- Where the plan is', right: '**Good to know**\n- Where to ask a question\n- How to take time off' },
    { layout: 'closing', title: 'Glad you are here', subtitle: 'Your first contact: name' },
  ]),
  deck('proposal', 'Proposal', 'What you offer a client: the need, the approach, the timeline and the price', 'Business', 'slate', [
    { layout: 'title', title: 'Proposal for client name', subtitle: 'Your company · date' },
    { layout: 'content', title: 'What you asked for', body: '- The need, in the words of the client\n- What a good result looks like\n- What must not change' },
    { layout: 'cards', title: 'Our approach', items: [{ heading: 'Understand', text: 'What we look at first' }, { heading: 'Build', text: 'What we make' }, { heading: 'Hand over', text: 'What you have at the end' }] },
    { layout: 'steps', title: 'Timeline', items: [{ heading: 'Start', text: 'Kick-off and first review' }, { heading: 'Middle', text: 'A version that you can try' }, { heading: 'End', text: 'The final result and training' }] },
    { layout: 'table', title: 'Price', rows: [['Item', 'What is in it', 'Price'], ['First part', 'A short description', '[price]'], ['Second part', 'A short description', '[price]'], ['Total', '', '[total]']] },
    { layout: 'closing', title: 'Next step', subtitle: 'What we need from you to start, and by when' },
  ]),
];
