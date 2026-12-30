// Toolbar icon opens or closes the glass panel on the YouTube page.
chrome.action.onClicked.addListener(tab => {
  chrome.tabs.sendMessage(tab.id, 'toggle').catch(() => {});
});
