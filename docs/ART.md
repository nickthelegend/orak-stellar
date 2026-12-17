# Art

Every image under `apps/web/public/art/` is a **3D render**, not a photo of the Orak. The HW-951 board itself is not
plugged in yet (BLOCKED, see the README); the web app labels each render as a render. The device screens shown inside
cast-aluminium frames on the site are a different thing: they are the firmware's real 320x480 frame buffers, captured
from Espressif QEMU during the testnet runs (`demos/shots`), and are labelled "Espressif QEMU, not the device".

Made for UI redo 2 (Dec 2026) with the image model behind Codex (`gpt-6.2-astra`), one consistent material set: cool grey
bead-blasted cast aluminium `#c9cfca`, deep green solder mask `#0b231d` with polished copper tracks `#b8693a`, black
glass. Cutouts were trimmed and converted to WebP; the hero is cropped from its 1536x1024 original. `og.jpg` is an HTML
composition of the hero render with the site's own type (Tektur, Fustat). `favicon.svg` is drawn by hand.

| File | Used on | What |
|---|---|---|
| `hero.webp` | landing hero, og.jpg | the Orak with a copper-braided USB-C cable and a bare board, on a mineral sweep |
| `device.webp` | Device page head | the Orak alone, three-quarter view |
| `exploded.webp` | landing device section | the layers: glass, display, ESP32 board, battery, back shell |
| `plug.webp` | connect page, closing card, send page | the Orak with the cable looped |
| `qemu.webp` | connect page when the QEMU Orak is connected | a frosted-glass ghost of the Orak: the virtual copy |
| `limit.webp` | landing rules: daily limit | a tray of discs with a copper stop |
| `agent.webp` | landing rules: agent allowance | a robot puck on a short copper tether to the Orak |
| `multisig.webp` | landing rules: 2-of-3 treasury | three Oraks |
| `recovery.webp` | landing rules: lost Orak | a 24-pit backup plate and a copper key |
| `laptop.webp` | landing comparison head | a laptop whose screen shows a broken key |
| `bridge.webp` | app pages when the bridge is offline | a USB bridge block |
| `empty.webp` | empty states | an empty tray with a copper rim |
| `/apple-touch-icon.png` | home-screen icon | a solder-mask tile with one copper track and via |

## Prompts

The full prompt for each image, as sent.

### hero.png

```text
Landscape 1536x1024, fully opaque, edge-to-edge seamless pale mineral grey-green studio sweep (#e4e9e3). The entire left 42 percent of the frame is uninterrupted empty background for a headline that will be added later. Compose all objects within the right 58 percent: the Orak standing upright at a slight three-quarter angle, a short copper-braided USB-C cable plugged into its top edge rising up and curving away, and a small bare deep green board with copper tracks lying flat on the floor at an angle behind it. Soft long floor shadow falling toward the right. Keep the entire assembly in frame.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### device.png

```text
Square 1024x1024.

The Orak alone, standing upright in a three-quarter front view slightly from above, showing the top port and right-side button clearly.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### exploded.png

```text
Portrait 1024x1536.

An exploded view of the Orak viewed from three-quarter above. Five distinct layers floating apart along a single vertical assembly axis, with even visible gaps. From top to bottom: thin clear glass cover with fine reflective edges, separate black display panel, green solder-mask circuit board with silver shielded radio module and dense copper tracks and vias, slim flat grey battery pouch, and open cast aluminium back shell. Layers share the same rounded-rectangle footprint and orientation. Use a pulled-back orthographic catalogue framing with the whole stack occupying only the middle 76% of the portrait canvas. Leave plenty of transparent clearance below the back shell and above the cover. All five components have complete outlines and no cropped edges. Leave clear air between adjacent silhouettes, including between the battery and the back shell.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### plug.png

```text
Square 1024x1024.

The Orak lying at a diagonal, face up. One copper-braided USB-C cable is fully seated in its top edge. On the open side of the composition the cable winds around a full 360 degrees, crossing over itself once and enclosing a broad circular opening, before finishing at a free USB-C plug. The complete coil of cable is as prominent as the signer. Show the signer lying flat, foreshortened by a low three-quarter camera angle. Show the connected plug and the free cable end.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### limit.png

```text
Square 1024x1024.

A daily limit made physical. A small cast aluminium tray holding one short stack of exactly five thin aluminium discs. Show five countable disc edges. One polished copper bar stands upright at the tray’s end as a stop. Three-quarter view.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### agent.png

```text
Square 1024x1024.

A small round cast aluminium robot puck with exactly two dark lens dots, beside an upright Orak hardware signer. One visibly short thin copper cable directly tethers the puck to the signer. Place them close together and show both ends of the connection. Three-quarter view.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### multisig.png

```text
Square 1024x1024.

Three identical Orak hardware signers standing close together in a shallow arc. All three full front faces and top edges are visible. Each of the two signers on the left has one tiny copper indicator dot lit on its top edge. Render the active dots as bright copper points with restrained highlights and no halo. The same indicator on the rightmost signer is dark and unlit. All screens blank and dark.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### recovery.png

```text
Square 1024x1024.

A slim brushed steel backup plate, cool silver-grey, in three-quarter view. Precisely 24 small round engraved pits arranged in four straight rows of six pits each, evenly spaced and readily countable. A small polished copper key lies diagonally across the blank corner margin of the plate, leaving all pits visible. No characters engraved.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### laptop.png

```text
Square 1024x1024.

An open cast aluminium laptop in three-quarter front view with blank unmarked keyboard keys. On the black glass screen the sole graphic is one simple flat copper key silhouette snapped cleanly in two. Show the bow half and toothed half aligned with matching jagged break faces and a clearly visible small black gap. No other UI or icons.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### qemu.png

```text
Square 1024x1024.

A ghost of the Orak, a virtual copy rendered as clear frosted glass in place of the opaque aluminium casing. Reveal the internal deep green circuit board and fine copper tracks through the shell around the dark blank screen and through the sidewalls. Three-quarter front view. Keep the silhouette, screen and controls recognisable.

The Orak is a palm-size portrait hardware signer, about the proportions of a 3.5-inch phone with a visibly thick 14 mm body. A softly rounded rectangular cast-aluminium case and narrow chamfered metal bezel surround one large inset, dark, completely blank black-glass screen. No front controls. A copper-rimmed USB-C port is centred on its top edge and one small round copper button sits on its right side.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.

Use the reference image for the Orak’s physical design, proportions, bezel, button and port placement.
```

### empty.png

```text
Square 1024x1024.

One empty shallow cast aluminium tray with a thin polished copper rim, resting at a slight angle in a three-quarter view slightly from above. Its interior is fully visible and completely empty.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### bridge.png

```text
Square 1024x1024.

A small cast aluminium USB bridge block with exactly two USB-C ports, one connected and one open. A single inset window on top reveals a glossy green circuit board with polished copper tracks. One short copper-braided cable is visibly plugged into one of the two ports. At the other end the cable terminates in a complete, fully visible male USB-C connector with a small aluminium housing. The cable arcs alongside the block so both ends fit comfortably in frame. Three-quarter view.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```

### mark.png

```text
Square 1024x1024.

One thick rounded-square tile of glossy deep green solder-mask circuit board, viewed nearly face-on with a slight tilt revealing its thickness. The face has a single bold polished copper track running from the left edge to one large circular plated copper via at the centre. One trace, one via, no other traces or symbols. Simple app-icon object.

Premium studio 3D product render for an engineer’s hardware catalogue. Original industrial design, calm and precise. Soft cool daylight from the upper left picks out crisp chamfers and realistic material reflections, with gentle contact shading between touching parts. Consistent material palette: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. Use these materials only where called for. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, real brands, people or watermark.

Isolate the entire assembly, centred with generous clear margin on every side, on a genuinely transparent PNG background with a real alpha channel. No floor, backdrop, checkerboard or cast shadow outside the object. Keep any gaps between objects transparent.
```
