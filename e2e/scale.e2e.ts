// A kamera és a gép tényleges magassága a futó játékban.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

interface ScaleState {
  frames: number;
  /** A kamera és a gép magassága a felszín felett. */
  cameraAltitude: number;
  planeAltitude: number;
  /** A kamera lemaradása a gép mögött, szögben (rad). */
  cameraLag: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => ScaleState }
      ).__flightSmoke?.() ?? null,
  );

test("AC5, AC6, AC9: a kamera 1,6, a gép 0,11 magasan halad, lemaradás nélkül", async ({
  page,
}) => {
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  await page.keyboard.down("w");
  await page.keyboard.down("a");
  const start = (await state(page))!.frames;
  let last = start;
  while (last < start + 40) {
    const now = (await state(page))!;
    last = now.frames;
    expect(now.planeAltitude).toBeCloseTo(0.11, 6);
    expect(Math.abs(now.cameraAltitude - 1.6)).toBeLessThan(0.02);
    // Az 5/s simítás 0,15 rad/s-nál legfeljebb kb. 0,03 rad késést ad.
    expect(now.cameraLag).toBeLessThan(0.05);
  }
});
