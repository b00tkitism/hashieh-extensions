import type { Area } from "./common";
import { ai } from "./area-ai";
import { background } from "./area-background";
import { blocks } from "./area-blocks";
import { canvasArea } from "./area-canvas";
import { commands } from "./area-commands";
import { databases } from "./area-databases";
import { developer } from "./area-developer";
import { files } from "./area-files";
import { network } from "./area-network";
import { notes } from "./area-notes";
import { panels } from "./area-panels";
import { people } from "./area-people";
import { search } from "./area-search";
import { start } from "./area-start";
import { storage } from "./area-storage";

/** Every area of the panel. A new area is one file and one line here. */
export const areas: Area[] = [
  start,
  notes,
  blocks,
  databases,
  canvasArea,
  ai,
  search,
  people,
  storage,
  files,
  network,
  panels,
  commands,
  background,
  developer,
];
