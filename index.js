#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { YoutubeTranscript } from "youtube-transcript";

const VERSION = "1.0.0";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/85.0.4183.83 Safari/537.36,gzip(gfe)";

const INNERTUBE_API_URL = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const INNERTUBE_CLIENT_VERSION = "20.10.38";
const INNERTUBE_CONTEXT = {
  client: {
    clientName: "ANDROID",
    clientVersion: INNERTUBE_CLIENT_VERSION,
  },
};
const INNERTUBE_USER_AGENT = `com.google.android.youtube/${INNERTUBE_CLIENT_VERSION} (Linux; U; Android 14)`;

class YouTubeTranscriptMCPServer {
  constructor() {
    this.server = new Server(
      { name: "youtube-transcript-mcp-server", version: VERSION },
      { capabilities: { tools: {} } }
    );

    this.setupHandlers();
    this.setupErrorHandling();
  }

  setupErrorHandling() {
    this.server.onerror = (error) => {
      console.error("[MCP Error]", error);
    };
    process.on("SIGINT", async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: "get-transcript",
          description:
            "Retrieve the transcript of a YouTube video. Accepts various YouTube URL formats and returns the full transcript with timestamps.",
          inputSchema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: {
              url: {
                type: "string",
                description: "YouTube video URL (e.g., https://www.youtube.com/watch?v=VIDEO_ID or https://youtu.be/VIDEO_ID)",
              },
              lang: {
                type: "string",
                description: "Language code for transcript (e.g., 'en', 'es', 'fr'). Default: video's default language",
              },
              include_timestamps: {
                type: "boolean",
                description: "Include timestamps in the transcript output. Default: true",
              },
            },
            required: ["url"],
            additionalProperties: false,
          },
        },
        {
          name: "get-transcript-languages",
          description: "List all available transcript languages for a YouTube video.",
          inputSchema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: {
              url: {
                type: "string",
                description: "YouTube video URL",
              },
            },
            required: ["url"],
            additionalProperties: false,
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        const { name, arguments: args } = request.params;
        switch (name) {
          case "get-transcript":
            return await this.handleGetTranscript(args);
          case "get-transcript-languages":
            return await this.handleGetLanguages(args);
          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        return {
          content: [{ type: "text", text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    });
  }

  extractVideoId(url) {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\?\/]+)/,
      /youtube\.com\/watch\?.*v=([^&\?\/]+)/,
      /^([a-zA-Z0-9_-]{11})$/,
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) return match[1];
    }
    throw new Error("Invalid YouTube URL format. Please provide a valid YouTube video URL.");
  }

  formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  }

  async handleGetTranscript(args) {
    const { url, lang, include_timestamps = true } = args;
    const videoId = this.extractVideoId(url);

    const transcript = await YoutubeTranscript.fetchTranscript(videoId, lang ? { lang } : {});

    if (!transcript || transcript.length === 0) {
      throw new Error("No transcript available for this video.");
    }

    let formatted;
    if (include_timestamps) {
      formatted = transcript
        .map((entry) => `[${this.formatTime(entry.offset / 1000)}] ${entry.text}`)
        .join("\n");
    } else {
      formatted = transcript.map((entry) => entry.text).join(" ");
    }

    const result = [
      `YouTube Transcript for Video: ${videoId}`,
      `URL: https://www.youtube.com/watch?v=${videoId}`,
      lang ? `Language: ${lang}` : "",
      `\n${formatted}`,
    ]
      .filter(Boolean)
      .join("\n");

    return { content: [{ type: "text", text: result }] };
  }

  async handleGetLanguages(args) {
    const { url } = args;
    const videoId = this.extractVideoId(url);

    // Use the same approach as youtube-transcript: try InnerTube first, then web scraping
    let captionTracks = null;

    // Try InnerTube API (ANDROID client)
    try {
      const resp = await fetch(INNERTUBE_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": INNERTUBE_USER_AGENT,
        },
        body: JSON.stringify({
          context: INNERTUBE_CONTEXT,
          videoId,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        captionTracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      }
    } catch {
      // Will try fallback
    }

    // Fallback: web page scraping
    if (!captionTracks) {
      const pageResp = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
        headers: { "User-Agent": USER_AGENT },
      });
      const html = await pageResp.text();
      const playerResponse = this.parseInlineJson(html, "ytInitialPlayerResponse");
      captionTracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    }

    if (!captionTracks || captionTracks.length === 0) {
      throw new Error("No transcripts are available for this video.");
    }

    const languages = captionTracks.map((track) => ({
      code: track.languageCode,
      name: track.name?.simpleText || track.name?.runs?.[0]?.text || track.languageCode,
      isAutoGenerated: track.kind === "asr",
    }));

    const languageList = languages
      .map((l) => `  - ${l.code}: ${l.name}${l.isAutoGenerated ? " (auto-generated)" : ""}`)
      .join("\n");

    const result = [
      `Video ID: ${videoId}`,
      `URL: https://www.youtube.com/watch?v=${videoId}`,
      `\nAvailable transcript languages (${languages.length}):`,
      languageList,
    ].join("\n");

    return { content: [{ type: "text", text: result }] };
  }

  parseInlineJson(html, globalName) {
    const startToken = `var ${globalName} = `;
    const startIndex = html.indexOf(startToken);
    if (startIndex === -1) return null;
    const jsonStart = startIndex + startToken.length;
    let depth = 0;
    for (let i = jsonStart; i < html.length; i++) {
      if (html[i] === "{") depth++;
      else if (html[i] === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(jsonStart, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  async start() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error(`YouTube Transcript MCP Server v${VERSION} running on stdio`);
  }
}

const server = new YouTubeTranscriptMCPServer();
server.start().catch(console.error);
