import { test, expect, viewer, openCard } from "./helpers.js";

test("Flip, Read, the arrow keys and Escape work with mouse and keyboard", async ({ page }) => {
  await page.goto("/");
  await openCard(page, "Test card 5");
  const card = viewer(page).locator(".modal-card-container");
  await viewer(page).getByRole("button", { name: "Flip postcard" }).click();
  await expect(card).toHaveClass(/flipped/);
  await viewer(page).getByRole("button", { name: "Read transcript" }).click();
  await expect(viewer(page).locator(".modal-read-overlay")).toHaveClass(/active/);

  await page.keyboard.press("ArrowRight"); // the next one is older, and starts on its front
  await expect(viewer(page).locator(".modal-postcard-number")).toHaveText("#4");
  await expect(page).toHaveURL(/\/postcards\/test-card-4\/$/);
  await expect(card).not.toHaveClass(/flipped/);

  await page.keyboard.press("Escape");
  await expect(viewer(page)).not.toHaveClass(/active/);
});

test("the country filter shows only that country's postcards", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator(".postcard-item:visible");
  await expect(cards).toHaveCount(6);
  await page.getByRole("button", { name: "Country" }).click();
  await page.getByRole("button", { name: "Ireland" }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: "All postcards" }).click();
  await expect(cards).toHaveCount(6);
});
