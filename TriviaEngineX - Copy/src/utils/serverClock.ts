// Anchor server time to a monotonic clock; changing a phone's wall clock has no effect.
export function createServerClock(monotonic: () => number, initialWallTime: number) {
  let anchor = initialWallTime - monotonic();
  let samples: { rtt: number; anchor: number; taken: number }[] = [];
  let synchronised = false;
  return {
    now: () => anchor + monotonic(),
    observe(serverNow: number) { if (!synchronised && Number.isFinite(serverNow)) anchor = serverNow - monotonic(); },
    sync(clientSentAt: number, serverReceivedAt: number, serverSentAt: number) {
      const received = monotonic();
      const rtt = received - clientSentAt - Math.max(0, serverSentAt - serverReceivedAt);
      if (![rtt, serverSentAt].every(Number.isFinite) || rtt < 0 || rtt > 10000) return;
      samples = samples.filter(sample => received - sample.taken < 90000);
      samples.push({ rtt, anchor: serverSentAt + rtt / 2 - received, taken: received });
      samples = samples.slice(-6);
      anchor = samples.reduce((best, sample) => sample.rtt < best.rtt ? sample : best).anchor;
      synchronised = true;
    },
  };
}
export const serverClock = createServerClock(() => performance.now(), Date.now());
export const getServerNow = serverClock.now;
