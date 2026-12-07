import * as XLSX from 'xlsx';

export function readSpreadsheet(bytes: ArrayBuffer): Record<string, unknown>[] {
  const workbook = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetRows: 2002 });
  const rows: Record<string, unknown>[] = [];
  for (const name of workbook.SheetNames) {
    rows.push(...XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[name]).map((row, i) => ({ ...row, __sheet: name, __row: typeof row.__rowNum__ === 'number' ? row.__rowNum__ + 1 : i + 2 })));
    if (rows.length > 2000) throw new Error('Import up to 2,000 questions at a time. Split this spreadsheet into smaller files.');
  }
  if (!rows.length) throw new Error('This spreadsheet has no question rows.');
  return rows;
}

export function spreadsheetTemplate(): ArrayBuffer {
  const rows = [
    { Section: 'Section 1', 'Round Type': 'Standard', Question: 'Which ocean is the largest?', 'Option 1':'Atlantic', 'Option 2':'Pacific', 'Option 3':'Indian', 'Option 4':'Arctic', 'Correct Option':2, 'Time Limit':15, Points:1000, Category:'Geography', Explanation:'The Pacific is the largest ocean.', 'Section Cover URL':'', 'Image URL':'', 'Audio URL':'', 'Audio Start':0, 'Audio End':'', 'Audio Loop':'yes' },
    { Section: 'Bonus Round', 'Round Type': 'Bonus', Question: 'How many milliseconds are in one second?', 'Option 1':'10', 'Option 2':'100', 'Option 3':'1,000', 'Option 4':'10,000', 'Correct Option':3, 'Time Limit':20, Points:7500, Category:'Science', Explanation:'There are 1,000 milliseconds in a second.', 'Section Cover URL':'', 'Image URL':'', 'Audio URL':'', 'Audio Start':0, 'Audio End':'', 'Audio Loop':'yes' },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Questions');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
}
