import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { createConfig } from "oxlint-config-setup";
import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { voidReact } from "@void/react/plugin";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  lint: {
    extends: [cloudflare, createConfig({ preset: "strict" })],
    options: { typeAware: true, typeCheck: true },
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/dist/**",
      "**/.void/**",
      "**/.wrangler/**",
      "**/.cloudflare/**",
    ],
  },
  plugins: [tailwindcss(), voidPlugin(), voidReact({ react: { compiler: true } })],
});
