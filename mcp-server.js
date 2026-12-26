import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json({ limit: "1mb" }));

const REPO = "https://raw.githubusercontent.com/huskarye-collab/Mad-Airport-Rules/main";
const SITE = "https://huskarye-collab.github.io/Mad-Airport-Rules/";

app.get("/", (_req, res) => res.json({
  name: "Mad Airport Connector",
  status: "online",
  mcp: "/mcp",
  website: SITE
}));
app.get("/health", (_req, res) => res.json({ ok: true, service: "Mad Airport Connector" }));

function makeServer() {
  const server = new McpServer({
    name: "Mad Airport Connector",
    version: "1.0.0",
    instructions: "Read-only connection to the public Mad Airport Rules (MADR) website and repository. Do not claim to edit or deploy the website. Use the provided tools to inspect public website content."
  });

  server.tool(
    "get_mad_airport_info",
    "Use this to get the Mad Airport Rules website URL, public GitHub repository, and connector status.",
    {},
    async () => ({
      content: [{ type: "text", text: JSON.stringify({
        name: "Mad Airport Rules",
        website: SITE,
        repository: "https://github.com/huskarye-collab/Mad-Airport-Rules",
        connector: "Mad Airport Connector",
        access: "read-only public website and source"
      }, null, 2) }]
    })
  );

  server.tool(
    "read_mad_airport_homepage",
    "Use this to read the current public Mad Airport Rules homepage source and its visible text.",
    {},
    async () => {
      const response = await fetch(REPO + "/index.html", { headers: { "user-agent": "MadAirportMCP/1.0" } });
      if (!response.ok) throw new Error("Could not retrieve the public homepage: HTTP " + response.status);
      const html = await response.text();
      const visible = html
        .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
        .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\\s+/g, " ")
        .trim();
      return { content: [{ type: "text", text: visible.slice(0, 12000) }] };
    }
  );

  server.tool(
    "search_mad_airport_source",
    "Search the public Mad Airport Rules homepage source for a word or phrase, such as an airline name or section title.",
    { query: z.string().min(1).max(120).describe("Word or phrase to search for") },
    async ({ query }) => {
      const response = await fetch(REPO + "/index.html", { headers: { "user-agent": "MadAirportMCP/1.0" } });
      if (!response.ok) throw new Error("Could not retrieve homepage source: HTTP " + response.status);
      const html = await response.text();
      const q = query.toLowerCase();
      const lines = html.split(/\\r?\\n/);
      const matches = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          matches.push("Line " + (i + 1) + ": " + lines[i].replace(/<[^>]+>/g, " ").trim().slice(0, 500));
          if (matches.length >= 20) break;
        }
      }
      return { content: [{ type: "text", text: matches.length ? matches.join("\\n") : "No matches found in index.html." }] };
    }
  );
  return server;
}

app.post("/mcp", async (req, res) => {
  const mcp = makeServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); mcp.close(); });
  try {
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    if (!res.headersSent) res.status(500).json({ error: error instanceof Error ? error.message : "MCP request failed" });
  }
});
app.get("/mcp", async (req, res) => {
  res.status(405).set("Allow", "POST").json({ error: "Use Streamable HTTP POST for MCP requests." });
});
app.delete("/mcp", (_req, res) => res.status(405).json({ error: "Stateless MCP sessions are used." }));

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => console.log("Mad Airport Connector listening on " + port));
