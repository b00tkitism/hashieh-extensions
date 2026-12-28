import type { PluginContext } from "@hashieh-ext/api";

import { createSync } from "./sync";

const text = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function activate(ctx: PluginContext) {
  const client = createSync(ctx);
  const { ui, log } = ctx;

  // Needs no server of ours and no address that a webhook could call. If the
  // service is busy, the host waits as long as the error says.
  ctx.tasks.every(
    "sync",
    { minutes: 5, runOnStart: true, requiresOnline: true, timeoutMs: 60_000 },
    async (signal) => {
      if (await client.connected()) await client.sync(signal);
    },
  );

  async function syncNow() {
    try {
      await client.sync();
    } catch (error) {
      // The user has just entered or removed a token.
      if (error instanceof Error && error.name === "AbortError") return;
      ui.notify(text(error), { kind: "error" });
    }
  }
  ctx.commands.register("tasks-sync.sync", syncNow);

  ctx.commands.register("tasks-sync.open", () => {
    ui.openPanel(
      "Tasks",
      (body) => {
        const draw = () => {
          body.replaceChildren(
            ...client.list().map((task) => {
              const row = document.createElement("label");
              row.style.display = "block";
              const box = document.createElement("input");
              box.type = "checkbox";
              box.checked = task.done;
              box.onchange = () => {
                client.toggle(task.id, box.checked);
                syncNow().catch(log.error);
              };
              row.append(box, ` ${task.title}`);
              if (task.state === "waiting") row.append(" (not sent yet)");
              if (task.state === "conflict" || task.state === "refused") {
                const conflict = task.state === "conflict";
                row.append(conflict ? " (changed elsewhere) " : " (refused) ");
                for (const [keep, label] of [
                  ["mine", conflict ? "Keep mine" : "Try again"],
                  ["theirs", conflict ? "Use the other" : "Discard"],
                ] as const) {
                  const button = document.createElement("button");
                  button.textContent = label;
                  button.onclick = () => {
                    client.resolve(task.id, keep);
                    syncNow().catch(log.error);
                  };
                  row.append(button);
                }
              }
              return row;
            }),
          );
          if (!body.childElementCount) {
            body.textContent =
              "No tasks. Enter an access token under Settings → Plugins.";
          }
        };
        draw();
        return client.onDidChange(draw);
      },
      { presentation: "auto" },
    );
  });

  ui.slots.register("settings", (el) => {
    const form = document.createElement("form");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "password";
    input.autocomplete = "off";
    input.required = true;
    label.append("Access token ", input);
    const save = document.createElement("button");
    save.textContent = "Connect";
    const leave = document.createElement("button");
    leave.type = "button";
    leave.textContent = "Disconnect";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    form.append(label, save, leave, status);
    const run = async (action: () => Promise<void>, done: string) => {
      try {
        await action();
        status.textContent = done;
      } catch (error) {
        status.textContent = text(error);
      }
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      const token = input.value;
      // Never show it again.
      input.value = "";
      void run(async () => {
        await client.connect(token);
        await client.sync();
      }, "Connected.");
    };
    leave.onclick = () =>
      void run(client.disconnect, "The token and the tasks are deleted here.");
    el.append(form);
    return { dispose: () => form.remove() };
  });

  return client;
}
