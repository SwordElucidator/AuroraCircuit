import {readFile} from "node:fs/promises";
// A dedicated production room host needs the small rules snapshot from the web release.
const snapshot=process.argv.includes("--release")
  ? JSON.parse(await readFile(process.env.MATCH_PACKAGE_RULES || new URL("../dist/official-rules.json",import.meta.url),"utf8"))
  : await import("./official-source.mjs");
export const {rawOfficialData,officialCatalog}=snapshot;
export function stampCatalog(html) {
  return html.replace("</head>",'<script type="application/json" id="official-catalog">'+
    JSON.stringify(officialCatalog).replaceAll("<","\\u003c")+'</script>\n</head>');
}
