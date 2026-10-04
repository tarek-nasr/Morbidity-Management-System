/**
 * Awaits a promise and logs how long it took to the browser console, e.g.
 * "[MorbidityOS] Registry: cases — 842 ms". Used to see which Dataverse call is slow.
 */
export async function timed<T>(label: string, promise: Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await promise;
  } finally {
    console.info(`[MorbidityOS] ${label} — ${Math.round(performance.now() - start)} ms`);
  }
}
