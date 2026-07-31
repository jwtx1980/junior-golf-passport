import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const kara = await readFile(new URL("../Kara/index.html", import.meta.url), "utf8");
const account = await readFile(new URL("../account/index.html", import.meta.url), "utf8");
const accountJs = await readFile(new URL("../account/account.js", import.meta.url), "utf8");
const dashboard = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");

assert.match(kara, /id="edit-mode-bar" hidden/);
assert.doesNotMatch(kara, /Age 13|Paris, Texas/);
assert.match(kara, /id="scrapbook-feed"/);
assert.match(kara, /Private draft/);
assert.match(accountJs, /Create Share Link/);
assert.match(account, /Create a private passport/);
assert.match(dashboard, /url=\/account\//);
assert.match(app, /\/passports\/share\//);
assert.match(app, /publication_status/);
assert.doesNotMatch(app, /if \(scale >= 1\) return file/);

console.log("Browser smoke contract passed.");
