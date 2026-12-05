# Briarwatch asset packs

Open **Briarwatch → Settings → Asset packs** and import a ZIP. Put `manifest.json` at the root of the ZIP or in a single enclosing folder. Briarwatch validates, saves and selects the pack on import. The picker switches between installed packs and the original art. Packs and the active choice are stored locally in IndexedDB for the current browser and site origin. You can also run the same manifest validator from the command line.

The ZIP limit is 32 MiB compressed and 64 MiB uncompressed, with at most 256 entries and 16 MiB per file. Images can be up to 4096 pixels per side, with a combined budget of 24 Mi pixels.

| Relative path | Content |
|---|---|
| `manifest.json` | Pack configuration |
| `entities/` | PNG sprite sheets for each entity or shared atlas |
| `backgrounds/` | PNG, WebP, JPEG or AVIF field textures |
| `ui/` | Card, icon and interface images |
| `projectiles/` | Projectile images |
| `effects/` | Effect images |
| `audio/` | MP3, OGG or WAV files |

Use the following as a starting manifest. You can omit any replacement you do not need. Use Briarwatch entity IDs from `lib/briar-roster.ts`, such as `needle` for Needle Reed and `rust` for a Rust Scout. Keep these keys to change the displayed name without changing the identity of the unit.

```json
{
  "version": 1,
  "name": "My classroom art pack",
  "game": {
    "name": "Classroom Garden",
    "logo": "ui/logo.png"
  },
  "images": {
    "cover": "backgrounds/cover.webp",
    "field": "backgrounds/field.webp",
    "ui-card": "ui/card.png",
    "projectile": "projectiles/shot.png",
    "effect-hit": "effects/impact.png"
  },
  "audio": {
    "action": "audio/action.ogg"
  },
  "entities": {
    "needle": {
      "name": "Workshop Sprout",
      "description": "A custom description shown in the almanac and card tooltip.",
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

An entity can override only `name` and `description`. For graphics, provide a PNG sheet, `hitbox` and an `idle` animation. The additional `attack`, `hit` and `death` animations are driven by combat events. `idle` loops by default. `attack` and `hit` can loop while their corresponding state is active. `death` plays once after the entity is removed. An animation can reference an audio entry by key.

Frame rectangles use pixels from the top-left of the sheet. `ms` describes how long to display that frame. The draw origin is at the entity's feet, with 64 pixels per board unit at `scale: 1`. The default offset centers the frame and aligns its bottom to the draw origin. Higher layers draw over lower layers. Hitboxes are validated metadata for the pack. Combat, collisions, costs, card identities, timestamps and online traffic use the shared game rules.

Render slots include `cover` for the landing page, `field` for the whole field and `field-texture` for a texture repeated in each cell. The UI uses `ui-card`, `ui-panel` and `ui-spade`. The canvas also accepts `sweeper`, `amber`, `red-sun`, `projectile`, `projectile-fire`, `projectile-frost`, `effect` and `effect-<kind>`. Sound effects can use audio entries such as `effect-fire`, `effect-hit` and `effect-light`.

```sh
npm run assets:check -- assets/my-pack/manifest.json
```

The CLI checks file presence, pack-relative paths, sound references and sprite frame bounds from PNG dimensions. The browser also decodes images before accepting a pack. Use assets you are authorized to use. Switching packs applies locally without changing the match or the other players' rendering.
