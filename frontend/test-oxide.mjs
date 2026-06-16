import { Scanner } from "./node_modules/@tailwindcss/oxide/index.js";

// If we specify each leaf dir as base with *.tsx, does it work for ALL subdirs?
const baseDirs = [
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/layout",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/ui",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/charts",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/map",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/photos",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/transport",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/components/travel",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/pages",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/pages/travel-detail",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/hooks",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src/stores",
  "H:/Piaskownica/!!Githubownik/Travels 2.0/frontend/src",
];
const sources = baseDirs.map(base => ({ base, pattern: "*.tsx", negated: false }))
  .concat(baseDirs.map(base => ({ base, pattern: "*.ts", negated: false })));

const s = new Scanner({ sources });
console.log("Total files:", s.files.length);
const candidates = s.scan();
console.log("Total candidates:", candidates.length);
candidates.slice(0, 20).forEach(c => console.log(" ", c));
