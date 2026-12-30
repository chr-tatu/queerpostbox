import { test, expect, viewer, openCard, swipe } from "./helpers.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("a postcard opens from the grid, and Back closes it", async ({ page }) => {
  await openCard(page, "Test card 5");
  await expect(page).toHaveURL(/\/postcards\/test-card-5\/$/);
  await expect(viewer(page).locator(".modal-postcard-number")).toHaveText("#5");

  await page.goBack();
  await expect(viewer(page)).not.toHaveClass(/active/);
  await expect(page).toHaveURL(/:\d+\/$/);
});

// The first tap after a swipe once got lost, because the browser was still
// scrolling from the swipe.
for (const [name, move] of [
  ["quick swipe to the left", { dx: -150, steps: 4, pause: 8 }],
  ["slow, slanted swipe to the right", { dx: 200, dy: 60, steps: 10, pause: 16 }],
]) {
  test(`Read works on the first tap after a ${name}`, async ({ page }) => {
    await openCard(page, "Test card 5");
    const card = viewer(page).locator(".modal-card-container");
    const read = viewer(page).getByRole("button", { name: "Read transcript" });
    await expect(read).toBeHidden();

    await swipe(page, card, move);
    await expect(card).toHaveClass(/flipped/);
    // Not read.tap(): that waits for the button to settle, a finger doesn't
    const box = await read.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(viewer(page).locator(".modal-read-overlay")).toHaveClass(/active/);
    await expect(viewer(page).locator(".modal-read-text")).toContainText("Transcript of test card 5.");
  });
}

test("a tapped button lights up for a moment, Flip until the card has turned", async ({ page }) => {
  await openCard(page, "Test card 5");
  const share = viewer(page).getByRole("button", { name: "Share postcard" });
  const flip = viewer(page).getByRole("button", { name: "Flip postcard" });
  // How long each button is lit, measured in the page itself
  await page.evaluate(() => {
    window.litFor = {};
    document.querySelectorAll("#postcard-modal .card-btn").forEach((button) => {
      let since = null;
      new MutationObserver(() => {
        const lit = button.classList.contains("lit");
        if (lit && since === null) since = performance.now();
        if (lit || since === null) return;
        window.litFor[button.textContent.trim()] = performance.now() - since;
        since = null;
      }).observe(button, { attributes: true, attributeFilter: ["class"] });
    });
  });
  const litFor = (name) => page.evaluate((key) => window.litFor[key] ?? 0, name);

  await share.tap();
  await expect.poll(() => litFor("Share")).toBeGreaterThan(80);
  await expect(share).not.toHaveClass(/lit/);

  await flip.tap();
  await expect.poll(() => litFor("Flip")).toBeGreaterThan(500);
  await expect(flip).not.toHaveClass(/lit/);
});

test("a card swiped in the grid turns there and opens on its back", async ({ page }) => {
  const link = page.getByRole("link", { name: "Test card 6" });
  await swipe(page, link, { dx: -150 });
  await expect(link.locator(".grid-flip")).toHaveClass(/flipped/);
  await expect(viewer(page)).not.toHaveClass(/active/);

  await openCard(page, "Test card 6");
  await expect(viewer(page).locator(".modal-card-container")).toHaveClass(/flipped/);
});

test("Listen counts down, pauses, and stops when the postcard closes", async ({ page }) => {
  await openCard(page, "Test card 6"); // the only one with a recording, 5 seconds long
  const listen = viewer(page).locator(".modal-listen-btn");
  const label = listen.locator("span");
  await expect(label).toHaveText("Listen");

  await listen.tap();
  await expect(label).toHaveText(/^0:0[1-4]$/);
  await expect(listen).toHaveAccessibleName("Pause audio");
  await listen.tap();
  await expect(listen).toHaveAccessibleName("Listen to postcard");
  await expect(label).toHaveText(/^0:0[1-4]$/);

  await viewer(page).getByRole("button", { name: "Close" }).tap();
  await expect(viewer(page)).not.toHaveClass(/active/);
  await openCard(page, "Test card 6");
  await expect(label).toHaveText("Listen");
});

test("Reply opens over the postcard and closes back to it", async ({ page }) => {
  await openCard(page, "Test card 5");
  await viewer(page).getByRole("button", { name: "Reply to this postcard" }).tap();
  const reply = page.getByRole("dialog", { name: "Send a reply" });
  await expect(reply).toHaveClass(/active/);
  await expect(reply.getByRole("heading", { name: "Send a reply!" })).toBeInViewport();
  // It names the open postcard, whose own buttons are hidden meanwhile
  await expect(reply.locator(".reply-number")).toHaveText(["#5", "#5"]);
  await expect(viewer(page).locator("button:visible")).toHaveCount(0);

  await reply.getByRole("button", { name: "Close" }).tap();
  await expect(reply).toBeHidden();
  await expect(viewer(page).getByRole("button", { name: "Close" })).toBeVisible();
  await expect(viewer(page).getByRole("button", { name: "Reply to this postcard" })).toBeFocused();
  await expect(viewer(page)).toHaveClass(/active/);
});

test("the Send button is gone while a postcard or window is open", async ({ page }) => {
  const send = page.locator(".send-postcard-btn");
  await openCard(page, "Test card 5");
  await expect(send).toBeHidden();
  await viewer(page).getByRole("button", { name: "Close" }).tap();
  await expect(send).toBeVisible();

  await send.tap();
  const dialog = page.getByRole("dialog", { name: "Send a postcard" });
  await expect(dialog).toBeVisible();
  await expect(send).toBeHidden();
  await dialog.getByRole("button", { name: "Close" }).tap();
  await expect(send).toBeVisible();
  await expect(send).toBeFocused();
});

test("About stays at the same spot when the header shrinks", async ({ page }) => {
  const about = page.locator(".site-header").getByRole("link", { name: "About" });
  const before = await about.boundingBox();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator(".site-header")).toHaveClass(/compact/);
  await expect(page.locator(".logo-subtitle")).toBeHidden();
  await expect.poll(async () => (await page.locator(".site-header").boundingBox()).height).toBe(50);
  expect(await about.boundingBox()).toEqual(before);
});

test("About and the social links stay within reach while scrolling", async ({ page }) => {
  const header = page.locator(".site-header");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(header).toHaveClass(/compact/);
  for (const name of ["Instagram", "TikTok", "YouTube", "About"]) {
    await expect(header.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  }
  await header.getByRole("link", { name: "About" }).tap();
  await expect(page).toHaveURL(/\/about\/$/);
});
