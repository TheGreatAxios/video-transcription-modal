# Whisper Transcription API

A production-ready, CPU-optimized transcription service running on Modal. Supports audio and video files using faster-whisper.

## Features

- **Audio & Video Support**: mp3, wav, m4a, mp4, mov, webm, and more
- **CPU-Optimized**: Uses faster-whisper with INT8 quantization for efficient CPU inference
- **High Accuracy**: distil-large-v3 model (~95% accuracy)
- **Scale-to-Zero**: No warm containers, pay only for compute time
- **Multiple Formats**: JSON, plain text, SRT, and VTT output
- **Agent Ready**: MCP-compatible CLI tool for AI agents (Claude, Cursor, etc.)

## Project Structure

```
video-transcription-modal/
├── app.py              # Modal transcription API (deploy this)
├── README.md           # This file
├── INTEGRATION_EXAMPLES.md  # Integration patterns & streaming guide
├── examples/
│   ├── README.md      # Examples overview
│   ├── python_example.py    # Python client example
│   ├── bun_example.ts       # Bun/TypeScript client example
│   └── chunking_example.ts  # Large file chunking (5min+ videos)
└── agent-tool/        # MCP-compatible CLI for AI agents
    ├── README.md      # Agent tool documentation
    ├── package.json   # Bun dependencies
    ├── transcribe.ts  # Main CLI tool
    └── .env.example   # Configuration template
```

## Quick Start

### 1. Install Modal CLI

```bash
pip install modal
modal setup  # Create account if needed
```

### 2. Deploy

```bash
# Deploy to Modal
modal deploy app.py

# Output: https://your-workspace--transcription-api-transcriber.modal.run
```

The model downloads automatically on first container startup (~750MB).

## API Usage

### Transcribe Audio/Video

```bash
# Transcribe audio file (JSON format)
curl -X POST \
  https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@audio.mp3" \
  -F "language=en" \
  -F "response_format=json"

# Transcribe video file (Text format)
curl -X POST \
  https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@video.mp4" \
  -F "response_format=text"

# Get SRT subtitles
curl -X POST \
  https://your-workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@video.mp4" \
  -F "response_format=srt" \
  --output subtitles.srt
```

### Response Formats

**JSON (default):**
```json
{
  "text": "This is the full transcript text...",
  "segments": [
    {
      "id": 0,
      "start": 0.0,
      "end": 5.2,
      "text": "First segment"
    }
  ],
  "language": "en",
  "duration": 120.5
}
```

**Text:**
```
This is the full transcript text...
```

**SRT:**
```srt
1
00:00:00,000 --> 00:00:05,200
First segment
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `WHISPER_MODEL` | `distil-large-v3` | Model size: tiny, base, small, distil-large-v3 |
| `MAX_UPLOAD_SIZE_MB` | `500` | Maximum file upload size in MB |

### Changing the Model

Edit `app.py`:

```python
# Option: Update MODEL_NAME in app.py
MODEL_NAME = "small"  # Higher quality, slower
```

**Available Models:**
| Model | Size | Speed | Quality | Use Case |
|-------|------|-------|---------|----------|
| `tiny` | 39MB | Fastest | Good | Real-time, cost-sensitive |
| `base` | 74MB | Fast | Better | Balanced |
| `small` | 244MB | Medium | Great | Higher accuracy |
| `distil-large-v3` | 756MB | Fast | Excellent | Best accuracy (default) |

### Resource Limits

Current settings in `app.py`:
- **CPU**: 4 cores
- **Memory**: 3072 MB (3GB)
- **Timeout**: 600 seconds (10 minutes)
- **Scale-down**: 30 seconds idle before shutdown

## Cost Estimates

Modal pricing: ~$0.00003/second of compute

| Audio Length | Processing Time | Cost |
|--------------|-------------------|------|
| 60 seconds | ~5 seconds | ~$0.00015 |
| 5 minutes | ~20 seconds | ~$0.0006 |
| 30 minutes | ~2 minutes | ~$0.0036 |
| 1 hour | ~4 minutes | ~$0.0072 |

**Monthly estimates (distil-large-v3, 1000 transcriptions):**
- Average 60s audio: ~$0.15/month
- Average 5min audio: ~$0.60/month

## Development

### Local Testing

```bash
# Serve locally (auto-reloads on changes)
modal serve app.py
```

### Testing with Python

```python
import requests

API_URL = "https://your-workspace--transcription-api-transcriber.modal.run"

# Transcribe file
with open("audio.mp3", "rb") as f:
    response = requests.post(
        f"{API_URL}/transcribe",
        files={"file": f},
        data={"response_format": "json"},
    )
    
result = response.json()
print(result["text"])
```

## Architecture

```
Client Request
    ↓
Modal HTTPS Endpoint (always available)
    ↓
Container spins up (if cold)
    ↓
Faster-whisper transcribes (PyAV handles audio)
    ↓
Response returned
    ↓
Container shuts down (30s idle)
```

**Key Design Decisions:**
- **CPU-only with INT8**: 4x faster than fp32, 4x less memory
- **Faster-whisper**: Optimized CTranslate2 backend
- **Scale-to-zero**: No idle costs
- **Model caching**: Downloaded once per container

## Supported File Formats

**Audio:** mp3, wav, m4a, flac, ogg, wma, aac
**Video:** mp4, mov, avi, mkv, webm, m4v

Any format PyAV can decode should work.

## Agent Integration (MCP Compatible)

The API includes an **MCP-compatible CLI tool** that allows AI agents (Claude, Cursor, etc.) to discover and use the transcription service.

See `agent-tool/README.md` for complete setup.

## Large Files & Streaming

### Current Limitations

- **Max upload size**: 500MB
- **Request timeout**: 10 minutes per transcription
- **Processing model**: Single-pass, no real-time progress

**Files that work well:**
- Podcasts: ~30-60 minutes (50-150MB)
- Interviews: ~10-30 minutes (20-80MB)
- Voice messages: ~1-5 minutes (2-10MB)

### Solutions for Large Files

**Client-Side Chunking** ⭐ Recommended
See `examples/chunking_example.ts` for production-ready implementation.

## Security Considerations

- No data persistence between requests (stateless)
- Temp files cleaned up after each transcription
- Consider rate limiting in front-end proxy if public API

## Limitations

- **No GPU**: CPU only (cheaper but slower)
- **No persistent state**: Each request independent
- **No queue system**: Handle concurrency via Modal scaling
- **Single-container processing**: One transcription per container

## License

MIT - Free for commercial use.

## Support

- Modal docs: https://modal.com/docs
- Faster-whisper: https://github.com/SYSTRAN/faster-whisper
- PyAV docs: https://pyav.org/docs/stable/

---

**Built with:** Modal + Faster-whisper + PyAV + FastAPI
