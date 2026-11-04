/* Android's oldest verified WebView is Chromium 74 (Mi 6 / Android 9). */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { transformSync } = require("esbuild");
const root = path.resolve(__dirname, "..");

function resolvedLocation(directory) {
  try { return fs.realpathSync(directory); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    return path.join(resolvedLocation(path.dirname(directory)), path.basename(directory));
  }
}

function contains(directory, candidate) {
  const relative = path.relative(directory, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function validateOutputDirectory(output) {
  if (typeof output !== "string" || !output.trim()) throw new Error("Unsafe generated output: provide a directory");
  const destination = resolvedLocation(path.resolve(output));
  const project = fs.realpathSync(root);
  const temporary = fs.realpathSync(os.tmpdir());
  const generated = path.join(project, "android/app/build/generated/webapp-assets");
  const protectedAncestor = [project, resolvedLocation(os.homedir()), temporary]
    .some((directory) => contains(destination, directory));
  const inGenerated = destination !== generated && contains(generated, destination);
  const inTemporary = contains(temporary, destination) && !contains(project, destination);
  if (protectedAncestor || (!inGenerated && !inTemporary)) {
    throw new Error(`Unsafe generated output: ${output}. Use Android generated assets or a temporary subdirectory.`);
  }
  return destination;
}

function buildWebApp(output) {
  output = validateOutputDirectory(output);
  fs.mkdirSync(output, { recursive: true });
  // Remove only assets owned by this generator, without following stale symlinks.
  fs.rmSync(path.join(output, "index.html"), { recursive: true, force: true });
  fs.rmSync(path.join(output, "web_static"), { recursive: true, force: true });
  fs.copyFileSync(path.join(root, "templates/index.html"), path.join(output, "index.html"));
  fs.cpSync(path.join(root, "web_static"), path.join(output, "web_static"), { recursive: true });
  compileScripts(output);
}
function compileScripts(output) {
  output = validateOutputDirectory(output);
  const destination = path.join(output, "web_static");
  fs.mkdirSync(destination, { recursive: true });
  for (const name of fs.readdirSync(path.join(root, "web_static"))) {
    if (!name.endsWith(".js")) continue;
    const { code } = transformSync(fs.readFileSync(path.join(root, "web_static", name), "utf8"), {
      target: "chrome74", charset: "utf8", sourcefile: name,
    });
    // Keep separate classic scripts: app.js intentionally shares lexical state.
    fs.writeFileSync(path.join(destination, name), code);
  }
}
if (require.main === module) {
  if (!process.argv[2]) throw new Error("Pass the generated Android webapp directory");
  buildWebApp(path.resolve(process.argv[2]));
}
module.exports = { compileScripts, buildWebApp, validateOutputDirectory };
