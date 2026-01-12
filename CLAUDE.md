# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A "Fruit Ninja" style photo slicing game with year-end summary report generation. Users upload photos that become 3D particle "fruits" in a Three.js scene, then slice them using hand gestures (via webcam motion detection) or mouse/touch input.

## Running the Project

This is a pure browser-based application with no build process:

- **Development**: Open `index.html` directly in a browser, or serve via `npx serve` / VS Code Live Server
- **No build required** - all scripts loaded via CDN (Three.js 0.158.0)

## Architecture

### Four-Layer System

1. **Input Layer** (`js/handtracking.js`):
   - `SimpleMotionTracker`: Webcam motion detection via frame differencing (primary, fallback from MediaPipe)
   - `TouchTracker`: Mouse/touch fallback for desktop/mobile
   - `MediaPipeHandTracker`: Used first, falls back to SimpleMotionTracker on errors
   - All trackers produce `trail` array (last 10 positions) for collision detection

2. **3D Scene Layer** (`js/three-scene.js`):
   - `ThreeScene`: Manages Three.js rendering, fruit physics, and particle systems
   - Photos converted to colored particle clusters (~500 particles per image)
   - **Collision Detection** (`checkCollision` at line 466): `lineCircleIntersect()` at line 513 uses cursor trail (radius 70px), falls back to point detection (radius 50px)

3. **Game Logic Layer** (`js/game.js`):
   - `Game`: Orchestrates photo loading, spawning, scoring, and combo tracking
   - Photo fruits: marked as hit on first slice; Normal fruits: 3 slices to destroy
   - Tracks: total cuts, max combo, accuracy, per-photo cut counts

4. **UI/Report Layer** (`js/main.js`, `js/report.js`):
   - Screen management (start/game/report screens)
   - `BGMPlayer`: Web Audio API procedural surf music (custom `audio/bgm.mp3` takes precedence)
   - `SoundManager`: Procedural SFX (cut sounds intensify with combo)
   - `ReportGenerator`: Year-end summary with stats, monthly bar chart, photo wall (3 modes)

### Key Data Flow

```
Photo Upload → EXIF Date Extraction → PhotoData[]
                              ↓
Game Start → Spawn fruits (40% photo, 60% normal) → Fly up from bottom
                              ↓
Input (Motion/Mouse) → lineCircleIntersect() → Slice → Stats Update
                              ↓
All photos sliced → Report Generation → Stats + Chart + Photo Grid
```

## Technical Notes

- **Motion Detection**: Custom frame differencing with smoothFactor=0.35. SimpleMotionTracker initialized first when MediaPipe errors exceed threshold.
- **Photo EXIF**: `getPhotoDate()` in `main.js` parses DateTimeOriginal tag for month extraction.
- **Unified Firework Animation**: Photo scales up (0-800ms) then shrinks + particles explode (800-1200ms). Triggered at combo >= 10. Implemented in `createExplosion()` and `photoReveals` array.
- **Trail-based Collision**: Trackers maintain `this.trail` array. `lineCircleIntersect()` checks if any segment crosses fruit radius.
- **Combo System**: Combo increments when cutting same fruit consecutively, resets after 2 seconds of no hits.

## Code Style

- ES6 classes for game modules
- UI text in Chinese (Chinese comments in source code)
- No test suite or linting configured
