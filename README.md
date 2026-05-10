# YouTube Transcript MCP Server

MCP (Model Context Protocol) server for fetching YouTube video transcripts. Works with Claude Desktop, Claude Code, and any MCP-compatible client.

## Why this exists

The existing [`@fabriqa.ai/youtube-transcript-mcp`](https://www.npmjs.com/package/@fabriqa.ai/youtube-transcript-mcp) package is **broken** as of 2026 — YouTube changed its InnerTube API requirements, and the package's ANDROID client (v19.09.37) returns HTTP 400 on all requests. The WEB client returns `UNPLAYABLE` for every video. The maintainer has not responded to [this issue](https://github.com/hancengiz/youtube-transcript-mcp/issues/1) since March 2026.

This server uses [`youtube-transcript`](https://www.npmjs.com/package/youtube-transcript) v1.3.1 under the hood, which uses an up-to-date ANDROID client (v20.10.38) that **actually works**.

## Installation

```bash
git clone https://github.com/boofer-obmena/youtube-transcript-mcp.git
cd youtube-transcript-mcp
npm install
```

Or via npm (coming soon):

```bash
npm install -g youtube-transcript-mcp
```

## Configuration

### Claude Desktop (Cowork)

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (or your Claude Desktop config path):

```json
{
  "mcpServers": {
    "youtube-transcript": {
      "command": "node",
      "args": ["/absolute/path/to/youtube-transcript-mcp/index.js"]
    }
  }
}
```

### Claude Code

Add to `~/.claude/mcp.json`:

```json
{
  "mcpServers": {
    "youtube-transcript": {
      "command": "node",
      "args": ["/absolute/path/to/youtube-transcript-mcp/index.js"]
    }
  }
}
```

### Other MCP clients

Any MCP client that supports stdio transport:

```json
{
  "youtube-transcript": {
    "command": "node",
    "args": ["/path/to/youtube-transcript-mcp/index.js"]
  }
}
```

## Tools

### `get-transcript`

Retrieve the transcript of a YouTube video.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | Yes | YouTube video URL (watch, youtu.be, embed) or video ID |
| `lang` | string | No | Language code (e.g., `en`, `es`, `fr`). Default: video's default |
| `include_timestamps` | boolean | No | Include timestamps in output. Default: `true` |

### `get-transcript-languages`

List all available transcript languages for a YouTube video.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | Yes | YouTube video URL or video ID |

## Usage examples

Once configured, ask Claude:

- "Get the transcript of https://www.youtube.com/watch?v=dQw4w9WgXcQ"
- "What languages are available for this video? https://youtu.be/VIDEO_ID"
- "Get me a Russian transcript of this video if available"

## How it works

1. Tries YouTube InnerTube API with an up-to-date ANDROID client context (v20.10.38)
2. Falls back to web page scraping if InnerTube doesn't return captions
3. Fetches and parses the transcript XML from YouTube's timedtext endpoint
4. Returns formatted text with optional timestamps

## Requirements

- Node.js >= 18
- Internet access to youtube.com

## License

MIT

## Credits

Built because the existing MCP server was broken and unmaintained. Uses the excellent [`youtube-transcript`](https://www.npmjs.com/package/youtube-transcript) library by [Kakulukian](https://github.com/Kakulukian) for the actual YouTube interaction.
