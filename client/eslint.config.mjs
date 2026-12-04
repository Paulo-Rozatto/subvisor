import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";
import js from "@eslint/js";

export default [
    {
        ignores: ["dist/**", "node_modules/**", ".parcel-cache/**"],
    },
    js.configs.recommended,
    {
        files: ["src/**/*.js"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.browser,
            },
        },
        rules: {
            "no-duplicate-imports": ["error"],
            "no-use-before-define": ["error", { functions: false }],
            curly: ["error"],
            eqeqeq: ["error"],
            "no-implicit-coercion": ["error"],
            "no-var": ["error"],
            "prefer-arrow-callback": ["warn"],
            "prefer-const": ["warn"],
            "sort-imports": ["error"],
        },
    },
    {
        files: ["test/**/*.js"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.node,
            },
        },
        rules: {
            "no-duplicate-imports": ["error"],
            curly: ["error"],
            eqeqeq: ["error"],
            "no-var": ["error"],
            "prefer-const": ["warn"],
            "sort-imports": ["error"],
        },
    },
    {
        files: ["eslint.config.mjs"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.node,
            },
        },
    },
    eslintConfigPrettier,
];
