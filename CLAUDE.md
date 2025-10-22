# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Extab is a Tauri-based desktop application that serves as an AI assistant for meetings, interviews, and conversations. It's a privacy-first alternative to Cluely, combining React/TypeScript frontend with Rust backend. The app provides a floating overlay window with AI chat, speech-to-text, screenshot capture, and system audio recording capabilities.

**Key Features:**
- Always-on-top floating window with transparent/minimal UI
- Real-time AI chat with streaming responses
- Speech-to-text (microphone + system audio capture)
- Screenshot capture with auto/manual analysis modes
- Global keyboard shortcuts for quick access
- Multi-provider AI/STT support (custom providers via cURL)
- License-based activation system with Extab API
- Cross-platform support (macOS, Windows, Linux)

## Development Commands

### Build & Run
```bash
# Install dependencies
npm install

# Development mode (starts Vite + Tauri)
npm run dev

# Production build
npm run build

# Tauri-specific commands
npm run tauri dev        # Run in dev mode
npm run tauri build      # Create production bundle
```

### Database
- Uses Tauri SQL plugin with SQLite (`extab.db`)
- Database is auto-initialized with migrations in `src-tauri/src/db/main.rs`
- Chat history and system prompts are stored in SQLite

### Environment Variables
Required at build time (set in `.env` or build environment):
- `APP_ENDPOINT` - Backend API endpoint for Extab services
- `PAYMENT_ENDPOINT` - License activation/validation endpoint
- `API_ACCESS_KEY` - API key for backend services
- `POSTHOG_API_KEY` - Analytics key (optional)

## Architecture

### Frontend (React + TypeScript)

**Core Structure:**
- `src/main.tsx` - Entry point, detects window label to render different UIs (main app vs capture overlay)
- `src/contexts/app.context.tsx` - Global app state (providers, settings, licenses)
- `src/components/completion/` - Main chat interface and input handling
- `src/components/settings/` - Settings panels (AI configs, STT, shortcuts, system prompts)
- `src/components/speech/` - Microphone and system audio capture UI
- `src/components/history/` - Chat conversation history

**State Management:**
- Context-based global state in `app.context.tsx`
- LocalStorage for settings persistence
- SQLite for chat history and system prompts
- Tauri invoke commands for Rust backend communication

**Key Hooks:**
- `useCompletion()` - Main hook for chat, handles streaming, file attachments, conversation history
- `useSystemAudio()` - System audio capture with VAD (Voice Activity Detection)
- `useGlobalShortcuts()` - Manages keyboard shortcut callbacks
- `useWindow()` - Window resizing based on content

### Backend (Rust + Tauri)

**Module Organization:**
- `src-tauri/src/lib.rs` - Main app setup, plugin initialization, command registration
- `src-tauri/src/main.rs` - Simple entry point, calls `run()` from lib
- `src-tauri/src/api.rs` - External API calls (chat streaming, STT, models, license validation)
- `src-tauri/src/window.rs` - Window positioning (top-center of screen)
- `src-tauri/src/shortcuts.rs` - Global keyboard shortcut handling
- `src-tauri/src/activate.rs` - License activation/deactivation/validation
- `src-tauri/src/capture.rs` - Screenshot capture (full screen + area selection)
- `src-tauri/src/speaker/` - System audio capture (platform-specific implementations)
- `src-tauri/src/db/` - Database migrations

**Platform-Specific Audio Capture:**
- macOS: `speaker/macos.rs` - Uses `cidre` framework for BlackHole/system audio
- Windows: `speaker/windows.rs` - Uses WASAPI for loopback audio
- Linux: `speaker/linux.rs` - Uses PulseAudio for monitor sources
- Unified interface in `speaker/mod.rs` with `SpeakerInput` and `SpeakerStream`

**Window Behavior:**
- Main window is 700x54px by default (expands on interaction)
- Positioned at top-center of screen with 54px offset
- macOS uses `tauri-nspanel` for floating panel behavior (NSPanel)
- Transparent, non-activating window that can be toggled with shortcuts

### Communication Patterns

**Frontend → Backend:**
```typescript
// Tauri invoke commands
import { invoke } from '@tauri-apps/api/core';
const result = await invoke('command_name', { param: value });
```

**Backend → Frontend:**
```rust
// Event emission
window.emit("event-name", payload)?;
```
```typescript
// Frontend listener
import { listen } from '@tauri-apps/api/event';
listen('event-name', (event) => { /* handle */ });
```

**Key Events:**
- `chat_stream_chunk` - AI response streaming chunks
- `chat_stream_complete` - AI response finished
- `captured-selection` - Screenshot area selected
- `capture-closed` - Screenshot overlay closed
- `toggle-window-visibility` - Window show/hide
- `focus-text-input` - Focus input field
- `start-audio-recording` - Start microphone capture
- `trigger-screenshot` - Capture screenshot
- `toggle-system-audio` - Toggle system audio recording

### AI Provider System

**Custom Providers via cURL:**
- Users can add custom AI/STT providers by pasting cURL commands
- cURL is parsed and converted to API request format using `@bany/curl-to-json`
- Stored in localStorage as JSON with provider metadata
- Variables in cURL (e.g., `{{API_KEY}}`) are extracted and user can fill them
- Supports both built-in providers (OpenAI, Claude, Gemini) and custom endpoints

**Provider Selection Flow:**
1. User selects provider in settings
2. Provider config stored in `SELECTED_AI_PROVIDER` localStorage key
3. `useCompletion()` hook reads provider and calls `fetchAIResponse()`
4. If Extab API is enabled, uses licensed backend instead of direct provider calls

### License System

**Activation Flow:**
1. User enters license key in settings
2. Frontend calls `activate_license_api(license_key)`
3. Backend validates with `PAYMENT_ENDPOINT/activate`
4. On success, stores `license_key`, `instance_id`, `selected_extab_model` in secure storage
5. Validation happens on app start via `validate_license_api()`

**Extab API Integration:**
- When license is active, can use Extab backend for AI/STT instead of direct provider APIs
- Backend handles provider routing, allows model selection across providers
- Reduces need for users to manage multiple API keys

### Screenshot System

**Two Capture Modes:**
1. **Full Screen:** Captures entire primary monitor instantly
2. **Area Selection:** Opens overlay window for user to drag-select region

**Processing Modes:**
- **Auto:** Immediately sends to AI with configured prompt
- **Manual:** Adds to attached files for user to submit with message
- **Selection:** Opens overlay for area selection before processing

**Implementation:**
- Uses `xcap` crate for cross-platform screen capture
- Overlay window renders selection UI (React component in `src/components/Overlay.tsx`)
- Base64-encoded PNG images sent to frontend via events
- macOS requires Screen Recording permission (checked in `useCompletion.ts`)

### Database Schema

**Tables (defined in `src-tauri/src/db/main.rs`):**
- `conversations` - Chat conversation metadata (id, title, created_at, updated_at)
- `messages` - Individual chat messages (id, conversation_id, role, content, timestamp)
- `system_prompts` - Saved system prompt templates (id, name, content, created_at)

**Access:**
- Frontend uses `@tauri-apps/plugin-sql` to query SQLite directly
- Helper functions in `src/lib/database/` wrap common queries
- Database file: `extab.db` in app data directory

## Important Patterns

### Streaming AI Responses
```typescript
// In fetchAIResponse (src/lib/functions/ai-response.function.ts)
for await (const chunk of fetchAIResponse({ ... })) {
  // Stream chunk to UI
  setResponse(prev => prev + chunk);
}
```

### System Audio Capture with VAD
```typescript
// Voice Activity Detection using @ricky0123/vad-react
<AutoSpeechVad
  onSpeechEnd={(audio) => {
    // Process audio buffer
    transcribeSpeech(audio);
  }}
/>
```

### Global Shortcuts Registration
```typescript
// Frontend sends config to backend
await invoke('update_shortcuts', {
  config: { bindings: { toggle_window: { key: 'Command+Shift+Space', enabled: true } } }
});

// Backend registers with OS and emits events on trigger
```

### Window Resizing
```typescript
// Tauri command to adjust window height dynamically
await invoke('set_window_height', { height: newHeight });
```

## Platform-Specific Notes

### macOS
- Uses NSPanel for floating window behavior (`tauri-nspanel` plugin)
- Requires Screen Recording permission for screenshots
- Uses `tauri-plugin-macos-permissions` to check/request permissions
- App icon visibility controlled via ActivationPolicy (Regular vs Accessory)

### Windows
- Uses standard window with `skip_taskbar` for app icon control
- WASAPI for system audio loopback capture
- Window visibility toggle uses different approach than macOS

### Linux
- PulseAudio for system audio monitor capture
- Desktop entry file (`pluely.desktop`) for app launcher integration
- Window behavior similar to Windows

## Testing & Debugging

- Use `eprintln!()` in Rust for console output (appears in terminal during dev)
- Frontend console logs appear in DevTools (Cmd+Option+I on macOS)
- Check `~/.local/share/com.shouryamaanjain.extab/` (Linux) or equivalent for app data/logs
- SQLite database can be inspected with `sqlite3 extab.db` in app data directory

## Common Gotchas

1. **Audio Permissions:** System audio capture requires specific permissions/setup on each OS
2. **Window Focus:** macOS NSPanel behavior differs from standard windows, especially for focus
3. **Global Shortcuts:** Must be unregistered before re-registering to avoid conflicts
4. **Streaming Responses:** Properly handle abort controllers to cancel in-flight requests
5. **Database Migrations:** Always add new migrations to `db/main.rs`, never modify existing ones
6. **Environment Variables:** Must be set at build time (not runtime) for Rust code to access them
