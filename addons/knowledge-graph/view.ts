import type { PluginContext } from "@hashieh-ext/api";
import type { Edge, Note } from "./model";

type XY = { x: number; y: number };
type Point = XY & { note: Note; degree: number };

export function graphView(
  ctx: PluginContext,
  canvas: HTMLCanvasElement,
  open: (id: string) => void,
  hint: (value: string) => void,
) {
  const g = canvas.getContext("2d")!;
  const worker = ctx.createWorker("dist/worker.js");
  let points: Point[] = [],
    links: [Point, Point][] = [];
  let current: string | undefined, hover: Point | undefined;
  let width = 0,
    height = 0,
    scale = 1,
    cx = 0,
    cy = 0;
  let frame = 0,
    auto = true;
  let layout = new AbortController();
  const pointers = new Map<number, XY>();
  const screen = (p: XY) => ({
    x: (p.x - cx) * scale + width / 2,
    y: (p.y - cy) * scale + height / 2,
  });
  const radius = (p: Point) =>
    Math.max(
      2,
      Math.min(16, (5 + Math.sqrt(p.degree) * 1.8) * Math.sqrt(scale)),
    );
  const paint = () => {
    if (!frame) {
      frame = requestAnimationFrame(draw);
    }
  };
  function draw() {
    frame = 0;
    g.clearRect(0, 0, width, height);
    const style = getComputedStyle(canvas);
    const accent =
      style.getPropertyValue("--hashieh-ext-accent").trim() || "#1e96eb";
    const text = style.color;
    const focus = hover ?? points.find((n) => n.note.id === current);
    const around = new Set<Point>();
    const pos = new Map(points.map((n) => [n, screen(n)]));
    g.lineWidth = 1.15;
    for (const [a, b] of links) {
      const lit = focus === a || focus === b;
      if (lit) {
        around.add(a);
        around.add(b);
      }
      const p = pos.get(a)!,
        q = pos.get(b)!;
      g.strokeStyle = lit ? accent : text;
      g.globalAlpha = lit ? 0.68 : hover ? 0.07 : 0.19;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(q.x, q.y);
      if (lit) {
        const angle = Math.atan2(q.y - p.y, q.x - p.x);
        const x = q.x - Math.cos(angle) * (radius(b) + 3),
          y = q.y - Math.sin(angle) * (radius(b) + 3);
        for (const d of [-0.54, 0.54]) {
          g.moveTo(x, y);
          g.lineTo(x - 7 * Math.cos(angle + d), y - 7 * Math.sin(angle + d));
        }
      }
      g.stroke();
    }
    const labels: Point[] = [];
    for (const n of points) {
      const { x, y } = pos.get(n)!;
      if (x < -16 || y < -16 || x > width + 16 || y > height + 16) {
        continue;
      }
      const lit = n === focus || around.has(n);
      const r = radius(n);
      g.fillStyle =
        n === focus || n.note.id === current ? accent : lit ? "#37b897" : text;
      g.globalAlpha = hover && !lit ? 0.22 : lit ? 1 : n.degree ? 0.68 : 0.36;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      if (n === focus || n.note.id === current) {
        g.strokeStyle = accent;
        g.beginPath();
        g.arc(x, y, r + 4, 0, Math.PI * 2);
        g.stroke();
      }
      if (lit || (!hover && (scale > 0.43 || points.length < 60))) {
        labels.push(n);
      }
    }
    // Labels nearer the pointer and highly connected notes take priority.
    const rank = (p: Point) =>
      p === focus ? Infinity : around.has(p) ? 1e6 : p.degree;
    labels.sort((a, b) => rank(b) - rank(a));
    g.font = `500 12px ${style.fontFamily}`;
    g.textAlign = "center";
    g.fillStyle = text;
    const occupied = new Set<number>();
    for (const p of labels) {
      const at = pos.get(p)!;
      const chars = Array.from(p.note.title);
      const title =
        chars.length > 27 ? chars.slice(0, 26).join("") + "…" : p.note.title;
      const half = Math.min(95, g.measureText(title).width / 2) + 4;
      const x = Math.max(half, Math.min(width - half, at.x)),
        y = at.y + radius(p) + 18;
      const cells = [];
      for (
        let i = Math.floor((x - half) / 16);
        i <= Math.floor((x + half) / 16);
        i++
      ) {
        for (
          let j = Math.floor((y - 12) / 9);
          j <= Math.floor((y + 3) / 9);
          j++
        ) {
          cells.push(j * 10000 + i);
        }
      }
      if (cells.some((cell) => occupied.has(cell))) {
        continue;
      }
      cells.forEach((cell) => occupied.add(cell));
      g.globalAlpha = p === focus ? 1 : 0.83;
      g.fillText(title, x, y, 190);
    }
    g.globalAlpha = 1;
    canvas.dataset.zoom = String(scale);
  }
  function fit() {
    auto = true;
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (const { x, y } of points) {
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
    }
    if (points.length) {
      cx = (l + r) / 2;
      cy = (t + b) / 2;
      scale = Math.max(
        0.005,
        Math.min(
          1.75,
          (width - 76) / Math.max(1, r - l),
          (height - 88) / Math.max(1, b - t),
        ),
      );
    }
    paint();
  }
  function zoom(factor: number, x = width / 2, y = height / 2) {
    auto = false;
    const k = Math.max(0.005, Math.min(8, scale * factor));
    cx += (x - width / 2) * (1 / scale - 1 / k);
    cy += (y - height / 2) * (1 / scale - 1 / k);
    scale = k;
    paint();
  }
  const resize = new ResizeObserver(() => {
    const pixel = Math.min(devicePixelRatio, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * pixel;
    canvas.height = height * pixel;
    g.setTransform(pixel, 0, 0, pixel, 0, 0);
    auto ? fit() : paint();
  });
  resize.observe(canvas);
  async function arrange(ids: string[], edges: Edge[]) {
    layout.abort();
    layout = new AbortController();
    const { signal } = layout;
    try {
      await worker.call("layout", [ids, edges], {
        signal,
        onProgress(xy: Float32Array) {
          points.forEach((p, i) => {
            p.x = xy[2 * i];
            p.y = xy[2 * i + 1];
          });
          auto ? fit() : paint();
        },
      });
      canvas.dataset.ready = "true";
    } catch (error) {
      if (!signal.aborted) {
        ctx.log.error("Could not lay out the graph", error);
        hint(
          "Layout unavailable. Search by title and press Enter to open a note.",
        );
      }
    }
  }
  const local = (e: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  function hit(at: XY, touch = false) {
    let best: Point | undefined,
      distance = Infinity;
    for (const p of points) {
      const { x, y } = screen(p);
      const d = (x - at.x) ** 2 + (y - at.y) ** 2;
      // The largest hit target is 21px. Skip radius math for distant nodes.
      if (
        d < distance &&
        d <= 21 ** 2 &&
        d <= Math.max(touch ? 21 : 10, radius(p) + 4) ** 2
      ) {
        best = p;
        distance = d;
      }
    }
    return best;
  }
  let start: XY | undefined,
    drag: Point | undefined,
    moved = false;
  function highlight(point?: Point) {
    hover = point;
    canvas.style.cursor = hover ? "pointer" : "grab";
    hint(
      hover
        ? `${hover.note.title} · ${hover.degree} ${hover.degree === 1 ? "connection" : "connections"}`
        : "",
    );
    paint();
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    const p = local(e);
    zoom(
      Math.exp(
        -Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.06 : 0.0025))),
      ),
      p.x,
      p.y,
    );
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) {
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      start = p;
      drag = hit(p, e.pointerType === "touch");
      moved = false;
    } else {
      moved = true;
      drag = undefined;
    }
    canvas.style.cursor = "grabbing";
  };
  canvas.onpointermove = (e) => {
    const next = local(e),
      prev = pointers.get(e.pointerId);
    if (!prev) {
      if (!pointers.size) {
        const point = hit(next);
        if (point !== hover) {
          highlight(point);
        }
      }
      return;
    }
    if (!moved && start && Math.hypot(next.x - start.x, next.y - start.y) < 5) {
      return;
    }
    moved = true;
    auto = false;
    pointers.set(e.pointerId, next);
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const old = Math.hypot(prev.x - other.x, prev.y - other.y);
      if (old > 1) {
        zoom(
          Math.hypot(next.x - other.x, next.y - other.y) / old,
          other.x,
          other.y,
        );
      }
    } else if (drag) {
      drag.x += (next.x - prev.x) / scale;
      drag.y += (next.y - prev.y) / scale;
    } else {
      cx -= (next.x - prev.x) / scale;
      cy -= (next.y - prev.y) / scale;
    }
    paint();
  };
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId)) {
      return;
    }
    if (!moved && drag) {
      open(drag.note.id);
    }
    drag = undefined;
    highlight();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (pointers.delete(e.pointerId)) {
      moved = true;
      drag = undefined;
      highlight();
    }
  };
  canvas.onpointerleave = () => {
    if (!pointers.size) {
      highlight();
    }
  };
  canvas.onkeydown = (e) => {
    if (e.key === "+" || e.key === "=") {
      zoom(1.4);
    } else if (e.key === "-") {
      zoom(1 / 1.4);
    } else if (e.key === "0") {
      fit();
    } else if (e.key === "Enter" && hover) {
      open(hover.note.id);
    } else if (e.key.startsWith("Arrow") && points.length) {
      const delta = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
      const n =
        points[
          hover
            ? (points.indexOf(hover) + points.length + delta) % points.length
            : 0
        ];
      auto = false;
      cx = n.x;
      cy = n.y;
      highlight(n);
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };
  return {
    pause() {
      layout.abort();
      points = [];
      links = [];
      hover = drag = undefined;
      pointers.clear();
    },
    update(
      notes: Note[],
      edges: Edge[],
      neighbors: Map<string, Set<string>>,
      active?: string,
    ) {
      current = active;
      auto = true;
      hover = drag = undefined;
      canvas.style.cursor = "grab";
      hint("");
      points = notes.map((note, i) => ({
        note,
        degree: neighbors.get(note.id)!.size,
        x: Math.cos(i * 2.4) * 44 * Math.sqrt(i),
        y: Math.sin(i * 2.4) * 44 * Math.sqrt(i),
      }));
      const byId = new Map(points.map((p) => [p.note.id, p]));
      links = edges.map((e) => [byId.get(e.from)!, byId.get(e.to)!]);
      canvas.dataset.ready = "false";
      void arrange([...byId.keys()], edges);
      fit();
    },
    fit,
    zoom,
    dispose() {
      resize.disconnect();
      layout.abort();
      worker.terminate();
      cancelAnimationFrame(frame);
    },
  };
}
