import { serveWorker } from "@hashieh-ext/api/worker";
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
const steps = 80;
// Keep layout work and its spatial index off the editor thread. Send only x,y.
serveWorker({
  async layout(
    [ids, edges]: [ids: string[], edges: Edge[]],
    { signal, progress },
  ) {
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
    for (let step = 0; step < steps && !signal.aborted; ) {
      const start = performance.now();
      do {
        simulation.tick();
        step++;
      } while (step < steps && performance.now() - start < 24);
      const xy = new Float32Array(nodes.length * 2);
      nodes.forEach((p, i) => {
        xy[i * 2] = p.x!;
        xy[i * 2 + 1] = p.y!;
      });
      progress(xy, [xy.buffer]);
      if (step < steps) {
        // A newer layout can cancel this one only while it waits.
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
    }
  },
});
