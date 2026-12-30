import { test as base, expect } from "@playwright/test";

// Every test also fails when the page throws a JavaScript error.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await use(page);
    expect(errors, "JavaScript errors on the page").toEqual([]);
  },
});
export { expect };

export const viewer = (page) => page.locator("#postcard-modal");

// Opens a postcard from the grid and waits until its opening animation is over.
export async function openCard(page, title) {
  await page.getByRole("link", { name: title }).click();
  await expect(viewer(page)).toHaveClass(/active/);
  await expect(page.locator(".fly-clone")).toHaveCount(0);
  await expect(viewer(page).locator(".modal-postcard-details")).not.toHaveClass(/fly-hidden/);
}

// A real touch swipe, sent the way a finger does. Playwright's own touch and
// mouse helpers skip the browser's scrolling, where the "first tap after a swipe
// does nothing" bug came from.
//   dx, dy: distance in px; steps: moves on the way; pause: ms between moves
export async function swipe(page, locator, { dx, dy = 0, steps = 6, pause = 16 }) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2 - dx / 2;
  const y = box.y + box.height / 2 - dy / 2;
  const client = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [{ x, y }]);
  for (let i = 1; i <= steps; i++) {
    await send("touchMove", [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]);
    await page.waitForTimeout(pause);
  }
  await send("touchEnd", []);
  await client.detach();
}
