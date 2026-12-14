// One clock per tab. Independent deadlines keep slow endpoints from blocking the others.
type Job = {
  read: () => Promise<void>;
  delay: number | (() => number);
  background: () => boolean;
  due: number;
  running: boolean;
};
const jobs = new Set<Job>();
let timer: number | undefined;
const visible = () => document.visibilityState === 'visible';
const eligible = (job: Job) => visible() || job.background();

function schedule() {
  window.clearTimeout(timer);
  let next = Infinity;
  for (const job of jobs) if (!job.running && eligible(job)) next = Math.min(next, job.due);
  if (Number.isFinite(next)) timer = window.setTimeout(tick, Math.ceil(Math.max(0, next - performance.now())));
}

async function run(job: Job) {
  job.running = true;
  job.due = Infinity;
  try {
    await job.read();
  } finally {
    job.running = false;
    if (jobs.has(job)) {
      // A refresh requested during the read queues a single immediate follow-up.
      if (job.due === Infinity) {
        job.due = performance.now() + (typeof job.delay === 'number' ? job.delay : job.delay());
      }
      schedule();
    }
  }
}

function tick() {
  const now = performance.now();
  for (const job of jobs) {
    if (!job.running && job.due <= now && eligible(job)) void run(job);
  }
  schedule();
}

function resume() {
  if (visible()) for (const job of jobs) if (!job.running && Number.isFinite(job.due)) job.due = 0;
  schedule();
}

export function subscribePoll(read: Job['read'], delay: Job['delay'], background = () => false, initialDelay = 0) {
  const job: Job = {read, delay, background, due: performance.now() + initialDelay, running: false};
  if (!jobs.size) {
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', resume);
  }
  jobs.add(job);
  schedule();
  return {
    refresh() {
      if (!jobs.has(job)) return;
      job.due = 0;
      schedule();
    },
    stop() {
      jobs.delete(job);
      if (!jobs.size) {
        document.removeEventListener('visibilitychange', resume);
        window.removeEventListener('online', resume);
        window.removeEventListener('pageshow', resume);
      }
      schedule();
    },
  };
}

export function visiblePoll(read: Job['read'], delay: number, initialDelay = 0) {
  return subscribePoll(read, delay, undefined, initialDelay).stop;
}
