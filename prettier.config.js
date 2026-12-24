/** @type {import('prettier').Config & import('prettier-plugin-tailwindcss').PluginOptions} */
const config = {
  // Git checks files out with CRLF on Windows and LF elsewhere.
  endOfLine: "auto",
  plugins: ["prettier-plugin-tailwindcss"],
};

export default config;
