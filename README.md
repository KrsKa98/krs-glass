<h1 align="center">Krs Glass</h1>

<p align="center"><b>Turn every website into iOS 26 Liquid Glass.</b><br>One click. Real refraction. Nothing to configure.</p>

<p align="center"><a href="README.zh-CN.md">中文</a></p>

<p align="center"><img src="docs/demo.webp" alt="Krs Glass toggled with Alt+G on YouTube, Reddit and MDN: the top bar turns into a floating glass capsule and the page scrolls under it" width="760"></p>

<p align="center"><img src="docs/compare.jpg" alt="YouTube and MDN before and after Krs Glass: the solid top bar becomes a floating glass capsule whose edges bend the thumbnails and text scrolling under it" width="760"></p>

Apple redesigned every screen it makes. The web did not get the memo. Krs Glass fixes that from your side of the screen: it is a Chrome extension that rebuilds the floating layers of any site in real Liquid Glass.

- **Top bars become floating glass capsules.** YouTube, Reddit, Stack Overflow, Taobao, MDN: the solid header turns clear and the page scrolls under it.
- **The edges actually bend the light.** Not a blur filter. Every piece of glass has its own SVG lens that refracts only its rim, the way a slab of glass does.
- **Menus, popovers and dialogs turn to glass** as they open.
- **Buttons and search fields become capsules**, like iOS.
- **Apple's system font** everywhere, optional.
- **Light and dark, automatically.** Each bar reads its own text color and picks the glass that keeps it readable.
- **One switch per site**, or Alt+G. Turning it off restores the page exactly.

It never moves the site's elements. It adds a few attributes and CSS variables and draws the glass behind the site's own content, so pages keep working.

## Install

Until it is in the Chrome Web Store:

1. Download this repository (Code → Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder.

Works in Chrome, Edge, Brave, Arc, Opera and other Chromium browsers. Refraction is always on there, because every Chromium browser supports it.

## How it works

- It finds the bars by probing the edges of the screen with `elementsFromPoint` and walking up to the nearest fixed or sticky ancestor, so it does not scan the whole page.
- The site's solid background is cleared, and a glass capsule is drawn with `::before` and a specular rim with `::after`, behind the site's own content.
- Refraction is the [Krs UI](https://github.com/KrsKa98/krs-ui) lens: an SVG displacement map, built once per size and never per frame, applied with `backdrop-filter`.
- A site whose security policy blocks the lens map gets clear glass without refraction instead of a broken one.

## Privacy

Krs Glass reads nothing and sends nothing. No network requests, no analytics. It stores your three switches and the list of sites you turned it off for in Chrome sync storage.

## Made with Krs UI

The glass, the lens and the iOS 26 tokens come from [Krs UI](https://github.com/KrsKa98/krs-ui), the Liquid Glass component library for the web. Building your own site? Use that instead.

## Credits

Krs Glass is an independent project. It is not affiliated with, sponsored by or endorsed by Apple Inc. Apple is a trademark of Apple Inc., and Liquid Glass is Apple's name for its iOS 26 design material. IOS is a trademark or registered trademark of Cisco in the U.S. and other countries and is used under license. Screenshots of third-party websites are shown for illustration only.

## License

MIT © KrsKa
