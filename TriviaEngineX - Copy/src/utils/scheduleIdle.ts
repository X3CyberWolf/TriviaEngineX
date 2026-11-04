// Optional work waits until the page is interactive and never blocks a join.
export function scheduleIdle(task: () => void, timeout = 1500): () => void {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(task, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(task, 150);
  return () => clearTimeout(id);
}
