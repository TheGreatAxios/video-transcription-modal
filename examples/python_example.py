"""
Example: Transcribe audio/video using Python requests library

This example shows how to send files to the Whisper transcription API
and handle the response in different formats.
"""

import requests
import sys
from pathlib import Path
from typing import Optional

# Configuration - Update this with your actual URL
API_URL: str = "https://your-workspace--transcription-api-transcriber.modal.run"


def transcribe_file(file_path: str, language: Optional[str] = None, response_format: str = "json"):
    """
    Send a file to the transcription API.

    Args:
        file_path: Path to audio or video file
        language: Optional language code (e.g., 'en', 'es', 'fr')
        response_format: 'json', 'text', 'srt', or 'vtt'

    Returns:
        Response data (dict for json, string for text/srt/vtt)
    """
    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    # Prepare the request
    data = {"response_format": response_format}
    if language:
        data["language"] = language

    # Open and send the file
    with open(path, "rb") as f:
        files = {"file": (path.name, f)}

        print(f"Uploading {path.name}...")
        response = requests.post(
            f"{API_URL}/transcribe",
            files=files,
            data=data,
            timeout=300,  # 5 minute timeout for large files
        )

    # Check for errors
    if response.status_code == 413:
        raise Exception("File too large. Maximum size is 500MB.")
    elif response.status_code == 504:
        raise Exception("Request timed out. File may be too long.")
    elif response.status_code != 200:
        raise Exception(f"Error {response.status_code}: {response.text}")

    # Parse response based on format
    if response_format == "json":
        return response.json()
    else:
        return response.text


def print_transcript(result, format_type: str):
    """Pretty print the transcription result."""
    if format_type == "json":
        print(f"\nTranscript: {result['text']}")
        print(f"\nLanguage: {result['language']}")
        print(f"Duration: {result['duration']:.1f} seconds")
        print(f"\nSegments:")
        for seg in result["segments"]:
            start = format_time(seg["start"])
            end = format_time(seg["end"])
            print(f"  [{start} -> {end}] {seg['text']}")
    else:
        print(result)


def format_time(seconds: float) -> str:
    """Format seconds as MM:SS."""
    mins = int(seconds // 60)
    secs = int(seconds % 60)
    return f"{mins:02d}:{secs:02d}"


def save_subtitles(file_path: str, content: str, format_type: str):
    """Save subtitle content to file."""
    output_path = Path(file_path).with_suffix(f".{format_type}")
    output_path.write_text(content)
    print(f"Saved subtitles to: {output_path}")
    return output_path


if __name__ == "__main__":
    # Example 1: Transcribe a video file to JSON
    print("=" * 50)
    print("Example 1: Video to JSON")
    print("=" * 50)

    try:
        result = transcribe_file(
            file_path="sample-video.mp4", language="en", response_format="json"
        )
        print_transcript(result, "json")
    except FileNotFoundError:
        print("Note: Create 'sample-video.mp4' to test this example")
    except Exception as e:
        print(f"Error: {e}")

    # Example 2: Transcribe audio to plain text
    print("\n" + "=" * 50)
    print("Example 2: Audio to Text")
    print("=" * 50)

    try:
        result = transcribe_file(file_path="sample-audio.mp3", response_format="text")
        print(f"Transcript:\n{result}")
    except FileNotFoundError:
        print("Note: Create 'sample-audio.mp3' to test this example")
    except Exception as e:
        print(f"Error: {e}")

    # Example 3: Generate SRT subtitles
    print("\n" + "=" * 50)
    print("Example 3: Video to SRT Subtitles")
    print("=" * 50)

    try:
        result = transcribe_file(file_path="sample-video.mp4", response_format="srt")
        output_file = save_subtitles("sample-video.mp4", result, "srt")
        print(f"Generated subtitles: {output_file}")
    except FileNotFoundError:
        print("Note: Create 'sample-video.mp4' to test this example")
    except Exception as e:
        print(f"Error: {e}")
