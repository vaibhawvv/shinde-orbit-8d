const DEFAULTS = { on: false, seconds: 10, width: 70, reverb: 20, bass: true, height: 20, low: 2, mid: 0, high: 1, theme: 'midnight' };
const $ = id => document.getElementById(id);
let s = { ...DEFAULTS };

function render() {
  document.body.classList.toggle('on', s.on);
  document.body.style.setProperty('--t', s.seconds + 's');
  $('on').textContent = s.on ? '8D on' : '8D off';
  $('on').setAttribute('aria-pressed', s.on);
  for (const key of ['seconds', 'width', 'reverb', 'height', 'low', 'mid', 'high']) {
    $(key).value = s[key];
    $(key + 'V').textContent = s[key];
  }
  $('bass').checked = s.bass;
  $('theme').value = s.theme;
  document.documentElement.dataset.theme = s.theme;
}

async function status() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const r = await chrome.tabs.sendMessage(tab.id, 'status');
    $('status').textContent = !r.video ? 'Play a video first.'
      : s.on && !r.ready ? 'Click once on the YouTube page to start 8D.'
      : 'Use headphones.';
  } catch {
    $('status').textContent = 'Open YouTube, or refresh the YouTube tab.';
  }
}

function save(change) {
  Object.assign(s, change);
  render();
  chrome.storage.sync.set(change);
  setTimeout(status, 500);
}

chrome.storage.sync.get(DEFAULTS, stored => { s = stored; render(); status(); });
const MODES = {
  music: { seconds: 10, width: 70, reverb: 20, height: 20, low: 2, mid: 0, high: 1 },
  vocal: { seconds: 16, width: 50, reverb: 15, height: 10, low: 0, mid: 3, high: 1 },
  cinema: { seconds: 24, width: 90, reverb: 35, height: 30, low: 4, mid: 1, high: 0 }
};
for (const name in MODES) $(name).onclick = () => save({ ...MODES[name] });
$('on').onclick = () => save({ on: !s.on });
$('theme').onchange = e => save({ theme: e.target.value });
$('close').onclick = () => window.parent.postMessage('orbit-close', '*');
$('bass').onchange = e => save({ bass: e.target.checked });
for (const key of ['seconds', 'width', 'reverb', 'height', 'low', 'mid', 'high']) {
  $(key).oninput = e => { s[key] = +e.target.value; render(); };
  $(key).onchange = e => save({ [key]: +e.target.value });
}
