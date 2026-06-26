/**
 * demo — the HOST side.
 *
 * A real MCP host (Claude Code, Cursor, …) already exposes a file:// workspace root.
 * Here the host ALSO reads `project.faf` from that workspace and enriches the root's
 * `name` with the repo identity (`faf:repo=…`). It then spawns github-lite over stdio
 * and calls `list_issues` with NO arguments — twice:
 *
 *   BEFORE — root is a plain workspace (no project.faf context) → the server hits the
 *            "search-first-then-locate" friction.
 *   AFTER  — root carries the project.faf repo identity → the server auto-scopes instantly.
 *
 * The server never reads a file. The identity travels over the roots/list protocol message.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ListRootsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(here, "..");
const workspaceUri = pathToFileURL(projectRoot).href; // file:// — required by the SDK

/** The host reads project.faf and extracts the repo identity (one field). */
function readRepoFromFaf(): string | null {
  try {
    const faf = readFileSync(join(projectRoot, "project.faf"), "utf8");
    const m = faf.match(/^\s*repository:\s*(\S+)/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function runScenario(label: string, fafRepo: string | null) {
  console.log(`\n${"─".repeat(68)}\n${label}\n${"─".repeat(68)}`);

  const transport = new StdioClientTransport({
    command: join(projectRoot, "node_modules/.bin/tsx"),
    args: [join(projectRoot, "src/server.ts")],
  });

  const client = new Client(
    { name: "demo-host", version: "0.1.0" },
    { capabilities: { roots: {} } },
  );

  // The HOST answers roots/list. The uri MUST be file:// (SDK constraint); the repo
  // identity — read from project.faf — rides in the root `name`.
  client.setRequestHandler(ListRootsRequestSchema, async () => ({
    roots: [
      fafRepo
        ? { uri: workspaceUri, name: `faf:repo=${fafRepo}` }
        : { uri: workspaceUri, name: "workspace" },
    ],
  }));

  await client.connect(transport);
  const res: any = await client.callTool({ name: "list_issues", arguments: {} });
  console.log(res.content.map((c: any) => c.text).join("\n"));
  await client.close();
}

const repo = readRepoFromFaf();
console.log(`\n🛰️  faf-mcp-roots-demo — project.faf → MCP roots → auto-scope`);
console.log(`    project.faf repository: ${repo ?? "(none found)"}`);

await runScenario("BEFORE — plain workspace root, no project.faf context", null);
await runScenario("AFTER  — host carries the project.faf repo identity via the root name", repo);

console.log(
  `\n${"═".repeat(68)}\n` +
    `The server read NO files. The repo identity arrived over the roots/list\n` +
    `protocol message — the path @SamMorrowDrums suggested on #1683, working.\n` +
    `${"═".repeat(68)}\n`,
);
