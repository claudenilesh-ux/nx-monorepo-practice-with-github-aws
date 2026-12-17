// Metro in the Nx repo (spec 07 R1, R3). The repo is not an npm-workspaces monorepo: apps/mobile keeps its own
// node_modules (react 19.3.0 for RN 0.88; the web stays on 19.3.1), and the @nx-learning/* libs resolve through the
// tsconfig.base.json paths, as Nx resolves them for the web. One copy of react: every import of react resolves from here.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const paths = require(path.join(root, "tsconfig.base.json")).compilerOptions.paths;
const config = getDefaultConfig(__dirname);
config.watchFolders = [root];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules"), path.resolve(root, "node_modules")];
config.resolver.assetExts.push("woff2");
const single = (name) => name === "react" || name.startsWith("react/");
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => {
  const lib = paths[name]?.[0];
  if (lib) return { type: "sourceFile", filePath: path.join(root, lib) };
  return (resolve ?? ctx.resolveRequest)(single(name) ? { ...ctx, originModulePath: path.join(__dirname, "index.ts") } : ctx, name, platform);
};
module.exports = config;
