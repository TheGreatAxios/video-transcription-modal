#!/usr/bin/env bun
/**
 * Client-Side Chunking Example
 * 
 * Demonstrates how to process large audio/video files (>500MB or >30 min)
 * by splitting them into chunks and transcribing each chunk separately.
 * 
 * Usage:
 *   bun run chunking_example.ts ./long-lecture.mp4 --chunk-duration 300
 * 
 * How it works:
 *   1. Split large file into 5-minute (300s) chunks using ffmpeg
 *   2. Upload each chunk to transcription API in parallel
 *   3. Collect results and adjust timestamps
 *   4. Stitch chunks back into single transcript
 */

import { $ } from 'bun';
import { Glob } from 'bun';
import * as fs from 'fs';
import * as path from 'path';

// Configuration
const API_URL = process.env.TRANSCRIPTION_API_URL || 'https://your-workspace--transcription-api-transcriber.modal.run';

interface TranscriptionResult {
  text: string;
  segments: Array<{
    id: number;
    start: number;
    end: number;
    text: string;
  }>;
  language: string;
  duration: number;
}

interface ChunkResult {
  chunkIndex: number;
  chunkFile: string;
  timeOffset: number;  // Seconds to add to all timestamps
  result: TranscriptionResult;
  success: boolean;
  error?: string;
}

/**
 * Split a large audio/video file into chunks
 * 
 * ffmpeg options:
 *   -f segment         Use segment muxer
 *   -segment_time 300  Split every 300 seconds (5 minutes)
 *   -c copy           Copy codec (no re-encoding, fast)
 *   -reset_timestamps 1 Reset timestamps for each chunk
 */
async function splitFileIntoChunks(
  inputFile: string,
  outputDir: string,
  chunkDurationSeconds: number = 300
): Promise<string[]> {
  console.log(`\n🔪 Splitting ${inputFile} into ${chunkDurationSeconds}s chunks...`);
  
  const basename = path.basename(inputFile, path.extname(inputFile));
  const outputPattern = path.join(outputDir, `${basename}_chunk_%03d.mp3`);
  
  // Split using ffmpeg segment muxer
  // -c copy is fast (no re-encoding), but may cut at non-keyframes
  // For video, we use -c copy for speed, but audio always works
  const cmd = [
    'ffmpeg',
    '-i', inputFile,
    '-f', 'segment',
    '-segment_time', chunkDurationSeconds.toString(),
    '-c', 'copy',           // Copy codec (fast, no quality loss)
    '-reset_timestamps', '1', // Reset timestamps in each chunk
    '-map', '0:a',          // Only audio (for video files)
    '-y',                   // Overwrite output
    outputPattern
  ];
  
  console.log(`Running: ${cmd.join(' ')}`);
  
  const proc = Bun.spawn(cmd, {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  
  const exitCode = await proc.exited;
  
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`ffmpeg failed: ${stderr}`);
  }
  
  // Find all generated chunks
  const chunks: string[] = [];
  const glob = new Glob(`${basename}_chunk_*.mp3`);
  
  for await (const file of glob.scan(outputDir)) {
    chunks.push(path.join(outputDir, file));
  }
  
  // Sort chunks by filename (chunk_001, chunk_002, etc.)
  chunks.sort();
  
  console.log(`✅ Created ${chunks.length} chunks`);
  
  // Log chunk sizes
  for (let i = 0; i < chunks.length; i++) {
    const stats = fs.statSync(chunks[i]);
    console.log(`   Chunk ${i + 1}: ${(stats.size / 1024 / 1024).toFixed(1)}MB`);
  }
  
  return chunks;
}

/**
 * Transcribe a single chunk
 */
async function transcribeChunk(
  chunkFile: string,
  chunkIndex: number,
  timeOffset: number
): Promise<ChunkResult> {
  const chunkName = path.basename(chunkFile);
  console.log(`\n🎤 Processing chunk ${chunkIndex + 1}: ${chunkName}`);
  
  try {
    // Read chunk file
    const file = Bun.file(chunkFile);
    if (!(await file.exists())) {
      throw new Error('Chunk file not found');
    }
    
    // Prepare form data
    const formData = new FormData();
    formData.append('file', new File([await file.arrayBuffer()], chunkName));
    formData.append('response_format', 'json');
    formData.append('language', 'en');
    
    // Call transcription API
    const startTime = Date.now();
    const response = await fetch(`${API_URL}/transcribe`, {
      method: 'POST',
      body: formData,
    });
    const duration = Date.now() - startTime;
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API error ${response.status}: ${error}`);
    }
    
    const result: TranscriptionResult = await response.json();
    
    console.log(`   ✅ Chunk ${chunkIndex + 1} complete (${(duration / 1000).toFixed(1)}s)`);
    console.log(`      Text preview: "${result.text.substring(0, 60)}..."`);
    console.log(`      Segments: ${result.segments.length}, Duration: ${result.duration.toFixed(1)}s`);
    
    return {
      chunkIndex,
      chunkFile,
      timeOffset,
      result,
      success: true,
    };
    
  } catch (error) {
    console.error(`   ❌ Chunk ${chunkIndex + 1} failed: ${error}`);
    return {
      chunkIndex,
      chunkFile,
      timeOffset,
      result: { text: '', segments: [], language: '', duration: 0 },
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Process all chunks in parallel with concurrency limit
 */
async function processChunksParallel(
  chunks: string[],
  chunkDuration: number,
  concurrency: number = 3
): Promise<ChunkResult[]> {
  console.log(`\n⚡ Processing ${chunks.length} chunks with concurrency ${concurrency}...`);
  
  const results: ChunkResult[] = [];
  const queue = [...chunks.entries()]; // [index, file][]
  const inProgress = new Set<Promise<void>>();
  
  async function processNext(): Promise<void> {
    const next = queue.shift();
    if (!next) return;
    
    const [index, chunkFile] = next;
    const timeOffset = index * chunkDuration; // Calculate time offset for this chunk
    
    const promise = transcribeChunk(chunkFile, index, timeOffset).then(result => {
      results.push(result);
    });
    
    inProgress.add(promise);
    await promise;
    inProgress.delete(promise);
    
    // Recursively process next
    await processNext();
  }
  
  // Start initial batch of workers
  const workers = Array(Math.min(concurrency, chunks.length))
    .fill(null)
    .map(() => processNext());
  
  await Promise.all(workers);
  
  return results;
}

/**
 * Stitch chunks together into final transcript
 * 
 * Key challenge: Adjust timestamps for continuity
 * Each chunk's timestamps start at 0, but we need them to be continuous
 */
function stitchTranscript(results: ChunkResult[]): TranscriptionResult {
  console.log('\n🧵 Stitching chunks together...');
  
  // Sort by chunk index
  results.sort((a, b) => a.chunkIndex - b.chunkIndex);
  
  const fullText: string[] = [];
  const allSegments: TranscriptionResult['segments'] = [];
  let totalDuration = 0;
  let language = '';
  let segmentId = 0;
  
  for (const result of results) {
    if (!result.success) {
      console.warn(`   ⚠️  Skipping failed chunk ${result.chunkIndex + 1}`);
      continue;
    }
    
    // Add text
    if (result.result.text) {
      fullText.push(result.result.text);
    }
    
    // Adjust segment timestamps and add to full list
    for (const segment of result.result.segments) {
      allSegments.push({
        id: segmentId++,
        start: segment.start + result.timeOffset,
        end: segment.end + result.timeOffset,
        text: segment.text,
      });
    }
    
    // Accumulate duration
    totalDuration += result.result.duration;
    
    // Capture language from first successful chunk
    if (!language && result.result.language) {
      language = result.result.language;
    }
  }
  
  console.log(`   ✅ Created ${allSegments.length} total segments`);
  console.log(`   ✅ Total duration: ${totalDuration.toFixed(1)}s (${(totalDuration / 60).toFixed(1)} min)`);
  
  return {
    text: fullText.join(' '),
    segments: allSegments,
    language,
    duration: totalDuration,
  };
}

/**
 * Save transcript in various formats
 */
async function saveTranscript(
  transcript: TranscriptionResult,
  outputPath: string,
  format: 'json' | 'srt' | 'txt' = 'json'
): Promise<void> {
  const outputBase = outputPath.replace(/\.[^/.]+$/, '');
  
  switch (format) {
    case 'json':
      await Bun.write(`${outputBase}.json`, JSON.stringify(transcript, null, 2));
      console.log(`   💾 Saved: ${outputBase}.json`);
      break;
      
    case 'srt':
      const srtContent = generateSRT(transcript.segments);
      await Bun.write(`${outputBase}.srt`, srtContent);
      console.log(`   💾 Saved: ${outputBase}.srt`);
      break;
      
    case 'txt':
      await Bun.write(`${outputBase}.txt`, transcript.text);
      console.log(`   💾 Saved: ${outputBase}.txt`);
      break;
  }
}

/**
 * Generate SRT format from segments
 */
function generateSRT(segments: TranscriptionResult['segments']): string {
  return segments.map((seg, idx) => {
    const start = formatSRTTime(seg.start);
    const end = formatSRTTime(seg.end);
    return `${idx + 1}\n${start} --> ${end}\n${seg.text}\n`;
  }).join('\n');
}

function formatSRTTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
}

/**
 * Clean up temporary chunk files
 */
async function cleanup(chunks: string[], outputDir: string): Promise<void> {
  console.log('\n🧹 Cleaning up...');
  
  for (const chunk of chunks) {
    try {
      await fs.promises.unlink(chunk);
    } catch (error) {
      console.warn(`   ⚠️  Failed to delete ${chunk}`);
    }
  }
  
  console.log(`   ✅ Deleted ${chunks.length} temporary chunks`);
}

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  
  if (args.length < 1) {
    console.log('Usage: bun run chunking_example.ts <input-file> [options]');
    console.log('');
    console.log('Options:');
    console.log('  --chunk-duration <seconds>  Duration of each chunk (default: 300 = 5 min)');
    console.log('  --concurrency <number>       Number of parallel uploads (default: 3)');
    console.log('  --output-format <format>     Output format: json, srt, txt (default: json)');
    console.log('  --keep-chunks               Keep temporary chunk files (for debugging)');
    console.log('');
    console.log('Environment:');
    console.log('  TRANSCRIPTION_API_URL     API endpoint URL');
    console.log('  TRANSCRIPTION_API_TOKEN   Bearer token');
    console.log('');
    console.log('Example:');
    console.log('  bun run chunking_example.ts ./long-lecture.mp4 --chunk-duration 300');
    process.exit(1);
  }
  
  const inputFile = args[0];
  
  // Parse options
  const chunkDuration = parseInt(getArg(args, '--chunk-duration') || '300');
  const concurrency = parseInt(getArg(args, '--concurrency') || '3');
  const outputFormat = (getArg(args, '--output-format') || 'json') as 'json' | 'srt' | 'txt';
  const keepChunks = args.includes('--keep-chunks');
  
  // Validate input
  if (!fs.existsSync(inputFile)) {
    console.error(`Error: File not found: ${inputFile}`);
    process.exit(1);
  }
  
  if (!API_TOKEN) {
    console.error('Error: TRANSCRIPTION_API_TOKEN not set');
    process.exit(1);
  }
  
  const stats = fs.statSync(inputFile);
  console.log(`\n📁 Input file: ${inputFile}`);
  console.log(`   Size: ${(stats.size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`   Chunk duration: ${chunkDuration}s (${(chunkDuration / 60).toFixed(1)} min)`);
  console.log(`   Concurrency: ${concurrency} parallel uploads`);
  
  // Create temp directory for chunks
  const tempDir = fs.mkdtempSync('/tmp/transcribe-chunks-');
  console.log(`   Temp directory: ${tempDir}`);
  
  try {
    // Step 1: Split into chunks
    const chunks = await splitFileIntoChunks(inputFile, tempDir, chunkDuration);
    
    if (chunks.length === 0) {
      throw new Error('No chunks created');
    }
    
    // Step 2: Process chunks in parallel
    const startTime = Date.now();
    const results = await processChunksParallel(chunks, chunkDuration, concurrency);
    const processingTime = Date.now() - startTime;
    
    // Report results
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    
    console.log(`\n📊 Processing complete:`);
    console.log(`   Successful: ${successful}/${chunks.length} chunks`);
    console.log(`   Failed: ${failed}/${chunks.length} chunks`);
    console.log(`   Total time: ${(processingTime / 1000).toFixed(1)}s`);
    
    if (successful === 0) {
      throw new Error('All chunks failed');
    }
    
    // Step 3: Stitch together
    const transcript = stitchTranscript(results);
    
    // Step 4: Save output
    const outputPath = inputFile.replace(/\.[^/.]+$/, `_transcript.${outputFormat}`);
    await saveTranscript(transcript, outputPath, outputFormat);
    
    // Step 5: Cleanup (unless --keep-chunks)
    if (!keepChunks) {
      await cleanup(chunks, tempDir);
      fs.rmdirSync(tempDir);
    } else {
      console.log(`\n📦 Kept chunks in: ${tempDir}`);
    }
    
    console.log('\n✨ Done!');
    console.log(`   Output: ${outputPath.replace(/\.[^/.]+$/, `.${outputFormat}`)}`);
    console.log(`   Transcript length: ${transcript.text.length} characters`);
    console.log(`   Word count: ~${transcript.text.split(/\s+/).length} words`);
    
  } catch (error) {
    console.error(`\n❌ Error: ${error}`);
    
    // Cleanup on error
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (e) {
      // Ignore cleanup errors
    }
    
    process.exit(1);
  }
}

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx < args.length - 1) {
    return args[idx + 1];
  }
  return undefined;
}

// Run main
main();
