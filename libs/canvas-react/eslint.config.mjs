import baseConfig from "../../eslint.config.mjs";

export default [
    ...baseConfig,
    {
        // ported magic-canvas engine style: no-op callbacks (`() => {}`) and ternary statements are deliberate
        files: ["**/*.ts", "**/*.tsx"],
        rules: {
            "@typescript-eslint/no-empty-function": "off",
            "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true, allowShortCircuit: true }]
        }
    }
];
