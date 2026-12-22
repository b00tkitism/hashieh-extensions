const errorTypes = new Set([
  'Error',
  'AssertionError',
  'TimeoutError',
  'TypeError',
  'SyntaxError',
  'RangeError',
]);

export function installPrivateFailureHandler(operation) {
  process.on('uncaughtException', error => {
    console.error(
      JSON.stringify({
        operation,
        errorType: errorTypes.has(error?.name) ? error.name : 'Error',
        detailsWithheld: true,
      })
    );
    process.exit(1);
  });
}

export function summarizeBrowserFailure(error, secrets = []) {
  let summary = String(error?.message ?? 'Browser check failed')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')[0];
  for (const secret of secrets) {
    if (secret) summary = summary.replaceAll(secret, '[private]');
  }
  if (/\b(?:cookie|authorization|set-cookie)\s*:/i.test(summary)) return 'Browser request failed; private headers withheld';
  return summary.slice(0, 400);
}
