const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { buildWebApp, validateOutputDirectory } = require("../scripts/build-android-web.cjs");

function scriptsIn(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? scriptsIn(file) : entry.name.endsWith(".js") ? [file] : [];
  });
}

test("every Android script parses on the Mi 6 WebView 74 syntax baseline", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "uta-webview74-"));
  try {
    buildWebApp(target);
    const scripts = scriptsIn(path.join(target, "web_static"));
    assert.ok(scripts.includes(path.join(target, "web_static/vendor/wanakana.min.js")));
    for (const file of scripts) {
      acorn.parse(fs.readFileSync(file, "utf8"), { ecmaVersion: 2019 });
    }
    const html = fs.readFileSync(path.join(target, "index.html"), "utf8");
    for (const match of html.matchAll(/(?:src|href)="\/(web_static\/[^"?#]+)/g)) {
      assert.ok(fs.statSync(path.join(target, match[1])).size > 0, `Missing packaged asset: ${match[1]}`);
    }
    assert.ok(fs.statSync(path.join(target, "web_static/vendor/wanakana.LICENSE")).size > 0);
  } finally { fs.rmSync(target, { recursive: true, force: true }); }
});

test("regeneration removes obsolete assets and restores current scripts without deleting sibling files", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "uta-regenerate-"));
  try {
    buildWebApp(target);
    const script = path.join(target, "web_static/app.js");
    const expected = fs.readFileSync(script, "utf8");
    const stale = path.join(target, "web_static/vendor/removed.js");
    fs.writeFileSync(stale, "obsolete");
    fs.writeFileSync(script, "outdated");
    fs.writeFileSync(path.join(target, "keep.txt"), "unrelated sibling");
    buildWebApp(target);
    assert.equal(fs.existsSync(stale), false);
    assert.equal(fs.readFileSync(script, "utf8"), expected);
    assert.equal(fs.readFileSync(path.join(target, "keep.txt"), "utf8"), "unrelated sibling");
  } finally { fs.rmSync(target, { recursive: true, force: true }); }
});

test("generated output rejects source directories, dangerous ancestors and symlink aliases", () => {
  const root = path.resolve(__dirname, "..");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "uta-output-guard-"));
  try {
    const alias = path.join(scratch, "source-link");
    fs.symlinkSync(root, alias, "junction");
    for (const forbidden of ["", root, path.dirname(root), path.parse(root).root, os.homedir(), os.tmpdir(),
      path.join(root, "web_static"), path.join(root, "templates/generated"),
      alias, path.join(alias, "web_static/generated")]) {
      assert.throws(() => validateOutputDirectory(forbidden), /Unsafe generated output/, forbidden);
    }
    assert.equal(validateOutputDirectory(scratch), fs.realpathSync(scratch));
    const generated = path.join(root, "android/app/build/generated/webapp-assets/webapp");
    assert.equal(validateOutputDirectory(generated), generated);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
});

test("legacy DOM replacement handles text, nodes and empty replacement", () => {
  class Element {
    constructor() { this.children = []; }
    get firstChild() { return this.children[0]; }
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); }
    appendChild(child) { this.children.push(child); }
  }
  const document = { createTextNode: (text) => ({ textContent: String(text) }) };
  vm.runInNewContext(fs.readFileSync("web_static/compat.js", "utf8"), { Element, document });
  const element = new Element();
  const child = new Element();
  element.replaceChildren("歌词", child);
  assert.equal(element.children[0].textContent, "歌词");
  assert.equal(element.children[1], child);
  element.replaceChildren();
  assert.equal(element.children.length, 0);
});
