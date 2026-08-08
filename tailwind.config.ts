import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {},
  },
  // Lets PlayerView's mobile/widescreen layout respond to its wrapper's
  // actual width (an iframe, a sidebar column, the preview toggle) instead
  // of the browser viewport — required for the preview page's mobile/web
  // switch to work regardless of the real window size.
  plugins: [require("@tailwindcss/container-queries")],
};

export default config;
