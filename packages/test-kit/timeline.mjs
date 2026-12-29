// An explicit clock for test inputs. The host, Node and other tests retain
// their own clocks. Recurrences follow wall time, retries follow elapsed time.
function millis(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 8.64e15)
    throw new RangeError("Invalid milliseconds for " + label);
  return value;
}

function timing({ at, every, missed = "all", retryDelays = [] }) {
  millis(at, "at");
  if (every !== undefined && !millis(every, "every"))
    throw new RangeError("every must be positive");
  if (!["all", "latest", "skip"].includes(missed))
    throw new Error("Unknown missed schedule policy");
  if (!Array.isArray(retryDelays) || retryDelays.length > 32)
    throw new RangeError("Give up to 32 retry delays");
  return {
    at,
    every,
    missed,
    retryDelays: Array.from(retryDelays, (ms) => millis(ms, "retry")),
  };
}

export function createTimeline({ now = Date.UTC(2026, 0, 1) } = {}) {
  millis(now, "now");
  let elapsed = 0;
  let closed = false;
  let busy = false;
  const jobs = new Map();
  const retries = new Set();
  const issued = new WeakSet();

  function checkIdle() {
    if (closed) throw new Error("Test timeline disposed");
    if (busy) throw new Error("Test timeline already delivering");
  }

  async function drive(action) {
    checkIdle();
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
    }
  }

  function cancel(job) {
    if (jobs.get(job.id) !== job) return;
    jobs.delete(job.id);
    for (const retry of retries) {
      if (retry.job === job) retries.delete(retry);
    }
    job.controller.abort();
  }

  function schedule(id, options, run) {
    if (closed) throw new Error("Test timeline disposed");
    if (typeof id !== "string" || !id.trim() || id.length > 256)
      throw new Error("Invalid schedule ID");
    if (typeof run !== "function") throw new Error("Missing schedule handler");
    if (jobs.has(id)) throw new Error("Duplicate schedule ID " + id);
    if (jobs.size >= 256) throw new RangeError("Too many test schedules");
    const job = {
      id,
      ...timing(options),
      run,
      controller: new AbortController(),
    };
    jobs.set(id, job);
    return {
      signal: job.controller.signal,
      dispose: () => cancel(job),
    };
  }

  function move(ms) {
    const next = millis(now + ms, "wall time");
    elapsed = millis(elapsed + ms, "elapsed time");
    now = next;
  }

  // Consume missed slots once. Neither a backward wall-clock adjustment nor
  // a retry may rewind this cursor. An occurrence at exactly 'now' is on time.
  function catchUp(job) {
    const { at, every, missed } = job;
    if (at === undefined || at >= now || missed === "all") return;
    if (every !== undefined) {
      const slots = (now - at) / every;
      const count = missed === "skip" ? Math.ceil(slots) : Math.floor(slots);
      job.at = at + count * every;
    } else if (missed === "skip") {
      job.at = undefined;
    }
  }

  // Deterministic tie break: schedule registration order, then retry order.
  function nextEvent(remaining) {
    let next;
    for (const job of jobs.values()) {
      catchUp(job);
      if (job.at === undefined) continue;
      const delay = job.at - now;
      if (delay <= remaining && (!next || delay < next.delay))
        next = { delay, job, at: job.at, attempt: 1 };
    }
    for (const retry of retries) {
      const delay = retry.due - elapsed;
      if (delay <= remaining && (!next || delay < next.delay))
        next = { delay, ...retry, retry };
    }
    return next;
  }

  function delivery(job, at, attempt, duplicate) {
    const input = Object.freeze({
      schedule: job.id,
      key: job.id + "@" + at,
      scheduledAt: at,
      now,
      elapsed,
      attempt,
      duplicate,
      signal: job.controller.signal,
    });
    issued.add(input);
    return input;
  }

  function advance(ms = 0) {
    return drive(async () => {
      millis(ms, "advance");
      millis(now + ms, "wall time");
      const end = millis(elapsed + ms, "elapsed time");
      const calls = [];
      while (!closed) {
        const next = nextEvent(end - elapsed);
        if (!next) {
          move(end - elapsed);
          break;
        }
        if (calls.length >= 10000)
          throw new RangeError("Too many deliveries in one advance");
        const { job, delay, retry, at, attempt } = next;
        move(Math.max(delay, 0));
        if (retry) retries.delete(retry);
        else job.at = job.every === undefined ? undefined : at + job.every;
        const input = delivery(job, at, attempt, false);
        calls.push(input);
        try {
          await job.run(input);
        } catch (error) {
          const wait = job.retryDelays[attempt - 1];
          if (wait === undefined || input.signal.aborted) throw error;
          if (retries.size >= 4096)
            throw new RangeError("Too many outstanding retries");
          retries.add({
            job,
            at,
            attempt: attempt + 1,
            due: millis(elapsed + wait, "retry deadline"),
          });
        }
      }
      return Object.freeze(calls);
    });
  }

  // Replay exactly one input, optionally at a second consumer. This does not
  // acknowledge, retry or cancel the originally scheduled operation.
  function duplicate(input, run) {
    return drive(async () => {
      if (!issued.has(input) || input.signal.aborted)
        throw new Error("Unknown or cancelled delivery");
      const job = jobs.get(input.schedule);
      const copy = delivery(job, input.scheduledAt, input.attempt, true);
      await (run ?? job.run)(copy);
      return copy;
    });
  }

  return {
    get now() {
      return now;
    },
    get elapsed() {
      return elapsed;
    },
    schedule,
    advance,
    duplicate,
    sleep(ms) {
      checkIdle();
      move(millis(ms, "sleep"));
    },
    setTime(value) {
      checkIdle();
      now = millis(value, "wall time");
    },
    dispose() {
      closed = true;
      for (const job of jobs.values()) cancel(job);
    },
  };
}
