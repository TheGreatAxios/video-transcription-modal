# Agent Tool - Transcribe CLI

MCP-compatible CLI tool that wraps the Whisper transcription API. Agents (Claude, Cursor, etc.) can discover and use this tool via the Model Context Protocol.

## What This Does

Transforms your Modal transcription API into an **agent-discoverable tool**:

```
Agent (Claude/Cursor) → MCP Protocol → transcribe CLI → Modal API → Transcription
```

## Quick Start

### 1. Install Dependencies

```bash
cd agent-tool
bun install
```

### 2. Configure Environment

```bash
# Set your API URL
export TRANSCRIPTION_API_URL="https://your-workspace--transcription-api-transcriber.modal.run"
```

### 3. Register with Your Agent

#### For Claude Code:
```bash
bun run transcribe.ts mcp add --agent claude-code
```

#### For Cursor:
```bash
bun run transcribe.ts mcp add --agent cursor
```

#### Manual (any agent):
```bash
# Get the MCP config
bun run transcribe.ts --mcp

# Or add to your agent's mcp.json
bun run transcribe.ts mcp add
```

### 4. Generate Skill Documentation

```bash
bun run transcribe.ts skills add
```

This creates Markdown skill files that agents can read to learn how to use the tool.

## Usage

### Human Usage

```bash
# Transcribe a video
bun run transcribe.ts transcribe ./interview.mp4

# Get plain text
bun run transcribe.ts transcribe ./podcast.mp3 --format text

# Generate subtitles
bun run transcribe.ts transcribe ./lecture.mov --format srt --output ./lecture.srt

# Batch process
bun run transcribe.ts batch ./video1.mp4 ./video2.mp4 ./video3.mp4 --outputDir ./transcripts
```

### Agent Usage

Once registered via MCP, agents can call:

```typescript
// Agent calls this automatically
{
  "tool": "transcribe",
  "args": {
    "file": "./meeting-recording.mp4",
    "language": "en",
    "format": "json"
  }
}
```

## Available Commands

| Command | Description | Agent Use Case |
|---------|-------------|----------------|
| `transcribe` | Transcribe single file | "Transcribe this video for me" |
| `batch` | Transcribe multiple files | "Process all videos in this folder" |
| `health` | Check API status | Verify service before transcribing |

## Command Reference

### transcribe

Transcribe an audio or video file to text.

**Arguments:**
- `file` (required): Path to audio/video file

**Options:**
- `-l, --language`: Language code (e.g., en, es, fr)
- `-f, --format`: Output format - json, text, srt, vtt (default: json)
- `-o, --output`: Output file path (optional)

**Examples:**

```bash
# Basic transcription
bun run transcribe.ts transcribe ./video.mp4

# With specific language
bun run transcribe.ts transcribe ./spanish-interview.mp4 --language es

# Plain text output
bun run transcribe.ts transcribe ./podcast.mp3 --format text

# SRT subtitles
bun run transcribe.ts transcribe ./movie.mp4 --format srt -o ./movie.srt
```

**Output (JSON format):**
```json
{
  "text": "Full transcript text...",
  "segments": [
    {"id": 0, "start": 0.0, "end": 5.2, "text": "First sentence"}
  ],
  "language": "en",
  "duration": 120.5,
  "file": "./video.mp4"
}
```

### batch

Transcribe multiple files efficiently.

**Arguments:**
- `files` (required): Array of file paths

**Options:**
- `-l, --language`: Language for all files
- `-f, --format`: Output format (default: json)
- `--outputDir`: Directory to save results

**Example:**

```bash
# Process multiple files
bun run transcribe.ts batch ./lecture1.mp4 ./lecture2.mp4 ./lecture3.mp4

# With output directory
bun run transcribe.ts batch ./videos/*.mp4 --outputDir ./transcripts
```

**Output:**
```json
{
  "results": [
    {"file": "./lecture1.mp4", "success": true, "text": "..."},
    {"file": "./lecture2.mp4", "success": false, "error": "File too large"}
  ],
  "total": 3,
  "successful": 2,
  "failed": 1
}
```

### health

Check API availability.

**Example:**
```bash
bun run transcribe.ts health
```

**Output:**
```json
{
  "status": "healthy",
  "model": "base.en",
  "version": "1.0.0"
}
```

## Agent Integration Details

### MCP (Model Context Protocol)

The tool exposes an MCP server at `/mcp`:

```bash
# Start MCP server
bun run transcribe.ts --mcp

# Or register with agent
bun run transcribe.ts mcp add
```

Agents can:
1. Discover available commands via `tools/list`
2. Call commands via `tools/call`
3. Get real-time progress for batch operations

### Skill Files

Generated skill files document:
- Command schemas (args, options, output)
- Usage examples
- Error handling patterns
- Best practices

Located at: `~/.claude/skills/transcribe/` (or similar for other agents)

### CTA (Call to Action)

On successful transcription, the tool suggests related actions:

```json
{
  "ok": true,
  "data": { "text": "..." },
  "meta": {
    "cta": {
      "description": "Next steps:",
      "commands": [
        "transcribe another file",
        "generate subtitles for this video"
      ]
    }
  }
}
```

## How Agents Use This

### Example 1: User asks "Transcribe this meeting"

```
User: "Transcribe this meeting recording for me"

Agent:
1. Detects the transcribe tool via MCP
2. Calls: transcribe({ file: "./meeting.mp4", format: "json" })
3. Receives full transcript with timestamps
4. Presents formatted results to user
```

### Example 2: User asks "Create subtitles for all videos"

```
User: "Generate SRT subtitles for all videos in the lectures folder"

Agent:
1. Lists all .mp4 files in ./lectures/
2. Calls: batch({ files: [...], format: "srt", outputDir: "./lectures" })
3. Tracks progress as each file completes
4. Reports success/failure for each file
```

### Example 3: Multi-step workflow

```
User: "Summarize the key points from this interview"

Agent:
1. Calls: transcribe({ file: "./interview.mp4", format: "text" })
2. Receives full transcript
3. Uses LLM to summarize key points
4. Presents summary to user
```

## Configuration Options

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `TRANSCRIPTION_API_URL` | Yes | API endpoint from Modal |
| `TRANSCRIPTION_API_TOKEN` | Yes | Bearer token from Modal Secret |

### Custom API Endpoint

To use with multiple deployments:

```bash
# Tenant A
export TRANSCRIPTION_API_URL="https://workspace--transcription-api-tenant-a.modal.run"
bun run transcribe.ts mcp add

# Tenant B
export TRANSCRIPTION_API_URL="https://workspace--transcription-api-tenant-b.modal.run"
bun run transcribe.ts mcp add --name transcribe-tenant-b
```

## Supported File Formats

**Audio:** mp3, wav, m4a, flac, ogg, wma, aac
**Video:** mp4, mov, avi, mkv, webm, m4v

## Error Handling

The CLI provides clear error messages for common issues:

- **401 Unauthorized**: Check TRANSCRIPTION_API_TOKEN
- **413 File too large**: File exceeds 500MB limit
- **504 Timeout**: Transcription took too long (try shorter files)
- **File not found**: Verify file path
- **API unavailable**: Run `transcribe health` to check status

## Advanced Usage

### As HTTP API

Serve the CLI as a web API:

```typescript
// server.ts
import cli from './transcribe'

Bun.serve({
  port: 3000,
  fetch: cli.fetch,
})
```

```bash
# Now accessible via HTTP
POST http://localhost:3000/transcribe
  ?file=./video.mp4
  &language=en
  &format=json
```

### With Webhooks

For long transcriptions, combine with webhook notifications:

```bash
# Agent calls
bun run transcribe.ts transcribe ./long-video.mp4 --format json

# When complete, tool suggests:
# "Transcription complete! Notify user or trigger next workflow step"
```

## Troubleshooting

### Agent doesn't see the tool

```bash
# Re-register MCP
bun run transcribe.ts mcp add --force

# Check MCP status
bun run transcribe.ts mcp status
```

### Token not found

```bash
# Verify environment
printenv | grep TRANSCRIPTION

# Set if missing
export TRANSCRIPTION_API_TOKEN=$(modal secret get transcription-api-token)
```

### API unreachable

```bash
# Test connectivity
bun run transcribe.ts health

# Check URL
echo $TRANSCRIPTION_API_URL
```

## Development

```bash
# Install dependencies
bun install

# Run in dev mode (auto-reload)
bun run dev

# Type check
bun run typecheck

# Update skill files
bun run skills:add
```

## Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   Agent      │────▶│  MCP/stdio   │────▶│  transcribe  │────▶│  Modal API   │
│ (Claude/etc) │     │   Protocol   │     │     CLI      │     │  (whisper)   │
└──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
                                                 │
                                                 ▼
                                          ┌──────────────┐
                                          │  File Upload │
                                          │  (multipart) │
                                          └──────────────┘
```

## License

MIT - Same as main transcription API
