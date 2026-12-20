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
  graph: "∴",
  annotations: "✎",
  flashcards: "▱",
  "block-index": "#",
  linked: "↗",
  workbench: "☷",
};

function render() {
  const android = target === "android";
  $("#description").textContent = android
    ? `Set the trusted plugin server to ${location.origin} in Android Settings → Plugins → Server. Bundled plugins are managed on the device.`
    : "Manage the catalog served to all browsers, including mobile web. Reload the app after a change.";
  for (const tab of document.querySelectorAll("nav button"))
    tab.setAttribute("aria-pressed", String(tab.dataset.target === target));
  list.replaceChildren();
  for (const item of [...model.items].sort(
    (a, b) =>
      Number(b.id === "ir.abnoos.graph") - Number(a.id === "ir.abnoos.graph") ||
      a.name.localeCompare(b.name),
  )) {
    if (
      !item.platforms.includes(target) &&
      !(android && item.platforms.includes("mobile"))
    )
      continue;
    const status =
      android && item.bundled
        ? "bundled"
        : (model.state[target][item.id] ?? "removed");
    if (scope.value !== "all" && status !== scope.value) continue;
    if (
      ![item.name, item.description, item.id]
        .join(" ")
        .toLowerCase()
        .includes(search.value.trim().toLowerCase())
    )
      continue;
    const card = $("template").content.firstElementChild.cloneNode(true);
    card.querySelector("h2").textContent = item.name;
    card.querySelector("p").textContent = item.description ?? "";
    card.querySelector(".symbol").textContent =
      icons[item.id.split(".").at(-1)] ?? "+";
    const actions = card.querySelector(".actions");
    const change = (name, next, primary = false) => {
      const button = document.createElement("button");
      button.textContent = name;
      if (primary) button.className = "primary";
      button.onclick = () => {
        if (
          next === "removed" &&
          !confirm(
            `Uninstall ${item.name} for all ${target} clients? Settings and synced notes will be preserved.`,
          )
        )
          return;
        if (
          status === "removed" &&
          !confirm(
            `Install ${item.name} ${item.version} for ${target}? This code can read documents. Only install reviewed extensions.`,
          )
        )
          return;
        request(
          { target, id: item.id, status: next, revision: model.revision },
          `${item.name}: ${next}. Reload ${target} clients online.`,
        );
      };
      actions.append(button);
      return button;
    };
    if (status === "bundled") actions.textContent = "Included in APK";
    else if (status === "removed") change("Install", "enabled", true);
    else {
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
      ["Permissions", ["Document read", ...item.capabilities].join(", ")],
      [
        "Requires",
        Object.entries(item.dependencies)
          .map(([id, v]) => `${id} ${v}`)
          .join(", ") || "No other plugins",
      ],
      ["ZIP SHA-256", item.zipSha256],
    ]) {
      const key = document.createElement("dt"),
        value = document.createElement("dd");
      key.textContent = label;
      value.textContent = text;
      details.append(key, value);
    }
    card.querySelector("a").href = `/download/${item.id}.zip`;
    list.append(card);
  }
  if (!list.children.length) list.textContent = "No matching extensions.";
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
  if (busy) return;
  busy = true;
  store.inert = login.inert = $("#lock").disabled = true;
  message.textContent = "";
  try {
    const response = await fetch("/api/selection", {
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
      if (response.status === 401) lock();
      throw Error(result.error);
    }
    model = result;
    store.hidden = $("#lock").hidden = false;
    login.hidden = true;
    render();
    message.textContent = success;
  } catch (error) {
    message.textContent = error.message;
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
for (const tab of document.querySelectorAll("nav button"))
  tab.onclick = () => {
    target = tab.dataset.target;
    scope.value = "all";
    message.textContent = "";
    render();
  };
scope.onchange = search.oninput = render;
