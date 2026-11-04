function request<T>(worker: Worker, message: unknown, transfers: Transferable[] = []): Promise<T> {
  return new Promise((resolve, reject) => {
    worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data);
    worker.onerror = () => reject(new Error('The spreadsheet reader could not start. Please try again.'));
    worker.postMessage(message, transfers);
  });
}
export async function importSpreadsheets(files: File[]): Promise<Record<string, unknown>[]> {
  const worker = new Worker(new URL('../workers/spreadsheet.worker.ts', import.meta.url), { type: 'module' });
  const rows: Record<string, unknown>[] = [];
  try {
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a spreadsheet smaller than 10 MB.');
      const bytes = await file.arrayBuffer();
      const result = await request<{ rows: Record<string, unknown>[] }>(worker, { operation: 'import', bytes }, [bytes]);
      rows.push(...result.rows);
      if (rows.length > 2000) throw new Error('A quiz supports up to 2,000 questions. Import fewer rows.');
    }
    return rows;
  } finally { worker.terminate(); }
}
export async function downloadSpreadsheetTemplate() {
  const worker = new Worker(new URL('../workers/spreadsheet.worker.ts', import.meta.url), { type: 'module' });
  try {
    const result = await request<{ bytes: ArrayBuffer }>(worker, { operation: 'template' });
    const url = URL.createObjectURL(new Blob([result.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'xenos_sections_quiz_template.xlsx'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally { worker.terminate(); }
}
