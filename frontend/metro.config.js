const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);

// Zustand v5's ESM build uses `import.meta.env` which breaks in
// Metro's classic-script output for web. Force the CJS build which
// doesn't use import.meta.
const originalResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Redirect zustand ESM imports to CJS
  if (
    platform === "web" &&
    moduleName.startsWith("zustand") &&
    !moduleName.includes("node_modules")
  ) {
    // e.g. "zustand" -> "<root>/node_modules/zustand/index.js"
    // e.g. "zustand/middleware" -> "<root>/node_modules/zustand/middleware.js"
    const subpath = moduleName === "zustand" ? "index.js" : moduleName.replace("zustand/", "") + ".js";
    const cjsPath = path.resolve(__dirname, "node_modules", "zustand", subpath);

    return {
      type: "sourceFile",
      filePath: cjsPath,
    };
  }

  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
