// ESLint flat config applied (with --fix) to the tsc output in dist/build.
// Rules match tsc's own output style so --fix doesn't reformat the release.
export default [
    {
        languageOptions: {
            sourceType: "module",
            ecmaVersion: 2022,
        },
        rules: {
            "nonblock-statement-body-position": ["error", "below"],
            "brace-style": ["error", "stroustrup", { allowSingleLine: true }],
            "lines-between-class-members": ["error", "never"],
            "padding-line-between-statements": [
                "error",
                { blankLine: "never", prev: "function", next: "*" },
                { blankLine: "never", prev: "export", next: "*" },
                { blankLine: "never", prev: "class", next: "*" },
            ],
        },
    },
];
