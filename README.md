# PixBento

[PixBento](https://pixbento.com/) brings 78 image tools to agents that can run local shell commands. It can turn a folder of HEIC photos into JPEGs, resize product images, remove EXIF tags, combine scans into a PDF, or make a GIF.

## Install

```sh
npx skills add xuxizhen/pixbento-skill --skill pixbento
```

Open the installed pixbento directory. With Node.js 22 or later, run once:

```sh
npm ci --ignore-scripts
npx playwright install chromium
node scripts/run.mjs --list
```

If Chromium is already installed, set PIXBENTO_CHROMIUM to its path and skip the browser download. Start a fresh agent session. For manual installation, extract [the ZIP](https://pixbento.com/skills/pixbento.zip) into the agent’s skills directory and follow the same setup steps.

## Try it

> $pixbento Convert these two photos to WebP, 1200 pixels wide, under 200 KB each. Put the results in a new folder and keep the originals.

> $pixbento 将这份 PDF 的每一页保存成一张 PNG，按顺序编号。

[Agent instructions](SKILL.md) · [Tool catalog](site/tools.json) · [Third-party notices](site/licenses.txt)

## Privacy and limits

The CLI loads the bundled web app in a fresh Chromium context. It intercepts page requests locally and blocks external resources. Installation needs internet access. Choose a local agent if files must remain on your device. A remote agent processes files in its own environment. Check its permissions before sharing sensitive images.

JPG flattens transparency to white. A strict size target can require smaller dimensions. A canvas can contain up to 48 megapixels with a maximum side of 16384 pixels. Inspect results before deleting or sharing originals.
