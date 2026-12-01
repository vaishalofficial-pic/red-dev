# redm loading screen
**Author:** joy  
**Platform:** RedM (VORP / Standalone)

A clean, minimalist RedM loading screen with a 22-image scenic slideshow, bottom loading line matching reference styling, and volume slider with mute/unmute control.

## Features
- **22-Image Slideshow:** Continuous cycling across 22 high-resolution RedM western wallpapers with Ken Burns zoom and seamless crossfade.
- **Loading Line UI:** Sharp-edged letterbox line with 1px black border, charcoal track, and metallic silver white-grey progress fill.
- **Audio & Volume Controls:** Volume slider and mute/unmute button located at the bottom-left above the loading line, with persistent local storage.
- **No License Required:** Standalone, unescrowed, and runs out of the box with zero external dependencies.

## Configuration
Edit `html/config.js` to customize settings:
- `defaultVolume`: Default volume percentage (0 - 100)
- `audioFile`: Audio file in `html/`
- `slideInterval`: Time per slide in milliseconds (default: 5500 ms)
