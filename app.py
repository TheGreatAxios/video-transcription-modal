"""
Whisper Transcription API on Modal
CPU-optimized using faster-whisper (no GPU needed)
"""

import os
import tempfile
import time
from pathlib import Path
from typing import Optional

import modal
from fastapi import File, UploadFile, HTTPException, Form
from fastapi.responses import PlainTextResponse, JSONResponse

# Configuration
MODEL_NAME = os.getenv("WHISPER_MODEL", "distil-large-v3")
MAX_UPLOAD_SIZE_MB = int(os.getenv("MAX_UPLOAD_SIZE_MB", "500"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024

# Image with faster-whisper (CPU-optimized)
image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "faster-whisper",
    "fastapi",
    "python-multipart",
)

app = modal.App("transcription-api", image=image)


@app.cls(
    cpu=4.0,  # Use 4 CPUs for faster transcription
    memory=3072,  # 3GB - enough for faster-whisper int8 (~1.5GB usage)
    timeout=600,
    scaledown_window=30,
)
class Transcriber:
    """CPU-optimized transcription service using faster-whisper."""

    @modal.enter()
    def load_model(self):
        """Load model once when container starts."""
        from faster_whisper import WhisperModel

        print(f"[INFO] Loading model {MODEL_NAME}...", flush=True)

        # Load model on CPU with int8 quantization (fastest for CPU)
        self.model = WhisperModel(
            MODEL_NAME,
            device="cpu",
            compute_type="int8",
            cpu_threads=4,
        )
        print(f"[INFO] Model loaded (CPU, int8 quantized)", flush=True)

    @modal.fastapi_endpoint(method="POST")
    async def transcribe(
        self,
        file: UploadFile = File(...),
        language: str = Form(""),
        response_format: str = Form("json"),
    ):
        """Transcribe audio or video file."""
        import av
        import numpy as np

        request_id = f"{int(time.time() * 1000)}"
        actual_filename = file.filename or "audio.mp3"

        print(f"[INFO] [{request_id}] Request: {actual_filename}", flush=True)

        # Read file
        content = await file.read()
        print(f"[INFO] [{request_id}] File size: {len(content)} bytes", flush=True)

        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413, detail=f"File too large. Max: {MAX_UPLOAD_SIZE_MB}MB"
            )

        # Save to temp file
        with tempfile.NamedTemporaryFile(suffix=Path(actual_filename).suffix, delete=False) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        try:
            # Transcribe
            print(f"[INFO] [{request_id}] Starting transcription...", flush=True)
            start_time = time.time()

            segments, info = self.model.transcribe(
                tmp_path,
                language=language if language else None,
                beam_size=5,
                word_timestamps=True if response_format in ["srt", "vtt"] else False,
            )

            # Collect segments
            segments_list = list(segments)
            elapsed = time.time() - start_time
            print(
                f"[INFO] [{request_id}] Transcription complete in {elapsed:.2f}s ({len(segments_list)} segments)",
                flush=True,
            )

            # Format response
            full_text = " ".join([seg.text for seg in segments_list])

            if response_format == "text":
                return PlainTextResponse(content=full_text.strip())

            elif response_format == "srt":
                srt_content = self._generate_srt(segments_list)
                return PlainTextResponse(content=srt_content, media_type="text/srt")

            elif response_format == "vtt":
                vtt_content = self._generate_vtt(segments_list)
                return PlainTextResponse(content=vtt_content, media_type="text/vtt")

            else:  # json
                json_segments = []
                for i, seg in enumerate(segments_list):
                    json_segments.append(
                        {
                            "id": i,
                            "start": seg.start,
                            "end": seg.end,
                            "text": seg.text.strip(),
                        }
                    )

                return {
                    "text": full_text.strip(),
                    "segments": json_segments,
                    "language": language or info.language,
                    "duration": segments_list[-1].end if segments_list else 0,
                }

        finally:
            # Cleanup
            os.unlink(tmp_path)

    def _generate_srt(self, segments):
        """Generate SRT format."""
        lines = []
        for i, seg in enumerate(segments, 1):
            start = self._format_timestamp_srt(seg.start)
            end = self._format_timestamp_srt(seg.end)
            lines.append(f"{i}\n{start} --> {end}\n{seg.text.strip()}\n")
        return "\n".join(lines)

    def _generate_vtt(self, segments):
        """Generate VTT format."""
        lines = ["WEBVTT\n"]
        for seg in segments:
            start = self._format_timestamp_vtt(seg.start)
            end = self._format_timestamp_vtt(seg.end)
            lines.append(f"{start} --> {end}\n{seg.text.strip()}\n")
        return "\n".join(lines)

    def _format_timestamp_srt(self, seconds):
        """Format to SRT: HH:MM:SS,mmm"""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        millis = int((seconds % 1) * 1000)
        return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"

    def _format_timestamp_vtt(self, seconds):
        """Format to VTT: HH:MM:SS.mmm"""
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        millis = int((seconds % 1) * 1000)
        return f"{hours:02d}:{minutes:02d}:{secs:02d}.{millis:03d}"


@app.local_entrypoint()
def main():
    print("Deploy with: modal deploy app.py")
    print(
        "Test with: curl -X POST https://your-workspace--transcription-api-transcriber.modal.run/transcribe -F 'file=@audio.mp3'"
    )
