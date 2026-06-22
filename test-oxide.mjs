import { Scanner } from "@tailwindcss/oxide";

const base = "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src";
const scanner = new Scanner({
  sources: [{ base, pattern: "**/*.{tsx,ts}", negated: false }]
});
const files = scanner.files;
console.log("Files found:", files.length);
files.slice(0, 10).forEach(f => console.log(" -", f));
