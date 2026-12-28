import type { PluginContext } from "@hashieh-ext/api";

/** The user can go elsewhere before the note is there. */
const arrivalMs = 15_000;

/** A board needs a canvas. Without an open note, make one and draw there. */
export function noteMaker(ctx: PluginContext, draw: () => void) {
  let making = false;

  /** Whether the canvas of this note came up. */
  function arrival(id: string) {
    return new Promise<boolean>((resolve) => {
      const arrived = ctx.canvas.onDidChange((canvas) => {
        if (canvas?.docId === id) {
          end(true);
        }
      });
      const timer = setTimeout(() => end(false), arrivalMs);
      const end = (came: boolean) => {
        clearTimeout(timer);
        arrived.dispose();
        resolve(came);
      };
    });
  }

  async function make() {
    const ws = ctx.workspaces.current;
    if (!ws) {
      return;
    }
    const id = await ctx.docs.create(ws, {
      title: "Whiteboard",
      mode: "edgeless",
    });
    if (ctx.signal.aborted || ctx.workspaces.current?.id !== ws.id) {
      return;
    }
    const arrived = arrival(id);
    ctx.docs.open(ws, id);
    if (await arrived) {
      draw();
    } else if ((await ctx.docs.current())?.id !== id) {
      // Nobody has seen this note, so do not leave it among the others.
      await ctx.docs.trash(ws, id);
    }
  }

  /** A second click while a note is on its way asks for the same one. */
  return async function newNote() {
    if (making) {
      return;
    }
    making = true;
    try {
      await make();
    } finally {
      making = false;
    }
  };
}
