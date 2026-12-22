import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import https from 'node:https';

const origin = new URL('https://notes.hexaops.ir');
const sessionPath = '/api/auth/session';
const limit = 1024 * 1024;

export function sessionCookieHeader(session, now = Date.now() / 1000) {
  assert(Array.isArray(session.cookies));
  const cookies = session.cookies.filter(cookie => {
    const domain = cookie.domain.startsWith('.')
      ? cookie.domain.slice(1)
      : cookie.domain;
    const matchesDomain = origin.hostname === domain ||
      (cookie.domain.startsWith('.') && origin.hostname.endsWith('.' + domain));
    const matchesPath = sessionPath === cookie.path ||
      (sessionPath.startsWith(cookie.path) &&
        (cookie.path.endsWith('/') || sessionPath[cookie.path.length] === '/'));
    return matchesDomain && matchesPath &&
      (cookie.expires === -1 || cookie.expires > now);
  });
  assert(cookies.length > 0);
  return cookies.map(cookie => {
    assert(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(cookie.name));
    assert(typeof cookie.value === 'string' && !/[\x00-\x20\x7f;,]/.test(cookie.value));
    return `${cookie.name}=${cookie.value}`;
  }).join('; ');
}

function publicProbe(cookie, expectedId) {
  return new Promise(resolve => {
    const started = performance.now();
    const timings = {};
    const elapsed = () => Math.round(performance.now() - started);
    let settled = false;
    let request;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ transport: 'public-https-new-connection', protocol: 'HTTP/1.1', elapsed: elapsed(), timings, ...result });
    };
    const timer = setTimeout(() => {
      finish({ failed: true, reason: 'timeout' });
      request?.destroy();
    }, 10000);
    request = https.get(new URL(sessionPath, origin), {
      agent: false,
      headers: { Cookie: cookie, Accept: 'application/json' },
    }, response => {
      timings.firstByte = elapsed();
      let bytes = 0;
      const chunks = [];
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > limit) {
          finish({ failed: true, reason: 'response-limit' });
          response.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', () => finish({ failed: true, reason: 'response-error' }));
      response.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          finish({ status: response.statusCode, accountMatches: body.user?.id === expectedId });
        } catch {
          finish({ status: response.statusCode, failed: true, reason: 'non-json-response' });
        }
      });
    });
    request.on('socket', socket => {
      socket.once('lookup', () => { timings.dns = elapsed(); });
      socket.once('connect', () => { timings.tcp = elapsed(); });
      socket.once('secureConnect', () => {
        timings.tls = elapsed();
        timings.certificateAuthorized = socket.authorized;
      });
    });
    request.on('error', error => {
      const reason = ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'].includes(error.code)
        ? error.code : 'request-error';
      finish({ failed: true, reason });
    });
  });
}

const remoteScript = `import json, socket, sys, time, urllib.error, urllib.request
started = time.monotonic()
result = {"transport": "origin-loopback-over-ssh"}
try:
    if socket.gethostname() != "app-notes-1":
        raise RuntimeError("Wrong host")
    payload = json.load(sys.stdin)
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, request, response, code, message, headers, destination):
            return None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    request = urllib.request.Request("http://127.0.0.1:6806/api/auth/session", headers={"Host": "notes.hexaops.ir", "Cookie": payload["cookie"], "Accept": "application/json"})
    with opener.open(request, timeout=8) as response:
        body = response.read(1048577)
        if len(body) > 1048576:
            raise RuntimeError("Response limit")
        session = json.loads(body)
        result.update(status=response.status, accountMatches=(session.get("user") or {}).get("id") == payload["expectedId"])
except urllib.error.HTTPError as error:
    result.update(failed=True, status=error.code, reason="http-error")
except Exception:
    result.update(failed=True, reason="origin-probe-error")
result["elapsed"] = round((time.monotonic() - started) * 1000)
print(json.dumps(result))`;

function originProbe(cookie, expectedId) {
  return new Promise(resolve => {
    const started = performance.now();
    const command = 'python3 -c ' + "'" + remoteScript.replaceAll("'", "'\\''") + "'";
    const child = spawn('ssh', [
      '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
      '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=5',
      '-o', 'ServerAliveCountMax=1', 'debian@172.20.1.120', command,
    ], { stdio: ['pipe', 'pipe', 'ignore'] });
    let settled = false;
    let bytes = 0;
    const chunks = [];
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ transport: 'origin-loopback-over-ssh', elapsed: Math.round(performance.now() - started), ...result });
    };
    const timer = setTimeout(() => {
      finish({ failed: true, reason: 'ssh-timeout' });
      child.kill('SIGKILL');
    }, 12000);
    child.stdin.on('error', () => {});
    child.on('error', () => finish({ failed: true, reason: 'ssh-start-error' }));
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > 4096) {
        finish({ failed: true, reason: 'ssh-output-limit' });
        child.kill('SIGKILL');
        return;
      }
      chunks.push(chunk);
    });
    child.on('close', code => {
      if (settled) return;
      try {
        assert.equal(code, 0);
        const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        assert.equal(result.transport, 'origin-loopback-over-ssh');
        assert(typeof result.accountMatches === 'boolean' || result.failed === true);
        const sanitized = {};
        if (Number.isInteger(result.status)) sanitized.status = result.status;
        if (Number.isFinite(result.elapsed)) sanitized.originElapsed = result.elapsed;
        if (typeof result.accountMatches === 'boolean') sanitized.accountMatches = result.accountMatches;
        if (result.failed === true) sanitized.failed = true;
        if (['origin-probe-error', 'http-error'].includes(result.reason)) sanitized.reason = result.reason;
        finish(sanitized);
      } catch {
        finish({ failed: true, reason: 'ssh-probe-error' });
      }
    });
    child.stdin.end(JSON.stringify({ cookie, expectedId }));
  });
}

export async function probeProductionSession(session, expectedId) {
  assert.match(expectedId, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
  const cookie = sessionCookieHeader(session);
  return Promise.all([publicProbe(cookie, expectedId), originProbe(cookie, expectedId)]);
}
