/** One in-flight read per subscription. Resume immediately when the tab returns.
 * The caller handles errors and ignores stale responses after unmount. */
export function visiblePoll(read: () => Promise<void>, delay: number) {
  let stopped = false, running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = async () => {
    clearTimeout(timer);
    if (stopped || running || document.visibilityState !== 'visible') return;
    running = true;
    try {
      await read();
    } finally {
      running = false;
      if (!stopped && document.visibilityState === 'visible') timer = setTimeout(poll, delay);
    }
  };
  document.addEventListener('visibilitychange', poll);
  void poll();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', poll);
  };
}
