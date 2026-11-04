import { readSpreadsheet, spreadsheetTemplate } from '../utils/spreadsheetData';

self.onmessage = event => {
  try {
    if (event.data.operation === 'template') {
      const bytes = spreadsheetTemplate();
      self.postMessage({ bytes }, { transfer: [bytes] });
    } else self.postMessage({ rows: readSpreadsheet(event.data.bytes) });
  } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'This spreadsheet could not be opened.' }); }
};
