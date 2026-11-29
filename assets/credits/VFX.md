# VFX Texture Attribution

## Kenney Particle Pack (CC0)

Source: <https://www.kenney.nl/assets/particle-pack>
License: **CC0 1.0 Universal** (Public Domain — no attribution required)
Mirror: <https://github.com/Calinou/kenney-particle-pack>

Files in `kenney/`:
- `light_01.png` — soft glow ball (projectile core)
- `light_02.png` — smaller soft glow (muzzle base)
- `magic_03.png` — sparkle star (ice crystal sparkle)
- `magic_05.png` — snowflake-style starburst (frost shimmer)
- `flare_01.png` — lens flare (CS / charge muzzle)
- `muzzle_05.png` — rapid muzzle flash
- `slash_02.png` — blade trail stroke
- `smoke_03.png` — ambient mist puff

Although CC0 imposes no requirement, attribution is included as a courtesy
and as a record of provenance for future audits.

## Nano Banana (Gemini-3-pro-image-preview) Custom Sprites

Generated via `tools/gen_kaiden_vfx.py` for lore-aligned VFX that Kenney's
generic shapes can't satisfy. License: project-internal (generated from
custom prompts; original output owned by this project).

Files in `nano_banana/`:
- `lightning_bolt.png` (1024² · 435 KB) — Kaiden 主射 lightning_slash 闪电斩波.
  Horizontal jagged forked cyan-white electricity. Used as projectile halo
  in `twin_blade_lightning` style (replaces generic light_02 glow).
- `yin_yang_slash.png` (1024² · 562 KB) — Kaiden 特射 yin_yang_arc 阴阳月牙斩.
  Circular dual-tone slash (Lumen cyan light half + Umbra dark blue-purple
  shadow half) with white S-curve divider. Used as 4th billboard layer on
  arc_visual disc/rim/halo composite via `arc_overlay_texture` field.
- `afterimage.png` (1024² · 285 KB) — Kaiden 特格 shadow_clone_slash 残影.
  Translucent dark cyan ghost silhouette of a sword fighter. Spawned at
  teleport_strike origin via `teleport_origin_style = twin_blade_afterimage`.

Re-run with: `GOOGLE_API_KEY=... python3 tools/gen_kaiden_vfx.py` (idempotent;
skips files that already exist + are >1KB).

## Sketchfab CC-BY Meshes (assets/vfx/meshes/)

### twin_blade/katana.glb
- Source: <https://sketchfab.com/3d-models/katana-japanese-sword-21110de810f84a4999dc3b3275c3ad41>
- License: **CC Attribution** (CC-BY)
- Author: [bermudavid](https://sketchfab.com/bermudavid)
- Used as: Kaiden (dual_k) projectile core — `dual_blade_throw` 副射 throws actual katana mesh
- Tri count: 802 (super low-poly, ideal for in-flight projectile)
