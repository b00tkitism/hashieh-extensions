import type { AuthorizeResult } from "@hashieh-ext/api";

import { cannot, show, type Area } from "./common";

const describe = (result: AuthorizeResult) =>
  `Signed in with ${show(Object.keys(result.params))} at ${result.redirectUri}, verifier ${result.codeVerifier ? "yes" : "no"}, ${result.secrets ? "with" : "without"} a safe place for the answer.`;

export const network: Area = {
  id: "network",
  title: "Internet and sign-in",
  demos: [
    {
      id: "network.fetch",
      title: "Talk to a web service",
      sentence:
        "A plugin can fetch from and keep a live connection to servers it named up front.",
      needs: ["net"],
      covers: [
        "PluginContext.net",
        "Network.mode",
        "Network.fetch",
        "Network.connect",
        "capability net",
      ],
      async run({ ctx, say, keep, signal }) {
        say(`Requests go through the ${ctx.net.mode}.`);
        const limit = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
        try {
          const reply = await ctx.net.fetch("https://example.com/", {
            signal: limit,
          });
          say(`example.com answered ${reply.status}.`);
          const socket = keep(
            await ctx.net.connect("wss://echo.websocket.org/", {
              signal: limit,
            }),
          );
          socket.close();
          return "Opened and closed a live connection.";
        } catch (error) {
          return cannot(
            `This copy cannot reach the internet: ${(error as Error).message}`,
          );
        }
      },
    },
    {
      id: "network.signin",
      title: "Sign in to another service",
      sentence:
        "A plugin can open a service's sign-in page and get the answer back safely.",
      needs: ["net", "storage"],
      covers: [
        "PluginContext.auth",
        "Auth.redirectUri",
        "Auth.authorize",
        "Auth.onDidResume",
        "AuthorizeResult.params",
        "AuthorizeResult.redirectUri",
        "AuthorizeResult.codeVerifier",
        "AuthorizeResult.secrets",
      ],
      async run({ ctx, say, keep, signal }) {
        keep(ctx.auth.onDidResume((result) => ctx.ui.notify(describe(result))));
        say(`The service would send you back to ${ctx.auth.redirectUri}.`);
        try {
          const result = await ctx.auth.authorize({
            url: "https://example.com/authorize?client_id=showcase",
            pkce: true,
            // Only because this page never answers. Give a real sign-in no time
            // limit: people look for passwords and wait for codes.
            signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
          });
          return describe(result);
        } catch (error) {
          return cannot(
            `No sign-in happened, as example.com has no sign-in page: ${(error as Error).message}`,
          );
        }
      },
    },
    {
      id: "network.open",
      title: "Open a web page",
      sentence: "A plugin can open a web address in your browser.",
      covers: ["ExternalUI.openExternal"],
      run({ ctx }) {
        ctx.ui.openExternal("https://example.com/");
        return "Asked the browser to open example.com.";
      },
    },
  ],
};
