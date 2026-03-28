/**
 * Example: Transcribe audio/video using Bun
 * 
 * This example shows how to send files to the Whisper transcription API
 * using Bun's native fetch API.
 * 
 * Requirements:
 *   bun install
 * 
 * Run:
 *   bun run bun_example.ts
 */

// Configuration - Update this with your actual URL
const API_URL = "https://your-workspace--transcription-api-transcriber.modal.run";

/**
 * Send a file to the transcription API
 */
async function transcribeFile(
  filePath: string,
  options: {
    language?: string;
    responseFormat?: "json" | "text" | "srt" | "vtt";
  } = {}
): Promise<any> {
  const { language, responseFormat = "json" } = options;
  
  // Read file
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    throw new Error(`File not found: ${filePath}`);
  }
  
  // Create form data
  const formData = new FormData();
  formData.append("file", new File([await file.arrayBuffer()], filePath.split('/').pop() || 'file'));
  formData.append("response_format", responseFormat);
  if (language) {
    formData.append("language", language);
  }
  
  console.log(`Uploading ${filePath}...`);
  
  // Send request
  const response = await fetch(`${API_URL}/transcribe`, {
    method: "POST",
    body: formData,
  });
  
  // Check for errors
  if (response.status === 413) {
    throw new Error("File too large. Maximum size is 500MB.");
  } else if (response.status === 504) {
    throw new Error("Request timed out. File may be too long.");
  } else if (!response.ok) {
    throw new Error(`Error ${response.status}: ${await response.text()}`);
  }
  
  // Parse response based on format
  if (responseFormat === "json") {
    return await response.json();
  } else {
    return await response.text();
  }
}

/**
 * Pretty print the transcription result
 */
function printTranscript(result: any, formatType: string): void {
  if (formatType === "json") {
    console.log(`\nTranscript: ${result.text}`);
    console.log(`\nLanguage: ${result.language}`);
    console.log(`Duration: ${result.duration.toFixed(1)} seconds`);
    console.log(`\nSegments:`);
    for (const seg of result.segments) {
      const start = formatTime(seg.start);
      const end = formatTime(seg.end);
      console.log(`  [${start} -> ${end}] ${seg.text}`);
    }
  } else {
    console.log(result);
  }
}

/**
 * Format seconds as MM:SS
 */
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Save subtitle content to file
 */
async function saveSubtitles(filePath: string, content: string, formatType: string): Promise<string> {
  const outputPath = filePath.replace(/\.[^/.]+$/, `.${formatType}`);
  await Bun.write(outputPath, content);
  console.log(`Saved subtitles to: ${outputPath}`);
  return outputPath;
}

// Main execution
async function main(): Promise<void> {
  // Example 1: Transcribe a video file to JSON
  console.log("=" .repeat(50));
  console.log("Example 1: Video to JSON");
  console.log("=" .repeat(50));
  
  try {
    const result = await transcribeFile("sample-video.mp4", {
      language: "en",
      responseFormat: "json",
    });
    printTranscript(result, "json");
  } catch (error) {
    if ((error as Error).message.includes("File not found")) {
      console.log("Note: Create 'sample-video.mp4' to test this example");
    } else {
      console.log(`Error: ${error}`);
    }
  }
  
  // Example 2: Transcribe audio to plain text
  console.log("\n" + "=" .repeat(50));
  console.log("Example 2: Audio to Text");
  console.log("=" .repeat(50));
  
  try {
    const result = await transcribeFile("sample-audio.mp3", {
      responseFormat: "text",
    });
    console.log(`Transcript:\n${result}`);
  } catch (error) {
    if ((error as Error).message.includes("File not found")) {
      console.log("Note: Create 'sample-audio.mp3' to test this example");
    } else {
      console.log(`Error: ${error}`);
    }
  }
  
  // Example 3: Generate SRT subtitles
  console.log("\n" + "=" .repeat(50));
  console.log("Example 3: Video to SRT Subtitles");
  console.log("=" .repeat(50));
  
  try {
    const result = await transcribeFile("sample-video.mp4", {
      responseFormat: "srt",
    });
    const outputFile = await saveSubtitles("sample-video.mp4", result, "srt");
    console.log(`Generated subtitles: ${outputFile}`);
  } catch (error) {
    if ((error as Error).message.includes("File not found")) {
      console.log("Note: Create 'sample-video.mp4' to test this example");
    } else {
      console.log(`Error: ${error}`);
    }
  }
}

// Run the examples
main();
