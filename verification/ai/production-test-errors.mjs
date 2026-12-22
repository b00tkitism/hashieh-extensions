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
