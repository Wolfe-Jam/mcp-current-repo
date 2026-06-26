/**
 * github-lite — a minimal, roots-aware MCP server (a STUB, not a github-mcp fork).
 *
 * It exposes one tool, `list_issues`, with OPTIONAL owner/repo. When they're absent,
 * instead of doing the "search-first-then-locate" dance, it asks the HOST for its
 * roots (roots/list) and reads the project's repo identity that the host derived
 * from `project.faf` — carried in a root's `name` (the SDK requires file:// for the
 * root `uri`, so the identity rides in `name`). The server never touches the
 * filesystem: the identity arrives over the protocol. This is the exact path
 * @SamMorrowDrums suggested on github/github-mcp-server#1683.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  { name: "github-lite", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "list_issues",
      description:
        "List issues. owner/repo are OPTIONAL — when omitted, the server auto-scopes " +
        "to the project's repo from project.faf, surfaced via MCP roots.",
      inputSchema: {
        type: "object",
        properties: {
          owner: { type: "string", description: "Repo owner (optional)" },
          repo: { type: "string", description: "Repo name (optional)" },
        },
      },
    },
  ],
}));

/** Pull owner/repo out of a `faf:repo=...` root name. No filesystem access. */
function repoFromRoots(
  roots: Array<{ uri: string; name?: string }>,
): { owner: string; repo: string } | null {
  for (const r of roots) {
    const m = (r.name ?? "").match(
      /faf:repo=(?:https?:\/\/)?(?:github\.com\/)?([^/\s]+)\/([^/\s]+)/i,
    );
    if (m) return { owner: m[1], repo: m[2] };
  }
  return null;
}

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name !== "list_issues") throw new Error(`unknown tool: ${req.params.name}`);
  const args = (req.params.arguments ?? {}) as { owner?: string; repo?: string };
  const log: string[] = [];

  let owner = args.owner;
  let repo = args.repo;
  let source = "explicit args";

  if (!owner || !repo) {
    log.push("· no owner/repo in the call → requesting roots/list from the host…");
    try {
      const { roots } = await server.listRoots();
      log.push(
        `· host returned ${roots.length} root(s): ` +
          (roots.map((r: any) => r.name ?? r.uri).join(", ") || "(none)"),
      );
      const scoped = repoFromRoots(roots as any);
      if (scoped) {
        owner = scoped.owner;
        repo = scoped.repo;
        source = "project.faf via MCP roots (no fs, no exploration)";
      }
    } catch {
      log.push("· host does not support roots");
    }
  }

  if (!owner || !repo) {
    // BEFORE state — the friction the OP of #1683 (and #1308) is complaining about.
    return {
      content: [
        {
          type: "text",
          text: [
            ...log,
            "",
            "⛔ No project scope available.",
            "   A real agent now does the 'search-first-then-locate' dance:",
            "   → list_repositories (enumerate every repo) → guess the current one → maybe ask the user.",
            "   That's the context-bloat / no-project-focus friction (#1683, #1308).",
          ].join("\n"),
        },
      ],
    };
  }

  // AFTER state — instant, scoped, zero exploration, zero filesystem access.
  const issues = [
    { number: 1, title: "Set up CI", state: "open" },
    { number: 2, title: "Write the README", state: "open" },
  ];
  return {
    content: [
      {
        type: "text",
        text: [
          ...log,
          "",
          `✅ Scoped to ${owner}/${repo}  (source: ${source})`,
          "   No exploration phase. The server read NO files.",
          "",
          `   issues in ${owner}/${repo}:`,
          ...issues.map((i) => `     #${i.number} ${i.title} [${i.state}]`),
        ].join("\n"),
      },
    ],
  };
});

await server.connect(new StdioServerTransport());
