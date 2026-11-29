// Optional preload for the frozen-clock screenshots in verify-battle-rsi.cjs.
// Three r160 polls unfinished driver shader compilation with a 10 ms timer.
// Advance virtual time during a rematch load, when simulation is suspended.
// The original script owns all battle frames, snapshots, timeouts and assertions.
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const launch = chromium.launch.bind(chromium);
chromium.launch = async options => {
  const browser = await launch(options);
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async options => {
    const page = await newPage(options);
    await page.exposeBinding('advanceRematchLoadingClock', async ({page}) => {
      let slices = 0;
      while (!page.isClosed() && await page.locator('body').getAttribute('data-screen') === 'loading') {
        await page.clock.runFor(16);
        slices++;
        await new Promise(resolve=>setTimeout(resolve,16));
      }
      console.log('Rematch loading clock advanced',16*slices,'virtual ms');
    });
    await page.addInitScript(() => {
      addEventListener('DOMContentLoaded', () => {
        const observer = new MutationObserver(changes => {
          if(document.body.dataset.screen==='loading' && changes.some(change=>change.oldValue==='end'))
            void window.advanceRematchLoadingClock();
        });
        observer.observe(document.body,{attributes:true,attributeFilter:['data-screen'],attributeOldValue:true});
      },{once:true});
    });
    return page;
  };
  return browser;
};
