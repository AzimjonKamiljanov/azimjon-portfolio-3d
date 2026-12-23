import { it, expect } from "vitest";
import { createGovernor } from "../src/scene/governor.js";
import { subsolarPoint } from "../src/scene/daylight.js";
import { matchProject } from "../src/ui/worlds.js";
it("ignores hidden tabs and recovers quality only after sustained headroom", () => {
  const log = [];
  const tick = createGovernor([() => log.push("down")], (i) => log.push(i));
  for (let i = 0; i < 200; i++) tick(1 / 30);
  tick(30);
  for (let i = 0; i < 500; i++) tick(1 / 60);
  expect(log).toEqual(["down"]);
  for (let i = 0; i < 440; i++) tick(1 / 60);
  expect(log).toEqual(["down", 0]);
});
it("points to opposite sides of Earth at noon and midnight UTC", () => {
  const noon = subsolarPoint(new Date("2026-03-21T12:00Z"));
  const midnight = subsolarPoint(new Date("2026-03-21T00:00Z"));
  expect(noon[0]).toBeGreaterThan(0.99);
  expect(midnight[0]).toBeLessThan(-0.99);
  expect(Math.hypot(...noon)).toBeCloseTo(1, 6);
});
it("only maps text to known destinations", () => {
  expect(matchProject("Ovozli yordamchini ko‘rsat")).toBe("Earth");
  expect(matchProject("CareTrack Clinic")).toBe("Mercury");
  expect(matchProject("Jarvis-X")).toBe("Venus");
  expect(matchProject("Покажи клинику")).toBe("Mercury");
  expect(matchProject("random unknown")).toBeNull();
});
