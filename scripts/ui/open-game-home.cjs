// Follow the normal first-visit flow before exercising menus or capturing the home screen.
module.exports = async function openGameHome(page, url, options) {
  await page.goto(url, options);
  await page.locator("body[data-screen=home] .home .row").first().waitFor({timeout:120000});
  const acknowledge = page.locator("#modal .announcements .notice-done");
  if (await acknowledge.isVisible()) await acknowledge.click();
};
