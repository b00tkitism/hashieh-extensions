export type AIEditPlan = {
  summary: string;
  operations: AIEditOperation[];
};
export type AICanvasReference =
  | { key: string; position?: [number, number] }
  | { id: string; position?: [number, number] };
export type AIEditOperation =
  | {
      type: "text.replace";
      blockId: string;
      start: number;
      expected: string;
      replacement: string;
    }
  | {
      type: "canvas.shape";
      key: string;
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: [number, number, number, number];
      text?: string;
      filled?: boolean;
    }
  | {
      type: "canvas.connector";
      key: string;
      source: AICanvasReference;
      target: AICanvasReference;
      mode?: "straight" | "orthogonal" | "curve";
    };
