import assert from 'node:assert/strict';

const phases = new Set(['worker-initialize', 'normal-server-start']);
const stages = new Set(['native-verify', 'environment', 'prelude', 'module-import', 'http-listen']);

export function waitForCandidateServer(child, { report = () => {}, timeoutMs = 300000 } = {}) {
  assert(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 300000);
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let stage = 'process-launch';
    let settled = false;
    let timer;
    const finish = (code, details = {}) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.off('message', onMessage);
      child.off('error', onError);
      child.off('exit', onExit);
      const outcome = { phase: 'candidate-startup', stage, elapsedMs: Math.round(performance.now() - started), ...details };
      if (code) {
        report({ ...outcome, failed: true, code });
        reject(Object.assign(new Error(code), { code, stage }));
      } else {
        report({ ...outcome, ready: true });
        resolve();
      }
    };
    const onMessage = message => {
      if (!phases.has(message?.phase)) return;
      stage = stages.has(message.stage) ? message.stage : message.phase;
      if (message.failed === true) {
        finish('CANDIDATE_INITIALIZATION_FAILED');
      } else if (message.phase === 'normal-server-start' && message.ready === true) {
        finish();
      } else {
        report({ phase: 'candidate-startup', stage, pending: true, elapsedMs: Math.round(performance.now() - started) });
      }
    };
    const onError = () => finish('CANDIDATE_PROCESS_ERROR');
    const onExit = (exitCode, signal) => finish('CANDIDATE_PROCESS_EXITED', {
      exitCode: Number.isInteger(exitCode) ? exitCode : null,
      signal: typeof signal === 'string' && /^SIG[A-Z]+$/.test(signal) ? signal : null,
    });
    child.on('message', onMessage);
    child.once('error', onError);
    child.once('exit', onExit);
    timer = setTimeout(() => finish('CANDIDATE_STARTUP_TIMEOUT'), timeoutMs);
    if (child.exitCode != null || child.signalCode != null) onExit(child.exitCode, child.signalCode);
  });
}
