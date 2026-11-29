// Optional Node preload. Keep the verifiers' "chrome" channel and arguments
// while selecting a specific local Chrome for Testing milestone.
if (process.env.UI_CHROME) {
  const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
  for (const [name,index] of [['launch',0],['launchPersistentContext',1]]) {
    const original = chromium[name].bind(chromium);
    chromium[name] = (...args) => {
      args[index] = {...args[index], executablePath:process.env.UI_CHROME};
      return original(...args);
    };
  }
}
