import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [tool, args = "{}"] = process.argv.slice(2);
if (!tool) {
  console.error("Usage: npm run smoke -- <tool> '<JSON arguments>'");
  process.exit(2);
}

const client = new Client({ name: "wow-mcp-smoke", version: "1.0.0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: process.env as Record<string, string>,
  }),
);
try {
  const result = await client.callTool({ name: tool, arguments: JSON.parse(args) });
  for (const part of result.content as { type: string; text?: string }[]) {
    if (part.type === "text") console.log(part.text);
  }
  if (result.isError) process.exitCode = 1;
} finally {
  await client.close();
}
