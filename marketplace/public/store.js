const $ = (selector) => document.querySelector(selector);
const login = $("#login"),
  store = $("#store"),
  message = $("#message"),
  token = $("#token");
const search = $("#search"),
  scope = $("#scope"),
  list = $("#items");
let secret = "",
  target = "web",
  model,
  busy = false;
const icons = {
  excalidraw: "▧",
  graph: "∴",
  annotations: "✎",
  flashcards: "▱",
  "block-index": "#",
  linked: "↗",
  workbench: "☷",
};

function render() {
  const android = target === "android";
  const feed = android ? "Android add-ons" : "the shared catalog";
  const path = android ? "/plugins/" : "/web/plugins/";
  const secure = location.protocol === "https:";
  $("#description").textContent = android
    ? "This separate feed supports older Android clients. Manage bundled plugins on the device."
    : "Publishing makes a plugin available. In Settings → Plugins → Add plugin, enter the HTTPS catalog URL and choose Save and reload. Return to Plugins and choose Install for each plugin you want.";
  $("#catalog-url").textContent = secure
    ? location.origin + path
    : `Use your public HTTPS hostname with the path ${path}`;
  for (const tab of document.querySelectorAll("nav button")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.target === target));
  }
  list.replaceChildren();
  for (const item of [...model.items].sort(
    (a, b) =>
      Number(b.id === "ir.abnoos.graph") - Number(a.id === "ir.abnoos.graph") ||
      a.name.localeCompare(b.name),
  )) {
    if (!item.feeds.includes(target)) {
      continue;
    }
    const status =
      android && item.bundled
        ? "bundled"
        : (model.state[target][item.id] ?? "removed");
    if (scope.value !== "all" && status !== scope.value) {
      continue;
    }
    if (
      ![item.name, item.description, item.id]
        .join(" ")
        .toLowerCase()
        .includes(search.value.trim().toLowerCase())
    ) {
      continue;
    }
    const card = $("template").content.firstElementChild.cloneNode(true);
    card.querySelector("h2").textContent = item.name;
    card.querySelector("p").textContent = item.description ?? "";
    card.querySelector(".symbol").textContent =
      icons[item.id.split(".").at(-1)] ?? "+";
    const actions = card.querySelector(".actions");
    const change = (name, next, primary = false) => {
      const button = document.createElement("button");
      button.textContent = name;
      if (primary) {
        button.className = "primary";
      }
      button.onclick = () => {
        if (
          next === "removed" &&
          !confirm(
            `Uninstall ${item.name} from ${feed}? Settings and synced notes will be preserved.`,
          )
        ) {
          return;
        }
        if (
          status === "removed" &&
          !confirm(
            `Install ${item.name} ${item.version} in ${feed}? This code can read documents. Only install reviewed extensions.`,
          )
        ) {
          return;
        }
        request(
          { target, id: item.id, status: next, revision: model.revision },
          `${item.name}: ${next}. Reload clients using ${feed} online.`,
        );
      };
      actions.append(button);
      return button;
    };
    if (status === "bundled") {
      actions.textContent = "Included in APK";
    } else if (status === "removed") {
      change("Install", "enabled", true);
    } else {
      const toggle = change(
        status === "enabled" ? "Enabled" : "Disabled",
        status === "enabled" ? "disabled" : "enabled",
      );
      toggle.className = "toggle";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(status === "enabled"));
      toggle.setAttribute("aria-label", item.name);
      change("Uninstall", "removed");
    }
    const details = card.querySelector("dl");
    for (const [label, text] of [
      ["Package", `${item.id} · ${item.version} · ${item.tier}`],
      ["Host API", item.apiVersion],
      ["Older clients", item.previousVersion],
      ["Changes", item.changelog],
      ["Platforms", item.platforms.join(", ")],
      ["Permissions", ["Document read", ...item.capabilities].join(", ")],
      [
        "Requires",
        Object.entries(item.dependencies)
          .map(([id, v]) => `${id} ${v}`)
          .join(", ") || "No other plugins",
      ],
      [
        "Optional",
        Object.entries(item.optionalDependencies ?? {})
          .map(([id, v]) => `${id} ${v}`)
          .join(", "),
      ],
      ["ZIP SHA-256", item.zipSha256],
    ]) {
      if (!text) {
        continue;
      }
      const key = document.createElement("dt"),
        value = document.createElement("dd");
      key.textContent = label;
      value.textContent = text;
      details.append(key, value);
    }
    const download = card.querySelector("a");
    if (item.platforms.includes("desktop")) {
      download.href = `/download/${item.id}.zip`;
    } else {
      download.remove();
    }
    list.append(card);
  }
  if (!list.children.length) {
    list.textContent = "No matching extensions.";
  }
}

function lock() {
  secret = "";
  model = undefined;
  list.replaceChildren();
  login.hidden = false;
  store.hidden = $("#lock").hidden = true;
  message.textContent = "";
  token.value = "";
}
async function request(change, success = "") {
  if (busy) {
    return;
  }
  busy = true;
  store.inert = login.inert = $("#lock").disabled = true;
  message.textContent = "";
  try {
    const response = await fetch("/api/selection", {
      signal: AbortSignal.timeout(15000),
      method: change ? "PUT" : "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + secret,
        "Content-Type": "application/json",
      },
      body: change ? JSON.stringify(change) : undefined,
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        lock();
      }
      throw Error(result.error);
    }
    model = result;
    store.hidden = $("#lock").hidden = false;
    login.hidden = true;
    render();
    message.textContent = success;
  } catch (error) {
    if (!model) {
      secret = "";
    }
    message.textContent =
      error.name === "TimeoutError"
        ? "The marketplace did not respond. Refresh before retrying a change."
        : error.message;
  } finally {
    store.inert = login.inert = $("#lock").disabled = busy = false;
  }
}
login.onsubmit = (e) => {
  e.preventDefault();
  if (!window.isSecureContext) {
    message.textContent = "Use HTTPS or localhost to sign in.";
    return;
  }
  secret = token.value.trim();
  token.value = "";
  request();
};
$("#lock").onclick = lock;
$("#refresh").onclick = () => request();
for (const tab of document.querySelectorAll("nav button")) {
  tab.onclick = () => {
    target = tab.dataset.target;
    scope.value = "all";
    message.textContent = "";
    render();
  };
}
scope.onchange = search.oninput = render;
