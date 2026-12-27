// Shared by the browser tests that need the flying game.
import { expect, type Page } from "@playwright/test";

/**
 * Opens the game and leaves the quality screen. It picks 1K by hand, so the test does
 * not wait for the graphics probe.
 * Input: the page of the test.
 */
export async function startGame(page: Page) {
  expect((await page.goto("/"))?.ok()).toBe(true);
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Repülés indítása" }).click();
}
