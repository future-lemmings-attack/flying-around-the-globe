// Shared by the browser tests that check which picture the globe shows: the test replaces
// it with magenta, a colour that nothing else in the game has.
import type { Page } from "@playwright/test";

/** Returns a small magenta PNG file. Input: an open page, which draws it. */
export async function magentaPicture(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f0f";
    context.fillRect(0, 0, 4, 4);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { contentType: "image/png", body: Buffer.from(data, "base64") };
}

/** Returns the share of the magenta pixels on the screen, between 0 and 1. */
export async function magentaShare(page: Page) {
  const screenshot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width, height } = image;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 240 && pixels[i + 1] < 15 && pixels[i + 2] > 240) count++;
    return count / (width * height);
  }, screenshot);
}
