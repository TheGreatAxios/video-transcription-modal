# Examples

Practical examples for using the Whisper Transcription API.

## Available Examples

### 1. Python (`python_example.py`)

Using the `requests` library to transcribe audio and video files.

**Setup:**
```bash
pip install requests
```

**Run:**
```bash
cd examples
python python_example.py
```

**Features:**
- JSON, text, SRT, and VTT formats
- Error handling
- Subtitle file generation
- Progress tracking

---

### 2. Bun/TypeScript (`bun_example.ts`)

Using Bun's native fetch API for TypeScript development.

**Setup:**
```bash
# Install Bun (if not installed)
curl -fsSL https://bun.sh/install | bash

# No dependencies needed - uses Bun's built-in fetch
```

**Run:**
```bash
cd examples
bun run bun_example.ts
```

**Features:**
- Native TypeScript support
- Bun's fast HTTP client
- Streaming file upload
- Modern async/await patterns

---

### 3. Agent Tool (`../agent-tool/`)

MCP-compatible CLI tool for AI agents (Claude, Cursor, etc.) to discover and use the transcription API.

**Setup:**
```bash
cd agent-tool
bun install
```

**Configure:**
```bash
cp .env.example .env
# Edit .env with your API URL
```

**Register with Agent:**
```bash
# For Claude Code
bun run transcribe.ts mcp add --agent claude-code

# For Cursor
bun run transcribe.ts mcp add --agent cursor
```

**Usage:**
```bash
# Transcribe a file
bun run transcribe.ts transcribe ./video.mp4

# Batch process
bun run transcribe.ts batch ./video1.mp4 ./video2.mp4

# Generate subtitles
bun run transcribe.ts transcribe ./movie.mp4 --format srt -o ./movie.srt
```

**Features:**
- Automatic agent discovery via MCP
- Human-friendly CLI interface
- Batch processing support
- SRT/VTT subtitle generation
- Progress tracking and error handling

See `agent-tool/README.md` for complete documentation.

---

### 4. Chunking for Large Files (`chunking_example.ts`)

Process files >500MB or >30 minutes by splitting into chunks and transcribing in parallel.

**Why Chunking?**
- API has 500MB upload limit
- API has 5-minute processing timeout
- 2-hour lectures need special handling

**How It Works:**
```
Large File (2 hours, 800MB)
    ↓
Split into 5-minute chunks (24 chunks)
    ↓
Transcribe chunks in parallel (3 at a time)
    ↓
Adjust timestamps for continuity
    ↓
Stitch into single transcript
```

**Setup:**
```bash
# No extra deps - uses Bun built-ins
```

**Usage:**
```bash
# Basic - 5 minute chunks
bun run chunking_example.ts ./long-lecture.mp4

# Custom chunk duration (10 minutes)
bun run chunking_example.ts ./podcast.mp3 --chunk-duration 600

# More parallel uploads (faster but more API load)
bun run chunking_example.ts ./conference.mp4 --concurrency 5

# Get SRT subtitles
bun run chunking_example.ts ./movie.mp4 --output-format srt

# Keep temporary chunks for debugging
bun run chunking_example.ts ./debug.mp4 --keep-chunks
```

**Features:**
- Automatic file splitting with ffmpeg
- Parallel processing (configurable concurrency)
- Timestamp adjustment for continuity
- Multiple output formats (json, srt, txt)
- Automatic cleanup of temp files

**Example Output:**
```
📁 Input file: ./long-lecture.mp4
   Size: 800.5 MB
   Chunk duration: 300s (5.0 min)
   Concurrency: 3 parallel uploads

🔪 Splitting ./long-lecture.mp4 into 300s chunks...
✅ Created 24 chunks
   Chunk 1: 45.2MB
   Chunk 2: 44.8MB
   ...

⚡ Processing 24 chunks with concurrency 3...

🎤 Processing chunk 1: long-lecture_chunk_001.mp3
   ✅ Chunk 1 complete (12.5s)
      Text preview: "Welcome everyone to today's lecture on..."
      Segments: 45, Duration: 300.0s

🎤 Processing chunk 2: long-lecture_chunk_002.mp3
   ✅ Chunk 2 complete (11.8s)
...

📊 Processing complete:
   Successful: 24/24 chunks
   Failed: 0/24 chunks
   Total time: 245.3s (4.1 min)

🧵 Stitching chunks together...
   ✅ Created 1086 total segments
   ✅ Total duration: 7200.0s (120.0 min)

💾 Saved: ./long-lecture_transcript.json

✨ Done!
   Output: ./long-lecture_transcript.json
   Transcript length: 45230 characters
   Word count: ~7235 words
```

**Limitations:**
- May lose context at chunk boundaries (sentence cut off)
- More expensive (24 API calls vs 1 for small file)
- Requires ffmpeg installed
- Not real-time (wait for all chunks)

**When to Use:**
- Files >500MB
- Files >30 minutes
- Batch processing many files
- When you can accept ~30s processing time

See `INTEGRATION_EXAMPLES.md` for alternative approaches (async queue, streaming SSE).

---

## Quick Test Commands

### cURL (Command Line)

```bash
# Transcribe video to JSON
curl -X POST \
  https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@video.mp4" \
  -F "language=en" \
  -F "response_format=json"

# Get SRT subtitles
curl -X POST \
  https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@video.mp4" \
  -F "response_format=srt" \
  --output subtitles.srt
```

### HTTPie (Alternative CLI)

```bash
http -f POST https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  file@video.mp4 \
  language=en \
  response_format=json
```

---

## Configuration

All examples need the API URL configured:

```bash
# API endpoint from Modal deployment
API_URL="https://your-workspace--transcription-api-transcriber.modal.run"
```

Update the examples with your actual URL before running.

---

## Creating Test Files

Need sample audio/video for testing?

```bash
# Download a sample video (if you don't have one)
curl -L -o sample-video.mp4 "https://sample-videos.com/video321/mp4/720/big_buck_bunny_720p_1mb.mp4"

# Or use ffmpeg to extract audio from any video
ffmpeg -i video.mp4 -vn -acodec copy sample-audio.aac
ffmpeg -i video.mp4 -vn -ar 44100 -ac 2 -b:a 192k sample-audio.mp3
```

---

## More Languages

Need examples in other languages? Common patterns:

**Key Requirements:**
1. HTTP POST request
2. `Authorization: Bearer <token>` header
3. `multipart/form-data` content type
4. `file` field with audio/video content
5. Optional: `language`, `response_format` fields

**Popular libraries:**
- **Node.js**: `axios`, `node-fetch`, or native `fetch`
- **Go**: `net/http` with `mime/multipart`
- **Rust**: `reqwest` with `multipart` feature
- **PHP**: `curl` with `CURLOPT_POSTFIELDS`
- **Ruby**: `net/http` with `multipart/form-data`

---

## Response Handling

All examples handle these response formats:

### JSON (default)
```json
{
  "text": "Full transcript...",
  "segments": [{"id": 0, "start": 0.0, "end": 5.2, "text": "..."}],
  "language": "en",
  "duration": 120.5
}
```

### Text
```
Full transcript text...
```

### SRT
```srt
1
00:00:00,000 --> 00:00:05,200
First segment

2
00:00:05,200 --> 00:00:12,500
Second segment
```

---

## Error Handling

All examples handle common errors:

- **401**: Invalid or missing auth token
- **413**: File too large (>500MB)
- **504**: Request timeout (transcription too long)
- **400**: Invalid file format or parameters

---

## Production Tips

1. **Add retry logic** for transient failures
2. **Implement progress tracking** for large files
3. **Cache results** by file hash to avoid re-transcribing
4. **Use webhooks** for async processing (if building queue system)
5. **Monitor costs** with Modal's dashboard

---

## Questions?

See main README.md for full API documentation and deployment instructions.
