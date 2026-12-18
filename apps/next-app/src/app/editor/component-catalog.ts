import type { ComponentEntry } from "@nx-learning/shared-sections";
import { COMPONENTS } from "@nx-learning/canvas-core";

// V2.03D R1.4 (D1): canvas-core holds the one client catalog; this keeps the V1 name and the uic-icon type.
export const componentCatalog = COMPONENTS as readonly ComponentEntry[];
