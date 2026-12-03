// Clicking the toolbar icon opens the side panel. Everything else runs in the panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
