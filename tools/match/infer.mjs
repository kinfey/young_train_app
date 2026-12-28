import fs from "node:fs";
import { createHash } from "node:crypto";
import { buildInference } from "../../docs/match-inference.js";

const input = new URL("../../docs/match/data.json", import.meta.url);
const output = new URL("../../docs/match/position-inferences.json", import.meta.url);
const bytes = fs.readFileSync(input);
const result = buildInference(JSON.parse(bytes));
result.provenance.inputSha256 = createHash("sha256").update(bytes).digest("hex");
fs.writeFileSync(output, JSON.stringify(result) + "\n");
console.log(JSON.stringify({ players: result.players.length, teams: result.teams,
  formations: result.formations }, null, 2));
