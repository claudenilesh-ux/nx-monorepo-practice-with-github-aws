// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { cleanPic } from "../../../libs/canvas-core/src";
import { storyAbout } from "./ai/rehearsal-stories";

test("no part of a rehearsal drawing is dropped by the board's checks", () => {
  let drawn = 0;
  for (const q of ["volcano", "water", "tea", "kafka", "moon", "sleep"]) for (const step of storyAbout(q)!.steps) for (const item of step.add as { id: string; pic?: object[] }[]) {
    if (!item.pic) continue;
    drawn++; expect([item.id, cleanPic(item.pic)?.length]).toEqual([item.id, item.pic.length]);
  }
  expect(drawn).toBeGreaterThan(10);
});
