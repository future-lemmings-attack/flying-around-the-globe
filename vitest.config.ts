import { defineConfig } from "vitest/config";
import thresholds from "./coverage-thresholds.json" with { type: "json" };

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: [
        "src/clouds.ts",
        "src/compass.ts",
        "src/controls/deviceDetection.ts",
        "src/controls/virtualJoystick.ts",
        "src/controls/actionButtons.ts",
        "src/diagnostics/flightReport.ts",
        "src/diagnostics/startupReport.ts",
        "src/earth/adaptiveQuality.ts",
        "src/earth/assets.ts",
        "src/earth/cities.ts",
        "src/earth/cityNames.ts",
        "src/earth/dayNight.ts",
        "src/earth/destination.ts",
        "src/earth/ocean.ts",
        "src/earth/quality.ts",
        "src/earth/qualitySwitch.ts",
        "src/earth/riverMesh.ts",
        "src/earth/rivers.ts",
        "src/earth/terrain.ts",
        "src/flight.ts",
        "src/frameClock.ts",
        "src/input.ts",
        "src/livery.ts",
        "src/maneuvers.ts",
        "src/plane.ts",
        "src/qualityStorage.ts",
        "src/scale.ts",
        "src/smoke.ts",
        "src/speed.ts",
        "src/trail.ts",
      ],
      reporter: ["text", "json-summary"],
      thresholds,
    },
  },
});
