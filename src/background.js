// Alt+G: turn Liquid Glass on or off for the current site.
chrome.commands.onCommand.addListener(async cmd => {
  if (cmd !== "toggle-site") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host;
  try { host = new URL(tab?.url).hostname; } catch { return; }
  if (!host) return;
  const { off = {} } = await chrome.storage.sync.get("off");
  if (off[host]) delete off[host]; else off[host] = true;
  await chrome.storage.sync.set({ off });
});
