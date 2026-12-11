import tseslint from "typescript-eslint";

// Layering: domain is pure (no React, no UI, no app); the UI library never reaches into the app or
// the server; the Edge function only uses domain code and the generated prompt.
const restrict = (files, patterns) => ({ files, rules: { "no-restricted-imports": ["error", { patterns }] } });

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "e0/**", "public/**", "test-results/**", "playwright-report/**"] },
  { files: ["**/*.{ts,tsx}"], languageOptions: { parser: tseslint.parser } },
  restrict(["src/domain/**"], [
    { group: ["react", "react-dom", "@openuidev/*"], message: "domain stays framework-free" },
    { group: ["**/ui/**", "**/app/**", "**/netlify/**"], message: "domain must not import UI, app or server code" },
  ]),
  restrict(["src/ui/**"], [{ group: ["**/app/**", "**/netlify/**"], message: "the UI library must not import app or server code" }]),
  restrict(["netlify/**"], [{ group: ["**/ui/**", "**/app/**", "react", "react-dom"], message: "the Edge function only uses domain code and the generated prompt" }]),
);
