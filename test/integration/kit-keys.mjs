// What a key does to the focused element `x`. kit-ui.mjs checks it in the kit and
// kit-browser.mjs in Chromium.
export const keys = {
  "<form><input id=x><button>S</button></form>": { Enter: "click S,submit S" },
  "<form><input id=x><button disabled>S</button><button>T</button></form>": {},
  "<form><input id=x></form>": { Enter: "submit null" },
  "<form><input id=x><input></form>": {},
  "<form><input id=x><input type=checkbox></form>": { Enter: "submit null" },
  "<form><input id=x type=checkbox><button>S</button></form>": {
    Enter: "click S,submit S",
    " ": "click checkbox",
  },
  "<form><select id=x><option>a</select><button>S</button></form>": {},
  "<form><textarea id=x></textarea><button>S</button></form>": {},
  "<form><button type=button id=x>B</button><button>S</button></form>": {
    Enter: "click B",
    " ": "click B",
  },
  "<a id=x href='#q'>L</a>": { Enter: "click L", "Control+Enter": "click L" },
  "<details><summary id=x>M</summary></details>": {
    Enter: "click M",
    " ": "click M",
  },
  "<div role=button tabindex=0 id=x>D</div>": {},
};
/** Notes in `window.seen` what a key does there. Runs in the page. */
export const listenToKeys = (root = document) => {
  window.seen = [];
  root.addEventListener("click", ({ target }) =>
    window.seen.push(`click ${target.textContent || target.type}`),
  );
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    window.seen.push(`submit ${event.submitter?.textContent ?? null}`);
  });
  root.querySelector("#x").focus();
};
