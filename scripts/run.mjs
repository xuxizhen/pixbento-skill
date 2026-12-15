import { chromium } from "playwright";
import { parseArgs } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../site/", import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const tools = JSON.parse(read("tools.json")).tools;
async function main() {
  const {
    values: v,
    positionals: [id, ...files],
  } = parseArgs({
    allowPositionals: true,
    options: {
      list: { type: "boolean" },
      describe: { type: "boolean" },
      options: { type: "string" },
      out: { type: "string" },
      "data-file": { type: "string" },
    },
  });
  if (v.list) return tools.map(({ id, name }) => ({ id, name }));
  if (!tools.some((t) => t.id === id)) throw Error("Unknown tool. Use --list");
  const opts = JSON.parse(v.options || "{}");
  if (!opts || typeof opts !== "object" || Array.isArray(opts))
    throw Error("Expected options object");
  if (v["data-file"]) {
    if (id !== "decode") throw Error("Use decode for --data-file");
    opts.data = fs.readFileSync(v["data-file"], "utf8");
  }
  const special = ["decode", "ratio", "units"].includes(id);
  if (!v.describe && (special ? files.length : !files.length))
    throw Error(
      special ? "No image inputs expected" : "Specify local input files",
    );
  for (const file of files)
    if (!fs.statSync(file).isFile()) throw Error("Expected regular file");
  const b = await chromium.launch({
    executablePath: process.env.PIXBENTO_CHROMIUM,
    chromiumSandbox: process.env.PIXBENTO_CONTAINER_TEST !== "1",
  });
  try {
    const p = await b.newPage({ serviceWorkers: "block" });
    const origin = "https://pixbento.invalid";
    const allowed = new Set([
      "logo.svg",
      "pics.svg",
      "sky.svg",
      ...fs.readdirSync(path.join(root, "assets")).map((f) => "assets/" + f),
    ]);
    await p.context().route("**/*", (route) => {
      const u = new URL(route.request().url()),
        file = u.pathname.slice(1);
      if (u.origin !== origin) return route.abort();
      if (file === id + "/")
        return route.fulfill({
          contentType: "text/html",
          body: read("index.html"),
        });
      return allowed.has(file)
        ? route.fulfill({ path: path.join(root, file) })
        : route.abort();
    });
    await p.goto(origin + "/" + id + "/");
    if (!special)
      await p.setInputFiles(
        "#input",
        v.describe
          ? {
              name: "sample.svg",
              mimeType: "image/svg+xml",
              buffer: Buffer.from(
                '<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>',
              ),
            }
          : files,
      );
    const form = p.locator("#params");
    const fields = await form.evaluate((f) =>
      Object.fromEntries(
        [...f.elements]
          .filter((e) => e.name)
          .map((e) => [
            e.name,
            {
              type: e.type,
              default: e.value,
              min: e.type === "number" ? e.min : undefined,
              max: e.type === "number" ? e.max : undefined,
              choices: e.options && [...e.options].map((a) => a.value),
            },
          ]),
      ),
    );
    if (id === "picker")
      for (const k of ["x", "y"]) fields[k] = { type: "pixel", default: 0 };
    if (v.describe) return fields;
    for (const [key, value] of Object.entries(opts)) {
      if (!Object.hasOwn(fields, key)) throw Error("Unknown option: " + key);
      const field = fields[key],
        s = String(value);
      if (field.type === "pixel") {
        if (!Number.isInteger(value) || value < 0)
          throw Error("Invalid coordinate");
        continue;
      }
      if (field.choices && !field.choices.includes(s))
        throw Error("Invalid choice: " + key);
      const el = form.locator('[name="' + key + '"]');
      if (field.choices) await el.selectOption(s);
      else await el.fill(s);
      if ((await el.inputValue()) !== s) throw Error("Invalid option: " + key);
    }
    if (!(await form.evaluate((f) => f.checkValidity())))
      throw Error("Invalid or missing value. See --describe");
    if (
      id === "batch" &&
      opts.kb &&
      !["jpg", "webp"].includes(opts.format ?? "webp")
    )
      throw Error("KB requires jpg or webp");
    await p.click("#run");
    await p.waitForFunction(
      () => /✓|Failed/.test(document.querySelector("output").textContent),
      null,
      { timeout: 300000 },
    );
    if ((await p.innerText("output")) !== "✓")
      throw Error(
        (await p.locator(".result pre").allTextContents())
          .join(" ")
          .slice(0, 240) || "Processing failed",
      );
    const output = [];
    for (const el of await p.locator(".result").all()) {
      if (await el.locator("a").count()) {
        const dir = path.resolve(v.out || "pixbento-output");
        if (!output.length) fs.mkdirSync(dir);
        const [d] = await Promise.all([
          p.waitForEvent("download"),
          el.locator("a").click(),
        ]);
        const file = path.join(dir, path.basename(d.suggestedFilename()));
        fs.copyFileSync(await d.path(), file, fs.constants.COPYFILE_EXCL);
        output.push({ file, bytes: fs.statSync(file).size });
      } else if (id === "picker")
        output.push(
          await el.locator("canvas").evaluate((c, { x = 0, y = 0 }) => {
            if (x >= c.width || y >= c.height) throw Error("Outside image");
            return (
              "#" +
              [...c.getContext("2d").getImageData(x, y, 1, 1).data]
                .slice(0, 3)
                .map((n) => n.toString(16).padStart(2, "0"))
                .join("")
            );
          }, opts),
        );
      else if (id !== "base64") output.push(await el.innerText());
    }
    if (!output.length) throw Error("No results");
    return { id, output };
  } finally {
    await b.close();
  }
}
main()
  .then((r) => console.log(JSON.stringify(r)))
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
