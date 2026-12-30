# Shinde Orbit 8D v2

## Files
- manifest.json : name, version, permissions
- content.js    : sound engine and glass panel size/position
- popup.html    : panel layout, colours and themes
- popup.js      : buttons, sliders, modes (MODES)
- background.js : opens the panel from the toolbar icon

## Common changes
- Theme colours: the :root blocks at the top of popup.html
- New theme: add a :root[data-theme="name"] block and an <option value="name">
- Mode presets: MODES in popup.js
- Default settings: DEFAULTS in BOTH content.js and popup.js
- Panel position and blur: panel.style.cssText in content.js

## After editing
1. Save the file.
2. Open chrome://extensions and click reload on the extension.
3. Refresh the YouTube tab.
