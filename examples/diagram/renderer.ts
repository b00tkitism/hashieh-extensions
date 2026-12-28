import type { Canvas, DocHandle, PluginContext } from "@hashieh-ext/api";

type Route = "straight" | "orthogonal" | "curve";

export function draw(
  canvas: Canvas,
  doc: DocHandle,
  route: Route,
  decision: boolean,
) {
  const {
    center: [x, y],
    width,
    height,
    zoom,
  } = canvas.viewport();
  const ids: string[] = [];
  doc.transact(() => {
    const start = canvas.insertElement(doc, {
      kind: "shape",
      shape: decision ? "diamond" : "rect",
      bounds: [x - 206, y - 56, 156, 112],
      text: decision ? "Ready?" : "Start",
      style: { fill: "--affine-palette-shape-yellow", strokeWidth: 2 },
    });
    const end = canvas.insertElement(doc, {
      kind: "shape",
      shape: "ellipse",
      bounds: [x + 50, y - 56, 156, 112],
      text: decision ? "Publish" : "Finish",
    });
    const edge = canvas.insertElement(doc, {
      kind: "connector",
      source: { id: start },
      target: { id: end },
      mode: route,
      ...(decision ? { label: "yes" } : {}),
    });
    ids.push(start, end, edge);
  });
  canvas.setViewport([x, y], Math.min(zoom, width / 500, height / 220));
  canvas.select(ids);
}

export function activate(ctx: PluginContext) {
  ctx.commands.register("diagram.insert", async () => {
    const canvas = await ctx.canvas.open();
    const doc = await ctx.docs.current();
    if (
      !doc?.canWrite ||
      !canvas.active ||
      canvas.docId !== doc.id ||
      canvas.readonly
    ) {
      ctx.ui.notify("Open an editable canvas to add a diagram.");
      return;
    }
    const controls = ctx.ui.controls;
    ctx.ui.openPanel("Quick diagram", (body, panel) => {
      let route: Route = "straight";
      const notice = document.createElement("p");
      notice.setAttribute("role", "status");
      const routes = () =>
        (
          [
            ["Straight", "straight"],
            ["Elbow", "orthogonal"],
            ["Curve", "curve"],
          ] as const
        ).map(([label, value]) => ({
          label,
          radio: true,
          checked: route === value,
          onClick: () => {
            route = value;
            toolbar.update(routes());
          },
        }));
      function apply(change: () => void) {
        try {
          if (!canvas.active || !doc?.canWrite || canvas.readonly) {
            throw new Error("The document changed. Reopen Quick diagram.");
          }
          change();
          panel.close();
        } catch (reason) {
          notice.textContent =
            reason instanceof Error ? reason.message : String(reason);
        }
      }
      const picker = controls.searchableList(
        "Find a diagram",
        [
          {
            label: "Two steps",
            detail: "Start → Finish",
            onClick: () => apply(() => draw(canvas, doc, route, false)),
          },
          {
            label: "Decision",
            detail: "Ready? → Publish",
            onClick: () => apply(() => draw(canvas, doc, route, true)),
          },
        ],
        "No matching diagrams",
      );
      // The pressed button shows which style new connectors get.
      const toolbar = controls.toolbar("Connector style", routes());
      const menu = controls.menu("Canvas actions", [
        {
          label: "Add empty frame",
          onClick: () =>
            apply(() => {
              const [x, y] = canvas.viewport().center;
              doc.transact(() => {
                canvas.insertElement(doc, {
                  kind: "frame",
                  title: "Diagram",
                  bounds: [x - 250, y - 110, 500, 220],
                });
              });
            }),
        },
        {
          label: "Restyle selected connectors",
          onClick: () =>
            apply(() => {
              const selected = canvas.selection().flatMap((id) => {
                const value = canvas.element(id);
                return value?.kind === "connector" ? [{ id, value }] : [];
              });
              if (!selected.length) {
                throw new Error("Select at least one connector.");
              }
              for (const { id, value } of selected) {
                if (
                  [id, value.source.id, value.target.id].some(
                    (key) => key !== undefined && canvas.locked(key),
                  )
                ) {
                  throw new Error(
                    "Unlock the selection and its endpoints first.",
                  );
                }
              }
              doc.transact(() => {
                for (const { id, value } of selected) {
                  canvas.updateElement(doc, id, { ...value, mode: route });
                }
              });
            }),
        },
      ]);
      body.append(
        picker,
        notice,
        controls.layout([toolbar, menu], { minColumnWidth: 196 }),
      );
      return { dispose: () => body.replaceChildren() };
    });
  });
}
