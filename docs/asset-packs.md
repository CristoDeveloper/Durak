# Asset packs

Keep the pack outside `public/` while preparing it. The validator reads the pack locally. It makes no network requests and publishes no files.

| Relative path | Content |
|---|---|
| `manifest.json` | Pack configuration |
| `entities/` | PNG sprite sheets for each entity or shared atlas |
| `backgrounds/` | PNG, WebP, JPEG or AVIF field textures |
| `ui/` | Card, icon and interface images |
| `projectiles/` | Projectile images |
| `effects/` | Effect images |
| `audio/` | MP3, OGG or WAV files |

Use the following as a starting manifest. Include only files used by your project and replace the example identifiers and coordinates with your own.

```json
{
  "version": 1,
  "images": {
    "field": "backgrounds/field.webp",
    "card": "ui/card.png",
    "shot": "projectiles/shot.png",
    "impact": "effects/impact.png"
  },
  "audio": {
    "action": "audio/action.ogg"
  },
  "entities": {
    "unit": {
      "sheet": "entities/unit.png",
      "offset": [-16, -24],
      "scale": 1,
      "layer": 2,
      "hitbox": { "x": -10, "y": -20, "width": 20, "height": 20 },
      "animations": {
        "idle": {
          "loop": true,
          "frames": [{ "x": 0, "y": 0, "width": 32, "height": 32, "ms": 160 }]
        },
        "attack": {
          "loop": false,
          "sound": "action",
          "frames": [{ "x": 32, "y": 0, "width": 32, "height": 32, "ms": 90 }]
        }
      }
    }
  }
}
```

Every entity needs an `idle` animation. `attack`, `hit` and `death` are optional. Frame rectangles use pixels measured from the top left of the sheet. Use an integer for `ms`, the time for which the frame is shown. The offset and hitbox are relative to the entity's local origin. `scale` defaults to 1 and `layer` defaults to 0.

```sh
npm run assets:check -- assets/my-pack/manifest.json
```

The command reports missing files, references outside the pack, unknown sounds and frames outside the dimensions in the PNG sheet header. The exported `readAssetPack()` returns the manifest and a map of declared paths to validated local files, ready for a separate engine adapter. Image and audio entries outside the sprite sheets are checked for a supported extension and file presence. The tool does not decode their contents.
