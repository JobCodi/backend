const { existsSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const Module = require("node:module");

const resolveFilename = Module._resolveFilename;

Module._resolveFilename = function resolveSourceJs(request, parent, isMain, options) {
  if (
    parent &&
    (request.startsWith("./") || request.startsWith("../")) &&
    request.endsWith(".js")
  ) {
    const javascriptPath = resolve(dirname(parent.filename), request);
    const typescriptPath = `${javascriptPath.slice(0, -3)}.ts`;

    if (!existsSync(javascriptPath) && existsSync(typescriptPath)) {
      return resolveFilename.call(this, typescriptPath, parent, isMain, options);
    }
  }

  return resolveFilename.call(this, request, parent, isMain, options);
};
