const $ = (selector) => document.querySelector(selector);
const login = $("#login"),
  store = $("#store"),
  message = $("#message"),
  token = $("#token");
const search = $("#search"),
  scope = $("#scope"),
  list = $("#items");
let secret = "",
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
  const path = "/web/plugins/";
  const secure = location.protocol === "https:";
  $("#catalog-url").textContent = secure
    ? location.origin + path
    : `Use your public HTTPS hostname with the path ${path}`;
  list.replaceChildren();
  for (const item of [...model.items].sort(
    (a, b) =>
      Number(b.id === "ir.abnoos.graph") - Number(a.id === "ir.abnoos.graph") ||
      a.name.localeCompare(b.name),
  )) {
    const status = model.state.web[item.id] ?? "removed";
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
            `Uninstall ${item.name} from the shared catalog? Settings and synced notes will be preserved.`,
          )
        ) {
          return;
        }
        if (
          status === "removed" &&
          !confirm(
            `Install ${item.name} ${item.version} in the shared catalog? This code can read documents. Only install reviewed extensions.`,
          )
        ) {
          return;
        }
        request(
          {
            target: "web",
            id: item.id,
            status: next,
            revision: model.revision,
          },
          `${item.name}: ${next}. Reload clients using the shared catalog online.`,
        );
      };
      actions.append(button);
      return button;
    };
    if (status === "removed") {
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
      ["Plugin SDK", item.sdkVersion],
      ["AFFiNE", item.affine],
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
      [
        "Earlier releases",
        item.releases
          ?.map(({ version, affine }) =>
            affine ? `${version} (AFFiNE ${affine})` : version,
          )
          .join(", "),
      ],
      ["Signed with key", item.publisherKey],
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
scope.onchange = search.oninput = render;
