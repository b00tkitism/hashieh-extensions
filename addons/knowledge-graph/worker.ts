import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCollide,
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from "d3-force";
import type { Edge } from "./model";

type Point = SimulationNodeDatum & { id: string };
type Request = { version: number; ids: string[]; edges: Edge[] };
let stop = () => {};
// Keep layout work and its spatial index off the editor thread. Send only x,y.
globalThis.onmessage = ({ data }: MessageEvent<Request>) => {
  stop();
  const { version, ids, edges } = data;
  const nodes: Point[] = ids.map((id) => ({ id }));
  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      "links",
      forceLink<Point, SimulationLinkDatum<Point>>(
        edges.map((e) => ({ source: e.from, target: e.to })),
      )
        .id((n) => n.id)
        .distance(84),
    )
    .force("charge", forceManyBody().strength(-460).distanceMax(450))
    .force("collision", forceCollide(23))
    .force("x", forceX().strength(0.055))
    .force("y", forceY().strength(0.085))
    .alphaDecay(0.065);
  let step = 0;
  function layout() {
    const start = performance.now();
    do {
      simulation.tick();
      step++;
    } while (step < 80 && performance.now() - start < 24);
    const xy = new Float32Array(nodes.length * 2);
    nodes.forEach((p, i) => {
      xy[i * 2] = p.x!;
      xy[i * 2 + 1] = p.y!;
    });
    postMessage({ version, xy, done: step === 80 }, { transfer: [xy.buffer] });
    if (step < 80) {
      const timer = setTimeout(layout, 12);
      stop = () => clearTimeout(timer);
    }
  }
  layout();
};
