import type {
  Canvas,
  CanvasPointerEvent,
  CanvasToolSpec,
  DocHandle,
} from "@affine-ext/api";

import {
  cannot,
  change,
  openPlayground,
  show,
  wait,
  type Area,
  type Tools,
} from "./common";

const needs = ["workspace.write", "storage"] as const;

/** The playground as a drawing surface. */
async function board(t: Tools): Promise<{ canvas: Canvas; doc: DocHandle }> {
  const doc = await openPlayground(t, "edgeless");
  const canvas = await t.ctx.canvas.open({
    signal: AbortSignal.any([t.signal, AbortSignal.timeout(8000)]),
  });
  return canvas.docId === doc.id
    ? { canvas, doc }
    : cannot("Another drawing is open. Open the playground and try again.");
}

const rect = (x: number, text: string) => ({
  kind: "shape" as const,
  shape: "rect" as const,
  bounds: [x, 0, 160, 90] as [number, number, number, number],
  text,
});

const picture = async () => {
  const sheet = new OffscreenCanvas(64, 64);
  const paint = sheet.getContext("2d");
  if (paint) {
    paint.fillStyle = "#7aa7ff";
    paint.fillRect(0, 0, 64, 64);
  }
  return sheet.convertToBlob({ type: "image/png" });
};

const touched: string[] = [];
const stamp: CanvasToolSpec = {
  id: "showcase.stamp",
  title: "Showcase stamp",
  icon: "M4 20h16M7 16h10l-2-8a3 3 0 1 0-6 0z",
  cursor: "crosshair",
  readonly: false,
  onActivate: (canvas) => touched.push(`picked up on ${canvas.docId}`),
  onDeactivate: () => touched.push("put down"),
  onPointer: (event: CanvasPointerEvent) => {
    const { phase, pointerType, modifiers, client, hit, canvas } = event;
    const last = event.coalesced.at(-1);
    touched.push(
      `${phase} by ${pointerType} at ${Math.round(event.point[0])} (screen ${Math.round(client[0])}), pressure ${event.pressure}, ${last ? last.point.length : 0} samples${modifiers.shift ? ", with Shift" : ""}${hit ? `, on ${hit}` : ""} in ${canvas.docId}`,
    );
  },
};

export const canvasArea: Area = {
  id: "canvas",
  title: "Drawing canvas",
  demos: [
    {
      id: "canvas.draw",
      title: "Draw shapes and connect them",
      sentence:
        "A plugin can add shapes and connectors to a drawing, change them and remove them.",
      needs: [...needs],
      covers: [
        "PluginContext.canvas",
        "CanvasAccess.open",
        "DocHandle.canvas",
        "CanvasContent.insertElement",
        "CanvasContent.updateElement",
        "CanvasContent.element",
        "CanvasContent.elements",
        "CanvasContent.query",
        "CanvasContent.contains",
        "CanvasContent.bounds",
        "CanvasContent.blocks",
        "CanvasContent.locked",
        "CanvasContent.arrange",
        "CanvasContent.removeElement",
        "CanvasContent.removeElements",
        "CanvasContent.orderFrames",
        "CanvasContent.onDidChangeElements",
      ],
      async run(t) {
        const { canvas, doc } = await board(t);
        let events = 0;
        t.keep(canvas.onDidChangeElements(() => events++));
        const [a, b, frame] = change(doc, () => [
          canvas.insertElement(doc, rect(0, "A")),
          canvas.insertElement(doc, rect(300, "B")),
          canvas.insertElement(doc, {
            kind: "frame",
            bounds: [-40, -60, 560, 220],
            title: "Showcase",
          }),
        ]) as [string, string, string];
        const link = change(doc, () =>
          canvas.insertElement(doc, {
            kind: "connector",
            source: { id: a },
            target: { id: b },
          }),
        );
        change(doc, () => {
          canvas.updateElement(doc, a, { kind: "shape", text: "Start" });
          canvas.orderFrames(doc, [frame]);
          canvas.arrange(doc, [a], { order: "front" });
        });
        await wait(300);
        const found = canvas.query({ kinds: ["shape"] });
        const facts = `${canvas.elements().length} things, ${found.length} shapes, A is ${canvas.element(a)?.kind}, locked: ${canvas.locked(a)}, known: ${canvas.contains(link)}, ${canvas.bounds().length} boxes, ${doc.canvas.blocks().length} blocks on it.`;
        change(doc, () => {
          canvas.removeElement(doc, link);
          canvas.removeElements(doc, [b]);
        });
        return `${facts} Then removed two of them. Heard about ${events} change(s).`;
      },
    },
    {
      id: "canvas.images",
      title: "Put pictures on the drawing",
      sentence: "A plugin can add a picture, replace it and remove it.",
      needs: [...needs],
      covers: [
        "CanvasContent.storeImage",
        "CanvasContent.insertImage",
        "CanvasContent.updateImage",
        "CanvasContent.replaceImageSource",
        "CanvasContent.removeImage",
        "DocHandle.image",
        "Canvas.outlineImages",
      ],
      async run(t) {
        const { canvas, doc } = await board(t);
        const sourceId = await canvas.storeImage(doc, await picture());
        const image = {
          caption: "showcase picture",
          sourceId,
          size: 100,
          bounds: [0, 200, 64, 64] as [number, number, number, number],
        };
        t.keep(canvas.outlineImages("showcase"));
        const id = change(doc, () => canvas.insertImage(doc, image));
        await wait(200);
        change(doc, () => {
          canvas.updateImage(doc, id, { ...image, caption: "showcase moved" });
          canvas.replaceImageSource(doc, id, sourceId);
        });
        const caption = doc.image(id)?.caption;
        change(doc, () => canvas.removeImage(doc, id));
        return `Added a picture called "${caption}", then removed it.`;
      },
    },
    {
      id: "canvas.view",
      title: "Move around the drawing",
      sentence:
        "A plugin can see and move what you look at, select things and lay its own items over the drawing.",
      needs: [...needs],
      covers: [
        "CanvasAccess.current",
        "CanvasAccess.onDidChange",
        "Canvas.active",
        "Canvas.docId",
        "Canvas.workspaceId",
        "Canvas.readonly",
        "Canvas.readonlyReason",
        "Canvas.suspended",
        "Canvas.viewport",
        "Canvas.setViewport",
        "Canvas.onViewportChange",
        "Canvas.toCanvas",
        "Canvas.toClient",
        "Canvas.selection",
        "Canvas.select",
        "Canvas.onSelectionChange",
        "Canvas.onActivate",
        "Canvas.mount",
        "Canvas.suspendInput",
      ],
      async run(t) {
        const { canvas, doc } = await board(t);
        const { ctx, keep } = t;
        keep(ctx.canvas.onDidChange((c) => ctx.log.info(c?.docId)));
        keep(canvas.onViewportChange(() => {}, { throttle: "frame" }));
        keep(canvas.onSelectionChange((ids) => ctx.log.info(ids.length)));
        keep(canvas.onActivate((id) => ctx.ui.notify(`Picked ${id}`)));
        const id = change(doc, () =>
          canvas.insertElement(doc, rect(0, "Look")),
        );
        await wait(200);
        canvas.setViewport([80, 45], 1, { animate: false });
        canvas.select([id]);
        const label = document.createElement("div");
        label.textContent = "Added by the showcase";
        const overlay = keep(canvas.mount(label, { space: "screen" }));
        const still = keep(canvas.suspendInput());
        const suspended = canvas.suspended;
        still.dispose();
        const view = canvas.viewport();
        const point = canvas.toCanvas(canvas.toClient([0, 0]));
        setTimeout(() => overlay.dispose(), 4000);
        return `Zoom ${view.zoom.toFixed(1)}, selected ${canvas.selection().length}, point ${show(point.map(Math.round))}, active: ${canvas.active}, input paused: ${suspended}, read only: ${canvas.readonly}${canvas.readonlyReason ? ` (${canvas.readonlyReason})` : ""}, same drawing: ${ctx.canvas.current()?.workspaceId === canvas.workspaceId}.`;
      },
    },
    {
      id: "canvas.tool",
      title: "A new drawing tool",
      sentence: "A plugin can add its own tool to the drawing toolbar.",
      needs: [...needs],
      covers: [
        "CanvasAccess.registerTool",
        "CanvasToolSpec.id",
        "CanvasToolSpec.title",
        "CanvasToolSpec.icon",
        "CanvasToolSpec.cursor",
        "CanvasToolSpec.readonly",
        "CanvasToolSpec.onPointer",
        "CanvasToolSpec.onActivate",
        "CanvasToolSpec.onDeactivate",
        "CanvasPointerEvent.phase",
        "CanvasPointerEvent.pointerType",
        "CanvasPointerEvent.modifiers",
        "CanvasPointerEvent.client",
        "CanvasPointerEvent.hit",
        "CanvasPointerEvent.canvas",
        "CanvasPointerEvent.coalesced",
        "CanvasPointerSample.point",
        "CanvasPointerSample.pressure",
        "CanvasViewExtensions.setTool",
        "CanvasViewExtensions.tool",
      ],
      async run(t) {
        const { canvas } = await board(t);
        t.keep(t.ctx.canvas.registerTool(stamp));
        canvas.setTool(stamp.id);
        await wait(200);
        const current = canvas.tool;
        canvas.setTool("default");
        return `Tool "${stamp.title}" was ${current}. It saw: ${show(touched.slice(-4))}.`;
      },
    },
    {
      id: "canvas.present",
      title: "Export pictures and give a presentation",
      sentence:
        "A plugin can turn a drawing into a picture and walk through its frames as slides.",
      needs: [...needs],
      covers: [
        "CanvasViewExtensions.render",
        "CanvasViewExtensions.present",
        "CanvasPresentation.current",
        "CanvasPresentation.next",
        "CanvasPresentation.previous",
        "CanvasPresentation.goTo",
        "CanvasPresentation.onDidChange",
      ],
      async run(t) {
        const { canvas, doc } = await board(t);
        const [one, two] = change(doc, () => [
          canvas.insertElement(doc, {
            kind: "frame",
            bounds: [0, 400, 300, 200],
            title: "Slide one",
          }),
          canvas.insertElement(doc, {
            kind: "frame",
            bounds: [400, 400, 300, 200],
            title: "Slide two",
          }),
        ]) as [string, string];
        await wait(300);
        const file = await canvas.render({ ids: [one], format: "svg" });
        const slides = t.keep(await canvas.present({ frames: [one, two] }));
        t.keep(slides.onDidChange(() => {}));
        slides.next();
        await wait(800);
        const at = slides.current === two ? "slide two" : "slide one";
        slides.previous();
        slides.goTo(two);
        // Ending it at once leaves AFFiNE without its sidebar and header.
        await wait(2000);
        slides.dispose();
        return `Made a picture of ${file.size} bytes and showed two slides (Next led to ${at}).`;
      },
    },
  ],
};
