# Logic coverage

Run `npm run test:coverage` with Node.js 24 to measure the modules listed under `include` in `vitest.config.ts`:

- `src/clouds.ts`
- `src/compass.ts`
- `src/controls/deviceDetection.ts`
- `src/controls/virtualJoystick.ts`
- `src/controls/actionButtons.ts`
- `src/diagnostics/flightReport.ts`
- `src/diagnostics/startupReport.ts`
- `src/earth/adaptiveQuality.ts`
- `src/earth/assets.ts`
- `src/earth/availability.ts`
- `src/earth/cities.ts`
- `src/earth/cityLights.ts`
- `src/earth/cityNames.ts`
- `src/earth/contextRecovery.ts`
- `src/earth/dayNight.ts`
- `src/earth/destination.ts`
- `src/earth/nightLevel.ts`
- `src/earth/ocean.ts`
- `src/earth/quality.ts`
- `src/earth/qualitySwitch.ts`
- `src/earth/riverMesh.ts`
- `src/earth/rivers.ts`
- `src/earth/textureUpload.ts`
- `src/earth/terrain.ts`
- `src/flight.ts`
- `src/frameClock.ts`
- `src/input.ts`
- `src/livery.ts`
- `src/maneuvers.ts`
- `src/plane.ts`
- `src/qualityStorage.ts`
- `src/scale.ts`
- `src/smoke.ts`
- `src/speed.ts`
- `src/trail.ts`
- `worker/index.ts`

The V8 provider includes only those files; `src/main.ts` is outside the measured scope, and the [browser tests](browser-tests.md) cover it instead. CI keeps the existing test and build steps and publishes the coverage output in the job summary, including when a threshold fails.

The initial full-suite measurement on 2026-12-15 was **100% lines** (52 of 52) and **88.88% branches** (16 of 18). The minimums in `coverage-thresholds.json` are these values rounded down to whole percentages: **100% lines** and **88% branches**. The original targets were 90% and 80% respectively.

On 2026-12-19 `src/clouds.ts` was added to the measured files and the remaining gaps were closed: statements, branches, functions and lines are all at **100%**. The configured minimums did not change.

The thresholds are aggregate across the included files. To raise a minimum, edit `coverage-thresholds.json` and confirm `npm run test:coverage` passes. Never lower either value: CI compares the proposed file with the pull request base commit or the previous main commit and rejects decreases. If the baseline revision has no threshold file, the check treats it as the initial introduction; an inaccessible baseline or invalid thresholds fail explicitly.

When adding a business-logic module, add its exact path to the coverage `include` list in `vitest.config.ts` and to the list above, add meaningful tests, and run `npm run test:coverage`. Existing minimums still apply; improve tests as necessary instead of lowering them. Review the report to confirm the new file is included. This process is a contributor responsibility; CI cannot infer which new files contain business logic.

Node.js 24 provides experimental coverage and line/branch threshold flags for its built-in test runner, but this project runs Vitest. Its matching V8 provider measures and enforces coverage for the existing Vitest suite without an external coverage service.
