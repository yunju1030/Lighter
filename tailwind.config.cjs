module.exports = {
  ...require("./stitch-theme.json"),
  content: ["./app/**/*.{ts,tsx}", "./##stitch_lighter_dark_pattern_studio_new/**/*.html"],
  important: ".stitch",
  corePlugins: { preflight: false },
  plugins: [require("@tailwindcss/forms")({ strategy:"class" }), require("@tailwindcss/container-queries")],
};
