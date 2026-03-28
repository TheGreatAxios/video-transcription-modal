#!/usr/bin/env bun
/**
 * Transcribe CLI - Agent Tool for Whisper Transcription API
 * 
 * This CLI wraps the Modal transcription API and exposes it as an MCP-compatible
 * tool that agents (Claude, Cursor, etc.) can discover and use.
 * 
 * Setup:
 *   bun install
 *   export TRANSCRIPTION_API_URL="https://your-workspace--transcription-api-transcriber.modal.run"
 * 
 * Usage:
 *   bun run transcribe.ts transcribe ./video.mp4
 *   bun run transcribe.ts transcribe ./audio.mp3 --language en --format json
 * 
 * Agent Integration:
 *   bun run transcribe.ts mcp add  # Register with your agent
 */

import { Cli, z } from 'incur'

// Configuration from environment
const API_URL = process.env.TRANSCRIPTION_API_URL || 'https://your-workspace--transcription-api-transcriber.modal.run'

// Create the CLI
const cli = Cli.create('transcribe', {
  version: '1.0.0',
  description: 'Transcribe audio and video files using Whisper API',
  env: z.object({
    TRANSCRIPTION_API_URL: z.string().default(API_URL).describe('Transcription API endpoint'),
  }),
  sync: {
    depth: 1,
    suggestions: [
      'transcribe a video file to get subtitles',
      'convert audio to text for note-taking',
      'generate SRT subtitles for a movie',
    ],
  },
})

// Transcribe command - main functionality
cli.command('transcribe', {
  description: 'Transcribe an audio or video file',
  args: z.object({
    file: z.string().describe('Path to audio or video file (mp3, mp4, mov, wav, etc.)'),
  }),
  options: z.object({
    language: z.string().optional().describe('Language code (e.g., en, es, fr). Auto-detect if not specified'),
    format: z.enum(['json', 'text', 'srt', 'vtt']).default('json').describe('Output format'),
    output: z.string().optional().describe('Output file path (optional, defaults to stdout)'),
  }),
  alias: {
    language: 'l',
    format: 'f',
    output: 'o',
  },
  output: z.object({
    text: z.string().describe('Full transcript text'),
    segments: z.array(z.object({
      id: z.number(),
      start: z.number(),
      end: z.number(),
      text: z.string(),
    })).optional().describe('Timestamped segments (json format only)'),
    language: z.string().describe('Detected or specified language'),
    duration: z.number().describe('Audio duration in seconds'),
    file: z.string().describe('Input file path'),
  }),
  examples: [
    {
      args: { file: './interview.mp4' },
      description: 'Transcribe a video interview to JSON',
    },
    {
      args: { file: './podcast.mp3' },
      options: { format: 'text' },
      description: 'Convert podcast to plain text',
    },
    {
      args: { file: './lecture.mov' },
      options: { format: 'srt', output: './lecture.srt' },
      description: 'Generate SRT subtitles for a lecture video',
    },
    {
      args: { file: './meeting.mp4' },
      options: { language: 'en', format: 'json' },
      description: 'Transcribe meeting in English with timestamps',
    },
  ],
  run(c) {
    return transcribeFile(c.args.file, c.options)
  },
})

// Batch transcribe multiple files
cli.command('batch', {
  description: 'Transcribe multiple files in batch',
  args: z.object({
    files: z.array(z.string()).describe('Paths to audio/video files'),
  }),
  options: z.object({
    language: z.string().optional().describe('Language code for all files'),
    format: z.enum(['json', 'text', 'srt', 'vtt']).default('json'),
    outputDir: z.string().optional().describe('Output directory for results'),
  }),
  output: z.object({
    results: z.array(z.object({
      file: z.string(),
      success: z.boolean(),
      text: z.string().optional(),
      error: z.string().optional(),
    })),
    total: z.number(),
    successful: z.number(),
    failed: z.number(),
  }),
  examples: [
    {
      args: { files: ['./video1.mp4', './video2.mp4'] },
      description: 'Transcribe multiple videos',
    },
  ],
  async run(c) {
    const results = []
    let successful = 0
    let failed = 0

    for (const file of c.args.files) {
      try {
        const result = await transcribeFile(file, {
          language: c.options.language,
          format: c.options.format,
        })
        
        results.push({
          file,
          success: true,
          text: result.text,
        })
        successful++
        
        // Save to output directory if specified
        if (c.options.outputDir) {
          const outputPath = `${c.options.outputDir}/${file.split('/').pop()?.replace(/\.[^/.]+$/, `.${c.options.format}`)}`
          await Bun.write(outputPath, JSON.stringify(result, null, 2))
        }
      } catch (error) {
        results.push({
          file,
          success: false,
          error: (error as Error).message,
        })
        failed++
      }
    }

    return {
      results,
      total: c.args.files.length,
      successful,
      failed,
    }
  },
})

// Helper function to transcribe a file
async function transcribeFile(
  filePath: string,
  options: { language?: string; format: string; output?: string }
) {
  const file = Bun.file(filePath)
  
  if (!(await file.exists())) {
    throw new Error(`File not found: ${filePath}`)
  }

  // Create form data
  const formData = new FormData()
  formData.append('file', new File([await file.arrayBuffer()], filePath.split('/').pop() || 'file'))
  formData.append('response_format', options.format)
  if (options.language) {
    formData.append('language', options.language)
  }

  // Send request
  const response = await fetch(`${API_URL}/transcribe`, {
    method: 'POST',
    body: formData,
  })

  // Handle errors
  if (response.status === 413) {
    throw new Error('File too large. Maximum size is 500MB.')
  } else if (response.status === 504) {
    throw new Error('Request timed out. File may be too long.')
  } else if (!response.ok) {
    throw new Error(`API error ${response.status}: ${await response.text()}`)
  }

  // Parse response
  let result: any
  if (options.format === 'json') {
    result = await response.json()
  } else {
    const text = await response.text()
    result = {
      text,
      language: options.language || 'auto',
      duration: 0,
      segments: [],
    }
  }

  // Add file info
  result.file = filePath

  // Save to output file if specified
  if (options.output) {
    if (options.format === 'json') {
      await Bun.write(options.output, JSON.stringify(result, null, 2))
    } else {
      await Bun.write(options.output, result.text || result)
    }
  }

  return result
}

// Serve the CLI
cli.serve()
export default cli
