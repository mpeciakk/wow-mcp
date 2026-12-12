import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerKnowledgeTools } from "./tools/knowledge.ts";
import { registerPriceTools } from "./tools/prices.ts";
import { registerWikiTools } from "./tools/wiki.ts";
import { VERSION } from "./version.ts";

const server = new McpServer({ name: "wow-mcp", version: VERSION });
registerKnowledgeTools(server);
registerPriceTools(server);
registerWikiTools(server);
await server.connect(new StdioServerTransport());
