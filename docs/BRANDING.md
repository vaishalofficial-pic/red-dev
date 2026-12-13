# West Haven — Server Assets, Logo & Branding Guide

All artwork must be **original or properly licensed** (do not use Rockstar Games logos or official RDR2 promotional artwork).

## 1. Discord Server Assets (Upload in Server Settings)
| Asset | Recommended Size | Style Notes |
| --- | --- | --- |
| **Server Icon / Logo** | `512 × 512` px (PNG/GIF) | Sepia/parchment badge with `"WH"` or frontier telegraph/star emblem |
| **Server Banner** | `960 × 540` px (16:9) | Warm dusk/sepia frontier town silhouette (`#2B2118` / `#8B5A2B` / `#C9A227`) |
| **Invite Splash** | `1920 × 1080` px (16:9) | Matching frontier backdrop behind invite card |
| **Bot Avatar ("The Telegraph")** | `512 × 512` px | Vintage 1899 telegraph key or brass lantern emblem |

## 2. Custom Server Emojis (Upload in Server Settings → Emoji)
Create 10 original western-style emojis (`128 × 128` px) and paste their `<:name:id>` strings into `bot/src/config/settings.json` under `"emojis"`:
- `revolver`, `star`, `horse`, `campfire`, `whiskey`, `wanted`, `telegram`, `gold_bar`, `tick`, `cross`

*(If any emoji is not configured, the bot automatically falls back to standard Unicode emojis.)*

## 3. Embed Art (`bot/src/config/settings.json` → `"images"`)
Paste public HTTPS image URLs into `settings.json`:
```json
"images": {
  "wantedPoster": { "image": "https://.../wanted-frame.png", "thumbnail": null },
  "welcome": { "image": "https://.../welcome-banner.png", "thumbnail": null },
  "station": { "image": "https://.../station-banner.png", "thumbnail": null }
}
```

## 4. Colour Palette Reference
- **Parchment:** `#E8D9B5` (default embeds, notices)
- **Leather:** `#8B5A2B` (welcome, town)
- **Gold:** `#C9A227` (law, staff, highlights)
- **Blood Red:** `#8B1E1E` (bans, wall of shame, alerts)
- **Dust:** `#A89B7C` (neutral, logs)
- **Sage Green:** `#5F7A4A` (approved, online, pardoned)
- **Ink Black:** `#2B2118` (dark accents)
