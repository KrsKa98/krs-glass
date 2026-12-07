const DEFAULTS = { enabled: true, font: true, lens: true, off: {} };
const $ = id => document.getElementById(id);

for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = chrome.i18n.getMessage(el.dataset.i18n);

chrome.commands?.getAll?.(cmds => {
  const k = cmds.find(c => c.name === "toggle-site")?.shortcut;
  if (k) $("key").textContent = k.replace(/\+/g, " ");
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try {
    const u = new URL(tab?.url);
    if (/^https?:$/.test(u.protocol)) host = u.hostname;
  } catch {}
  const s = await chrome.storage.sync.get(DEFAULTS);

  $("host").textContent = host || chrome.i18n.getMessage("unavailable");
  $("site").checked = !!host && !s.off[host];
  $("site").disabled = !host || !s.enabled;
  $("site").closest(".row").classList.toggle("disabled", $("site").disabled);
  $("font").checked = s.font;
  $("lens").checked = s.lens;
  $("enabled").checked = s.enabled;

  $("site").addEventListener("change", async e => {
    const { off } = await chrome.storage.sync.get({ off: {} });
    if (e.target.checked) delete off[host]; else off[host] = true;
    chrome.storage.sync.set({ off });
  });
  for (const k of ["font", "lens", "enabled"]) {
    $(k).addEventListener("change", e => {
      chrome.storage.sync.set({ [k]: e.target.checked });
      if (k === "enabled") {
        $("site").disabled = !host || !e.target.checked;
        $("site").closest(".row").classList.toggle("disabled", $("site").disabled);
      }
    });
  }
})();
