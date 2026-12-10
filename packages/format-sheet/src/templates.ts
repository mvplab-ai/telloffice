// Ready-made sheets. Each is written as the same tool calls the agent makes, so a template can never do
// something the agent cannot, and a test builds every one of them and checks that no cell shows an error.
import type { Template } from '@telloffice/kernel/kit';

type V = string | number | boolean | null;
type Step = Template['steps'][number];
const rename = (name: string): Step => ({ tool: 'manage_sheets', input: { action: 'rename', sheet: 'Sheet 1', name } });
const set = (start: string, rows: V[][], sheet?: string): Step => ({ tool: 'set_cells', input: { sheet, start, rows } });
const fill = (range: string, formula: string, sheet?: string): Step => ({ tool: 'fill_formula', input: { sheet, range, formula } });
const look = (range: string, how: Record<string, unknown>, sheet?: string): Step => ({ tool: 'format_cells', input: { sheet, range, ...how } });
const wide = (columns: string, width: number | 'auto', sheet?: string): Step => ({ tool: 'resize_columns_rows', input: { sheet, columns, width } });
const tall = (rows: string, height: number, sheet?: string): Step => ({ tool: 'resize_columns_rows', input: { sheet, rows, height } });
const title = (range: string, font = 'Newsreader'): Step => look(range, { bold: true, size: 18, font });
const header = (range: string, fill: string, sheet?: string): Step => look(range, { bold: true, fill, color: '#FFFFFF', vertical_align: 'middle' }, sheet);
const note = (range: string, sheet?: string): Step => look(range, { color: '#6B6A63' }, sheet);
const merge = (range: string, align?: 'left' | 'center' | 'right', sheet?: string): Step => ({ tool: 'merge_cells', input: { sheet, range, align } });
const freeze = (rows: number, columns = 0, sheet?: string): Step => ({ tool: 'freeze_panes', input: { sheet, rows, columns } });
const rule = (range: string, how: Record<string, unknown>, sheet?: string): Step => ({ tool: 'conditional_format', input: { sheet, range, ...how } });
const _ = null;

const budget: Template = {
  id: 'sheet-monthly-budget', format: 'sheet', name: 'Monthly budget', category: 'Personal',
  description: 'Planned against actual income and spending, with what is left over and your savings rate.',
  steps: [
    rename('Budget'),
    set('A1', [
      ['Monthly budget'],
      ['Month', '2027-01-01'],
      [],
      ['Income', 'Planned', 'Actual', 'Difference'],
      ['Salary', 4200, 4200], ['Freelance work', 600, 450], ['Other income', 100, 180],
      ['Total income', '=SUM(B5:B7)', '=SUM(C5:C7)'],
      [],
      ['Spending', 'Planned', 'Actual', 'Difference'],
      ['Rent', 1400, 1400], ['Groceries', 520, 563.4], ['Utilities', 180, 171.25], ['Transport', 140, 152], ['Insurance', 210, 210],
      ['Phone and internet', 85, 85], ['Eating out', 160, 204.5], ['Subscriptions', 45, 52.97], ['Savings', 600, 600],
      ['Total spending', '=SUM(B11:B19)', '=SUM(C11:C19)'],
      [],
      ['Left over', '=B8-B20', '=C8-C20', '=C22-B22'],
      ['Savings rate', '=B19/B8', '=C19/C8'],
      [],
      ['Difference is positive when the month went better than planned.'],
    ]),
    fill('D5:D8', '=C5-B5'),
    fill('D11:D20', '=B11-C11'),
    title('A1'),
    look('B2', { number_format: 'date', date_pattern: 'mmm yyyy', align: 'left', bold: true }),
    note('A2'), note('A25'),
    header('A4:D4', '#2D6A4F'), header('A10:D10', '#9A3412'),
    look('B4:D4', { align: 'right' }), look('B10:D10', { align: 'right' }),
    look('B5:D8', { number_format: 'currency' }), look('B11:D20', { number_format: 'currency' }), look('B22:D22', { number_format: 'currency' }),
    look('B23:C23', { number_format: 'percent', decimals: 1 }),
    look('A8:D8', { bold: true, border: 'top' }), look('A20:D20', { bold: true, border: 'top' }),
    look('A22:D22', { bold: true, fill: '#F0EEE6' }),
    wide('A', 210), wide('B:D', 118), tall('1', 36), tall('4', 28), tall('10', 28),
  ],
};

const TASKS: V[][] = [
  ['Audit current site content', 'Priya', 'High', 'Done', '2026-11-02', '2026-11-13', _, 1],
  ['Agree the page structure', 'Marcus', 'High', 'Done', '2026-11-09', '2026-11-20', _, 1],
  ['Set up the staging server', 'Tomás', 'Medium', 'Done', '2026-11-16', '2026-11-27', _, 1],
  ['Design system and components', 'Lena', 'High', 'In progress', '2026-11-16', '2026-12-23', _, 0.7],
  ['Write homepage copy', 'Priya', 'High', 'In progress', '2026-11-23', '2026-12-18', _, 0.6],
  ['Checkout integration', 'Marcus', 'High', 'In progress', '2026-12-01', '2027-01-08', _, 0.4],
  ['Product page templates', 'Lena', 'Medium', 'In progress', '2026-12-01', '2027-01-15', _, 0.3],
  ['Migrate blog posts', 'Tomás', 'Low', 'Not started', '2027-01-04', '2027-01-22', _, 0],
  ['Redirect map for old addresses', 'Tomás', 'Medium', 'Not started', '2027-01-11', '2027-01-20', _, 0],
  ['Accessibility review', 'Aisha', 'Medium', 'Not started', '2027-01-11', '2027-01-22', _, 0],
  ['User testing round', 'Aisha', 'Medium', 'Not started', '2027-01-18', '2027-01-29', _, 0],
  ['Launch checklist and go-live', 'Marcus', 'High', 'Not started', '2027-02-01', '2027-02-05', _, 0],
];
const tracker: Template = {
  id: 'sheet-project-tracker', format: 'sheet', name: 'Project tracker', category: 'Planning',
  description: 'Tasks with owner, priority, status and dates. Counts what is done and what is overdue as of today.',
  steps: [
    rename('Tasks'),
    set('A1', [
      ['Website relaunch'],
      [],
      ['Tasks', 'Done', 'Overdue', 'Progress'],
      ['=COUNTA(A7:A18)', '=COUNTIF(D7:D18,"Done")', '=COUNTIFS(D7:D18,"<>Done",F7:F18,"<"&TODAY())', '=AVERAGE(H7:H18)'],
      [],
      ['Task', 'Owner', 'Priority', 'Status', 'Start', 'Due', 'Days left', 'Done'],
      ...TASKS,
    ]),
    fill('G7:G18', '=IF(D7="Done","",F7-TODAY())'),
    title('A1'),
    note('A3:D3'), look('A4:D4', { bold: true, size: 16, align: 'left' }), look('D4', { number_format: 'percent' }),
    header('A6:H6', '#1E3A8A'),
    look('E7:F18', { number_format: 'date', date_pattern: 'd mmm yyyy', align: 'left' }),
    look('G6:H18', { align: 'right' }), look('H7:H18', { number_format: 'percent' }),
    look('A7:H18', { border: 'bottom' }),
    // The title runs across the table, the header stays in view, and the colours follow the status and the dates.
    merge('A1:H1'), freeze(6),
    rule('D7:D18', { rule: 'equal', value: 'Done', fill: '#DDEEE4', color: '#2D6A4F' }),
    rule('G7:G18', { rule: 'less', value: 0, color: '#B42318', bold: true }),
    wide('A', 250), wide('B:D', 104), wide('E:F', 112), wide('G:H', 88), tall('1', 36), tall('4', 34), tall('6', 28),
  ],
};

const invoice: Template = {
  id: 'sheet-invoice', format: 'sheet', name: 'Invoice', category: 'Finance',
  description: 'Line items with quantity and unit price, subtotal, tax and the total due. The due date follows the invoice date.',
  steps: [
    rename('Invoice'),
    set('A1', [
      ['Invoice'],
      ['Juniper & Pine Studio', _, _, 'Invoice no.', 'INV-2027-014'],
      ['14 Harbour Lane, Bristol BS1 5TT', _, _, 'Date', '2027-01-14'],
      ['studio@juniperpine.example', _, _, 'Due', '=E3+30'],
      [],
      ['Bill to'],
      ['Calder & Finch Ltd'],
      ['Accounts payable, 200 Queen Street, Leeds LS1 4AP'],
      [],
      ['Description', 'Quantity', 'Unit', 'Unit price', 'Amount'],
      ['Brand workshop, half day', 1, 'session', 950],
      ['Logo and identity design', 1, 'project', 2400],
      ['Website design, page templates', 8, 'page', 420],
      ['Illustration set', 6, 'piece', 180],
      ['Project management', 12, 'hour', 85],
      [],
      [],
      [_, _, _, 'Subtotal', '=SUM(E11:E16)'],
      [_, _, _, 'Tax rate', '20%'],
      [_, _, _, 'Tax', '=E18*E19'],
      [_, _, _, 'Total due', '=E18+E20'],
      [],
      ['Payment within 30 days by bank transfer. Thank you for your business.'],
    ]),
    fill('E11:E16', '=IF(B11="","",B11*D11)'),
    look('A1', { bold: true, size: 24, font: 'Newsreader' }),
    look('A2', { bold: true }), look('A7', { bold: true }),
    note('A3:A4'), note('A6'), note('A8'), note('D2:D4'), note('A23'),
    look('E2:E4', { align: 'right', bold: true }), look('E3:E4', { number_format: 'date', date_pattern: 'd mmm yyyy' }),
    header('A10:E10', '#3D3D3A'), look('B10:E10', { align: 'right' }), look('C10', { align: 'left' }),
    look('A11:E16', { border: 'bottom' }),
    look('D11:E16', { number_format: 'currency', currency_symbol: '£' }),
    look('E18', { number_format: 'currency', currency_symbol: '£' }), look('E20:E21', { number_format: 'currency', currency_symbol: '£' }),
    look('D18:D21', { align: 'right' }),
    look('D21:E21', { bold: true, size: 12, border: 'top', fill: '#F0EEE6' }),
    wide('A', 300), wide('B:C', 92), wide('D:E', 128), tall('1', 46), tall('10', 28), tall('21', 32),
  ],
};

const DEALS: V[][] = [
  ['Fleet tracking rollout', 'Alder Logistics', 'Dana', 'Negotiation', 48000, _, _, '2027-01-22'],
  ['Booking system upgrade', 'Brightwell Dental', 'Sam', 'Proposal', 18500, _, _, '2027-02-05'],
  ['Loyalty app', 'Copperline Cafés', 'Dana', 'Qualified', 26000, _, _, '2027-02-26'],
  ['Project portal', 'Dovetail Architects', 'Mei', 'Won', 32000, _, _, '2026-12-04'],
  ['Parent communication suite', 'Elmstone Schools Trust', 'Mei', 'Proposal', 54000, _, _, '2027-03-12'],
  ['Guest messaging', 'Fernbank Hotels', 'Sam', 'Lead', 22000, _, _, '2027-03-26'],
  ['Document automation', 'Greyfriars Legal', 'Dana', 'Negotiation', 39500, _, _, '2027-01-15'],
  ['Service reminders', 'Harrowgate Motors', 'Omar', 'Lost', 12000, _, _, '2026-11-20'],
  ['Subscriptions platform', 'Inkwell Press', 'Omar', 'Won', 27500, _, _, '2026-12-01'],
  ['Member check-in', 'Juno Fitness', 'Sam', 'Qualified', 15000, _, _, '2027-02-19'],
  ['Online store rebuild', 'Kestrel Outdoor', 'Mei', 'Proposal', 61000, _, _, '2027-02-12'],
  ['Patient intake forms', 'Larchmont Clinics', 'Omar', 'Lead', 30000, _, _, '2027-04-02'],
];
const pipeline: Template = {
  id: 'sheet-sales-pipeline', format: 'sheet', name: 'Sales pipeline', category: 'Sales',
  description: 'Deals by stage with a weighted forecast. The chance to close comes from a table on a second sheet.',
  steps: [
    rename('Pipeline'),
    { tool: 'manage_sheets', input: { action: 'add', name: 'Stages' } },
    set('A1', [['Stage', 'Chance to close'], ['Lead', 0.1], ['Qualified', 0.25], ['Proposal', 0.5], ['Negotiation', 0.75], ['Won', 1], ['Lost', 0], [], ['Change a chance here and every forecast on the Pipeline sheet follows.']], 'Stages'),
    header('A1:B1', '#6D28D9', 'Stages'), look('B2:B7', { number_format: 'percent' }, 'Stages'), note('A9', 'Stages'), wide('A', 150, 'Stages'), wide('B', 140, 'Stages'),
    set('A1', [
      ['Sales pipeline'],
      [],
      ['Open pipeline', 'Weighted forecast', 'Won', 'Win rate'],
      ['=SUMIFS(E7:E18,D7:D18,"<>Won",D7:D18,"<>Lost")', '=SUMIFS(G7:G18,D7:D18,"<>Won",D7:D18,"<>Lost")', '=SUMIF(D7:D18,"Won",E7:E18)', '=COUNTIF(D7:D18,"Won")/(COUNTIF(D7:D18,"Won")+COUNTIF(D7:D18,"Lost"))'],
      [],
      ['Deal', 'Company', 'Owner', 'Stage', 'Value', 'Chance', 'Weighted value', 'Expected close'],
      ...DEALS,
    ], 'Pipeline'),
    fill('F7:F18', '=VLOOKUP(D7,Stages!$A$2:$B$7,2,FALSE)', 'Pipeline'),
    fill('G7:G18', '=E7*F7', 'Pipeline'),
    title('A1'),
    note('A3:D3'), look('A4:D4', { bold: true, size: 16, align: 'left' }),
    look('A4:C4', { number_format: 'currency', decimals: 0 }), look('D4', { number_format: 'percent' }),
    header('A6:H6', '#6D28D9'), look('E6:H6', { align: 'right' }),
    look('E7:E18', { number_format: 'currency', decimals: 0 }), look('G7:G18', { number_format: 'currency', decimals: 0 }),
    look('F7:F18', { number_format: 'percent' }),
    look('H7:H18', { number_format: 'date', date_pattern: 'd mmm yyyy', align: 'right' }),
    look('A7:H18', { border: 'bottom' }),
    wide('A', 210), wide('B', 180), wide('C:D', 104), wide('E:F', 100), wide('G:H', 128), tall('1', 36), tall('4', 34), tall('6', 28),
  ],
};

const cashflow: Template = {
  id: 'sheet-cash-flow-forecast', format: 'sheet', name: '12-month cash flow forecast', category: 'Finance',
  description: 'Money in and out month by month, with the closing balance carried forward and growth set in one place.',
  steps: [
    rename('Cash flow'),
    set('A1', [
      ['12-month cash flow forecast'],
      ['Change the first month and the two rates at the bottom; every other month follows.'],
      [],
      [_, '2027-01-01'],
      ['Opening balance', 18000],
      [],
      ['Cash in'],
      ['Sales', 42000],
      ['Other income', 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500],
      ['Total cash in'],
      [],
      ['Cash out'],
      ['Payroll', 21000, 21000, 21000, 21000, 21000, 21000, 23500, 23500, 23500, 23500, 23500, 23500],
      ['Rent and utilities', 4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200],
      ['Marketing'],
      ['Software and tools', 1350, 1350, 1350, 1350, 1350, 1350, 1350, 1350, 1350, 1350, 1350, 1350],
      ['Taxes', 0, 0, 6500, 0, 0, 6500, 0, 0, 6500, 0, 0, 6500],
      ['Total cash out'],
      ['Net cash flow'],
      ['Closing balance'],
      [],
      ['Monthly sales growth', '3%'],
      ['Marketing as a share of sales', '8%'],
      ['Lowest closing balance', '=MIN(B20:M20)'],
    ]),
    set('N4', [['Total']]),
    fill('C4:M4', '=EDATE(B4,1)'),
    fill('C8:M8', '=ROUND(B8*(1+$B$22),0)'),
    fill('B10:M10', '=SUM(B8:B9)'),
    fill('B15:M15', '=ROUND(B8*$B$23,0)'),
    fill('B18:M18', '=SUM(B13:B17)'),
    fill('B19:M19', '=B10-B18'),
    fill('B20:M20', '=B5+B19'),
    fill('C5:M5', '=B20'),
    fill('N8:N10', '=SUM(B8:M8)'),
    fill('N13:N19', '=SUM(B13:M13)'),
    title('A1'), note('A2'),
    header('A4:N4', '#0F766E'), look('B4:N4', { number_format: 'date', date_pattern: 'mmm yyyy', align: 'right' }),
    look('B5:N20', { number_format: 'number', decimals: 0 }),
    look('A7', { bold: true, color: '#0F766E' }), look('A12', { bold: true, color: '#0F766E' }),
    look('A10:N10', { bold: true, border: 'top' }), look('A18:N18', { bold: true, border: 'top' }),
    look('A19:N19', { italic: true }),
    look('A20:N20', { bold: true, fill: '#DDEEE4', border: 'top' }),
    look('A5:N5', { fill: '#F0EEE6' }),
    look('N5:N20', { bold: true }),
    look('B24', { number_format: 'number', decimals: 0, bold: true }),
    note('A22:A24'),
    wide('A', 220), wide('B:N', 92), tall('1', 36), tall('4', 28),
    // The months and the closing balance are rows apart, so the chart takes them as two blocks. It sits under the table.
    { tool: 'add_chart', input: { range: 'A4:M4,A20:M20', type: 'area', title: 'Closing balance by month', legend: 'none', anchor: 'A26', width: 760, height: 280 } },
  ],
};

const okrs: Template = {
  id: 'sheet-okr-tracker', format: 'sheet', name: 'OKR tracker', category: 'Planning',
  description: 'Objectives and key results with start, target and current values. Progress and status are worked out for you.',
  steps: [
    rename('OKRs'),
    set('A1', [
      ['Team objectives, first quarter 2027'],
      [],
      ['Key results', 'Average progress', 'On track', 'Behind'],
      ['=COUNTA(B7:B15)', '=AVERAGE(G7:G15)', '=COUNTIF(H7:H15,"On track")', '=COUNTIF(H7:H15,"Behind")'],
      [],
      ['Objective', 'Key result', 'Owner', 'Start', 'Target', 'Current', 'Progress', 'Status'],
      ['Grow recurring revenue', 'Monthly recurring revenue, $ thousand', 'Dana', 180, 240, 221],
      [_, 'New paying customers', 'Dana', 0, 120, 71],
      [_, 'Customers lost each month, %', 'Sam', 4.2, 3, 3.4],
      ['Make the first week effortless', 'Setup finished in the first week, %', 'Mei', 52, 75, 68],
      [_, 'Days to a first project, median', 'Mei', 6, 2, 4.6],
      [_, 'Support requests per new account', 'Omar', 2.4, 1.2, 2.1],
      ['Build a team people recommend', 'Staff who would recommend us, %', 'Ines', 31, 50, 44],
      [_, 'Open roles filled', 'Ines', 0, 6, 2],
      [_, 'Managers through the coaching course', 'Omar', 0, 12, 12],
    ]),
    fill('G7:G15', '=IF(E7=D7,0,MAX(0,MIN(1,(F7-D7)/(E7-D7))))'),
    fill('H7:H15', '=IF(G7>=0.7,"On track",IF(G7>=0.4,"At risk","Behind"))'),
    title('A1'),
    note('A3:D3'), look('A4:D4', { bold: true, size: 16, align: 'left' }), look('B4', { number_format: 'percent' }),
    header('A6:H6', '#B4532E'), look('D6:G6', { align: 'right' }),
    look('A7:A15', { bold: true }),
    look('G7:G15', { number_format: 'percent' }),
    look('A9:H9', { border: 'bottom' }), look('A12:H12', { border: 'bottom' }), look('A15:H15', { border: 'bottom' }),
    wide('A', 230), wide('B', 270), wide('C', 90), wide('D:G', 84), wide('H', 100), tall('1', 36), tall('4', 34), tall('6', 28),
  ],
};

export const SHEET_TEMPLATES: Template[] = [budget, tracker, invoice, pipeline, cashflow, okrs];
