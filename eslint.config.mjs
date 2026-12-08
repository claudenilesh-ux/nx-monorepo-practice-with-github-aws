import nx from "@nx/eslint-plugin";

export default [
    ...nx.configs["flat/base"],
    ...nx.configs["flat/typescript"],
    ...nx.configs["flat/javascript"],
    {
        ignores: [
            "**/dist",
            "**/out-tsc"
        ]
    },
    {
        files: [
            "**/*.ts",
            "**/*.tsx",
            "**/*.js",
            "**/*.jsx"
        ],
        rules: {
            "@nx/enforce-module-boundaries": [
                "error",
                {
                    enforceBuildableLibDependency: true,
                    allow: [
                        "^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$"
                    ],
                    depConstraints: [
                        {
                            sourceTag: "*",
                            onlyDependOnLibsWithTags: [
                                "*"
                            ]
                        },
                        // V2.03 canvas engine: core is platform-free (runs on web, React Native and Node), so it
                        // imports no package at all; canvas libs use only canvas libs and tokens
                        {
                            sourceTag: "type:core",
                            onlyDependOnLibsWithTags: ["type:core", "type:design-tokens"],
                            bannedExternalImports: ["*"]
                        },
                        // V2.03 tutor client: shared with React Native, so it imports nothing but the platform's fetch
                        {
                            sourceTag: "type:api",
                            onlyDependOnLibsWithTags: [],
                            bannedExternalImports: ["*"]
                        },
                        {
                            sourceTag: "scope:canvas",
                            onlyDependOnLibsWithTags: ["scope:canvas", "type:design-tokens"]
                        }
                    ]
                }
            ]
        }
    },
    {
        files: [
            "**/*.ts",
            "**/*.tsx",
            "**/*.cts",
            "**/*.mts",
            "**/*.js",
            "**/*.jsx",
            "**/*.cjs",
            "**/*.mjs"
        ],
        // Override or add rules here
        rules: {}
    }
];
