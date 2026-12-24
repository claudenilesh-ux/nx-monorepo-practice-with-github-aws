// Expo's default preset, plus two fixes for PDF.js (chat document attachments), there only: Hermes in Expo Go rejects
// at run time ("Invalid expression encountered") private class fields inside arrow functions, and import() of a
// computed path (PDF.js loads its worker that way; on the phone the worker is already in the bundle, so it never runs).
const noComputedImport = ({ types: t }) => ({
  visitor: {
    "CallExpression|ImportExpression"(path) { // Babel parses import() as either, depending on its options
      const arg = path.node.type === "ImportExpression" ? path.node.source : path.node.callee.type === "Import" && path.node.arguments[0];
      if (arg && !t.isStringLiteral(arg))
        path.replaceWith(t.callExpression(t.memberExpression(t.identifier("Promise"), t.identifier("reject")),
          [t.newExpression(t.identifier("Error"), [t.stringLiteral("import() of a computed path is not supported here")])]));
    },
  },
});
// The character engine is the web's own file, written for a browser. For it alone: the few browser names it reads come
// from src/character-dom.ts (nothing becomes a global), and the module exports the file's own text, which is what
// "Export" hands to the user, exactly as on the web.
const characterEngine = ({ template, types: t }) => ({
  visitor: {
    Program(path, state) {
      path.unshiftContainer("body", template.statement.ast(`const { ${["HTMLElement", "CustomEvent", "AudioBuffer", "OfflineAudioContext", "customElements", "CSS", "matchMedia"].join(", ")} } = require("../../../mobile/src/character-dom.ts").browser;`));
      path.pushContainer("body", t.expressionStatement(t.assignmentExpression("=", t.memberExpression(t.identifier("module"), t.identifier("exports")), t.objectExpression([t.objectProperty(t.identifier("source"), t.stringLiteral(state.file.code))]))));
    },
  },
});
module.exports = (api) => {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    overrides: [{
      test: (file) => !!file && /node_modules[\\/]pdfjs-dist[\\/]/.test(file), // a function: Metro also calls Babel without a file name
      plugins: [
        "@babel/plugin-transform-class-static-block",
        "@babel/plugin-transform-private-property-in-object",
        "@babel/plugin-transform-class-properties",
        "@babel/plugin-transform-private-methods",
        noComputedImport,
      ],
    }, {
      test: (file) => !!file && /next-app[\\/]public[\\/]characters[\\/]archloom-character\.js$/.test(file),
      plugins: [characterEngine],
    }],
  };
};
