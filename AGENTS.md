# Agent Guidelines - Transcription API

## Project Overview

**Video Transcription API** - A serverless, CPU-optimized transcription service running on Modal. Uses faster-whisper with INT8 quantization for efficient inference.

**Stack:** Modal + Faster-whisper + PyAV + FastAPI
**Model:** distil-large-v3 (~95% accuracy, English optimized)
**Resources:** 4 CPUs, 3GB RAM, 10min timeout

## Quick Reference

### Deploy
```bash
modal deploy app.py
```

### Test
```bash
curl -X POST https://workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@audio.mp3" \
  -F "response_format=json"
```

### Logs
```bash
modal app logs transcription-api --follow
```

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│   Client    │────▶│ Modal Cloud  │────▶│ Container   │
└─────────────┘     └──────────────┘     └─────────────┘
                           │                      │
                           ▼                      ▼
                    ┌─────────────┐       ┌─────────────┐
                    │ Cold Start  │──────▶│ Model Load  │
                    │ (10-15s)    │       │ (5s)        │
                    └─────────────┘       └─────────────┘
                                                   │
                                                   ▼
                                            ┌─────────────┐
                                            │ Transcribe  │
                                            │ (5-60s)     │
                                            └─────────────┘
```

**Cold Start Breakdown:**
1. Container startup: ~5s
2. Model download (first time): ~10s (cached after)
3. Model load to memory: ~5s
4. Total cold start: ~15-20s

## Key Files

| File | Purpose | Modify When |
|------|---------|-------------|
| `app.py` | Main API server | Changing model, resources, or endpoints |
| `README.md` | User documentation | Feature changes, API updates |
| `INTEGRATION_EXAMPLES.md` | Integration patterns | Adding new integration methods |
| `examples/*.py` | Python examples | API changes |
| `examples/*.ts` | TypeScript examples | API changes |
| `agent-tool/` | MCP CLI tool | CLI feature changes |

## Configuration

### Environment Variables

Create `.env` file (never commit this):
```bash
WHISPER_MODEL=distil-large-v3    # tiny, base, small, distil-large-v3
MAX_UPLOAD_SIZE_MB=500           # Max file size
```

### Resource Tuning

In `app.py`:
```python
@app.cls(
    cpu=4.0,              # More CPUs = faster (but linear cost)
    memory=3072,          # 3GB works for all models
    timeout=600,          # 10 minutes max
    scaledown_window=30,  # Idle time before shutdown
)
```

**When to adjust:**
- **Increase CPU**: If transcription too slow (but costs more)
- **Increase memory**: Only if OOM errors (rare with INT8)
- **Increase timeout**: For very long files (>1 hour)

## Model Selection

| Model | Size | Speed | Accuracy | RAM Usage | Use Case |
|-------|------|-------|----------|-----------|----------|
| tiny | 39MB | ⚡ 10s | ~75% | ~500MB | Testing, real-time |
| base | 74MB | ⚡ 15s | ~80% | ~800MB | Fast transcription |
| small | 244MB | 🐢 40s | ~88% | ~1.5GB | Good accuracy |
| **distil-large-v3** | 756MB | ⚡ 20s | ~95% | ~2.5GB | **Best (default)** |

**Rule of thumb:**
- Testing/developing: Use `base`
- Production: Use `distil-large-v3`
- Only change if you have specific latency requirements

## API Endpoints

### POST /transcribe
Main transcription endpoint.

**Request:**
```bash
curl -X POST https://workspace--transcription-api-transcriber.modal.run/transcribe \
  -F "file=@video.mp4" \
  -F "language=en" \
  -F "response_format=json"
```

**Parameters:**
- `file` (required): Audio/video file
- `language` (optional): Language code (e.g., "en", "es")
- `response_format` (optional): `json` (default), `text`, `srt`, `vtt`

**Response (JSON):**
```json
{
  "text": "Full transcript...",
  "segments": [
    {"id": 0, "start": 0.0, "end": 5.2, "text": "Hello"}
  ],
  "language": "en",
  "duration": 120.5
}
```

## Common Tasks

### Add a New Output Format

1. Add format option to `transcribe()` method
2. Add format logic in response handling
3. Update examples to support new format
4. Update README.md documentation

### Change Model

Edit `app.py` line 17:
```python
MODEL_NAME = os.getenv("WHISPER_MODEL", "small")  # Change default
```

Then deploy:
```bash
modal deploy app.py
```

Model downloads automatically on first request.

### Debug Deployment Issues

**Check logs:**
```bash
modal app logs transcription-api --follow
```

**Common issues:**
- "container exited": Check logs for import errors
- "timeout": File too long, increase `timeout=` in app.py
- "OOM": Reduce batch size or use smaller model
- "model not found": Check model name spelling

### Add Authentication (if needed)

Current: No auth (public endpoint)

To add auth:
1. Add secret to Modal: `modal secret create api-token TOKEN=xyz`
2. Add auth middleware in `app.py`
3. Update examples to include token header

## Performance Optimization

### Speed Up Transcription

1. **Use smaller model** (trade accuracy for speed)
2. **Increase CPUs** (linear speedup, linear cost)
3. **Pre-download model** (eliminates cold start download time)
4. **Keep containers warm** (disable scale-to-zero, costs more)

### Reduce Costs

1. **Use INT8 quantization** (already enabled, 4x memory savings)
2. **Scale-to-zero** (already enabled, no idle costs)
3. **Batch processing** (process multiple files in one container)
4. **Shorter scaledown_window** (30s default, reduce if traffic is bursty)

## Testing

### Local Testing
```bash
modal serve app.py
```

Auto-reloads on code changes. Uses local environment.

### Integration Testing
```bash
cd examples
python python_example.py  # Test Python client
bun run bun_example.ts     # Test TypeScript client
```

### Load Testing
```bash
# Process multiple files concurrently
for file in test/*.mp3; do
  curl -X POST $API_URL/transcribe -F "file=@$file" &
done
wait
```

Modal auto-scales to handle concurrent requests.

## Deployment Checklist

Before deploying:
- [ ] Test locally with `modal serve`
- [ ] Verify model name is correct
- [ ] Check resource limits are appropriate
- [ ] Update README.md if API changed
- [ ] Update examples if endpoints changed
- [ ] Run examples to verify they work

After deploying:
- [ ] Check logs for errors
- [ ] Test endpoint with curl
- [ ] Verify response format
- [ ] Check Modal dashboard for metrics

## Troubleshooting Guide

### "Model download failed"
**Cause:** Hugging Face hub timeout or network issue
**Fix:** Retry deployment. Consider caching model in Volume for production.

### "Container memory exceeded"
**Cause:** File too large or model too big
**Fix:** 
- Reduce `MAX_UPLOAD_SIZE_MB`
- Use smaller model (base instead of distil-large-v3)
- Increase `memory=` in app.py (costs more)

### "Request timeout"
**Cause:** File takes longer than timeout to transcribe
**Fix:**
- Increase `timeout=` in app.py
- Use faster model (base instead of distil-large-v3)
- Split file into chunks (see chunking_example.ts)

### "Import error: No module named 'faster_whisper'"
**Cause:** Package not installed in Modal image
**Fix:** Rebuild image: `modal deploy app.py` (triggers rebuild)

## Best Practices

1. **Always test locally first** with `modal serve`
2. **Use specific model versions** in production (e.g., `distil-large-v3` not just `large`)
3. **Monitor costs** in Modal dashboard
4. **Set up logging** for production debugging
5. **Use client-side chunking** for files >500MB or >30 minutes
6. **Version your deployments** with Modal app names
7. **Cache models** in Modal Volume for faster cold starts (optional)

## Security Notes

- API is currently public (no auth)
- No PII persists after request completes
- Files processed in ephemeral containers
- Consider adding auth for production use
- Rate limit at edge (Cloudflare/etc) if public

## Resources

- **Modal Docs:** https://modal.com/docs
- **Faster-whisper:** https://github.com/SYSTRAN/faster-whisper
- **PyAV:** https://pyav.org/docs/stable/
- **Modal Pricing:** https://modal.com/pricing

## Getting Help

1. Check logs: `modal app logs transcription-api`
2. Test locally: `modal serve app.py`
3. Review Modal dashboard for metrics
4. Check faster-whisper GitHub for model issues

---

**Remember:** This is a stateless, serverless service. Each request runs in a fresh container. Design for failure and retries at the client level.
