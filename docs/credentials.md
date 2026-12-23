# Credentials and sign-in

`ctx.secrets` keeps tokens and keys. `ctx.auth` signs people in to another service. `ctx.ui.openExternal` opens a page in the browser. [secrets.d.ts](../packages/api/types/secrets.d.ts) and [auth.d.ts](../packages/api/types/auth.d.ts) have the exact rules.

## Where to keep what

| Place                                      | Who can read it                              | Credentials |
| ------------------------------------------ | -------------------------------------------- | ----------- |
| `ctx.secrets`                              | This plugin, for one account on this device  | Yes         |
| `ctx.storage.device`, "user" settings      | Anyone with access to the browser profile    | No          |
| `ctx.storage.workspace`, "workspace" settings, records | Every member of the workspace    | Never       |

On desktop and Android, secrets are encrypted with a key from the operating system. In browsers, on iOS and on Linux without a keyring they are not; `ctx.secrets.protection` is then `"browser"`. Neither protects them from another installed plugin, because plugins share the app's rights.

## Sign in with OAuth

Declare `net` for the sign-in and `storage` for the tokens, name the provider in `hosts`, and add `onStartup` to `activation` so that a sign-in can finish after a restart.

```ts
import type { AccountSecrets, AuthorizeResult, PluginContext } from "@affine-ext/api";

const provider = "https://login.example.org";
const client = "your-public-client-id";

async function requestTokens(
  ctx: PluginContext,
  secrets: AccountSecrets,
  body: Record<string, string>,
) {
  const response = await ctx.net.fetch(`${provider}/token`, {
    method: "POST",
    credentials: "omit",
    body: new URLSearchParams({ client_id: client, ...body }),
  });
  if (!response.ok) {
    throw new Error(`Token request failed: ${response.status}`);
  }
  await secrets.set("tokens", await response.text());
}

async function finish(ctx: PluginContext, result: AuthorizeResult) {
  const { params, redirectUri, codeVerifier, secrets } = result;
  if (!params.code || !codeVerifier) {
    ctx.ui.notify(params.error_description ?? "The sign-in was refused.");
    return;
  }
  await requestTokens(ctx, secrets, {
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
}

export function activate(ctx: PluginContext) {
  ctx.auth.onDidResume((result) => finish(ctx, result).catch(ctx.log.error));
}

// Call this directly in a click handler.
export async function connect(ctx: PluginContext) {
  const url = new URL(`${provider}/authorize`);
  url.search = String(
    new URLSearchParams({ client_id: client, response_type: "code", scope: "tasks" }),
  );
  await finish(ctx, await ctx.auth.authorize({ url: url.href }));
}

// Assumes that every token response has a refresh token.
export function refresh(ctx: PluginContext) {
  // Before the first await: this refresh belongs to the account active now.
  const secrets = ctx.secrets.pin();
  const renew = async () => {
    const saved = await secrets.get("tokens");
    if (saved) {
      await requestTokens(ctx, secrets, {
        grant_type: "refresh_token",
        refresh_token: JSON.parse(saved).refresh_token,
      });
    }
  };
  // One tab at a time, because many providers accept a refresh token once.
  // Browsers have no locks on a server without HTTPS.
  return navigator.locks
    ? navigator.locks.request(`${ctx.plugin.id}:refresh`, renew)
    : renew();
}
```

On desktop, Android and iOS, people can open another account's workspace while the plugin waits for the provider. From then on `ctx.secrets` holds the other account's values. Save what a request returns through the secrets it began with: `result.secrets` after a sign-in, and `ctx.secrets.pin()` for anything else.

If your plugin has AI tools, `ctx.secrets` rejects every call with `permission_denied` while one of them runs, also calls from the rest of the plugin. Pinned secrets still accept `set()` and `delete()` and save when the tool is over, so a tool cannot make the examples above lose a new token. Reading does not wait. If `refresh()` rejects with `permission_denied`, it has not used the refresh token yet, and you can call it again a few seconds later. Do not await a pinned write inside a tool.

The provider's token endpoint must allow requests from the app's origin (CORS). Every web server and the iOS app have their own origin. The desktop and Android apps do not need it. Without CORS the request fails with `unavailable`; exchange the code through a server of yours instead. An AFFiNE page on HTTPS cannot call plain HTTP addresses.

Register `ctx.auth.redirectUri` with the provider:

- **Web:** `https://<server>/plugin-callback.html`. Every AFFiNE server has its own address, so people who host their own may need their own client ID. Ask for it in your settings.
- **Desktop and mobile apps:** `affine://plugin/<plugin ID>/callback`.

Some providers accept only https addresses. Host a small page that sends the browser on to the app with its whole query, register that page, and pass it as `redirectUri`:

```html
<script>
  // Only ever redirect to your own plugin.
  location.replace("affine://plugin/org.example.tasks/callback" + location.search);
</script>
```

The page sees the one-time code but not the PKCE verifier, so it cannot use the code by itself.
