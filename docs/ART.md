# Art

Every image under `apps/web/public/art/` is a **3D render**, not a photo of the Orak. The HW-951 board itself is not
plugged in yet (BLOCKED, see the README); the web app labels each render as a render. The device screens shown inside
cast-aluminium frames on the site are a different thing: they are the firmware's real 320x480 frame buffers, captured
from Espressif QEMU during the testnet runs (`demos/shots`), and are labelled "Espressif QEMU, not the device".

Art generated with ChatGPT. The eight scenes from `orak-front` to `cost-scale` were made on Dec 22 2026 in ChatGPT, with `device.webp` as the
reference for the Orak's design. The rest were made for UI redo 2 (Dec 2026) with the image model behind Codex (`gpt-6.2-astra`), one consistent material set: cool grey
bead-blasted cast aluminium `#c9cfca`, deep green solder mask `#0b231d` with polished copper tracks `#b8693a`, black
glass. Cutouts were trimmed and converted to WebP; the hero is cropped from its 1536x1024 original. `og.jpg` is an HTML
composition of the hero render with the site's own type (Tektur, Fustat). `favicon.svg` is drawn by hand.

| File | Used on | What |
|---|---|---|
| `hero.webp` | og.jpg (the landing hero until Dec 22) | the Orak with a copper-braided USB-C cable and a bare board, on a mineral sweep |
| `device.webp` | Device page head | the Orak alone, three-quarter view |
| `plug.webp` | connect page, closing card, send page | the Orak with the cable looped |
| `qemu.webp` | connect page when the QEMU Orak is connected | a frosted-glass ghost of the Orak: the virtual copy |
| `multisig.webp` | landing rules: 2-of-3 treasury | three Oraks |
| `recovery.webp` | landing rules: lost Orak | a 24-pit backup plate and a copper key |
| `laptop.webp` | landing, the route of a payment | a laptop whose screen shows a broken key |
| `bridge.webp` | app pages when the bridge is offline | a USB bridge block |
| `empty.webp` | empty states | an empty tray with a copper rim |
| `board-field.webp` | landing hero | the dark board behind the phone |
| `account-face.webp` | account card | copper tracks converging on a two-keyhole hub |
| `two-locks.webp` | not on a page | a ledger block with two keys in it |
| `cost-scale.webp` | costs head | a level scale: a circuit slab against one copper disc |
| `step-check.webp`, `step-ledger.webp` | landing, the route of a payment | two copper keys in a lock block; a stack of plates |
| `agent-puck.webp`, `signer-passkey.webp` | landing, who may spend what; account signers | the agent's key; a passkey |
| `/orak/phone-*.webp` | landing, and wherever the live phone is loading | the flip phone's own 3D model, drawn by `apps/web/tools/phone-stills.mjs`; not ChatGPT |
| `/apple-touch-icon.png` | home-screen icon | a solder-mask tile with one copper track and via |

Kept but not on a page: `bridge`, `costs`, `hero`, `limit`, `proof`, `rejected`, `sent`, `two-locks`, `step-build`, `step-decode`, `step-hold`.

The Orak itself is no longer generated art. It is a 3D model of the real flip phone (`model/build.py`), drawn live in the page
with the firmware's own picture on its screen. The renders that showed it as a silver slab (`orak-front`, `hero-bench`,
`attack-scene`, `rotate-scene`, `exploded`, `agent`) were removed on Dec 22 2026; their prompts stay below as a record.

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

## More renders (Dec 18)

Twenty more renders in the same material set, for the how-it-works steps, the proof, costs and docs heads, the app's recorded and empty states, the connect page's waiting state and a new 404 page. Same model, trimmed and converted to 640x640 transparent WebP (24 to 86 KB). Every one is labelled as a render where it appears: a `fig-tag` caption ("3D render"), a render note under the group ("Step art is 3D renders, not photos of the device.", "Row art is 3D renders…"), or alt text starting "A 3D render of". The first take of `notfound` bent its cable into digits, so it was regenerated as a plain S-curve with no text. The icons use the existing `.float`, which reduced motion turns off.

| File | Used on |
|---|---|
| `step-build.webp` | landing How it works, step 01 |
| `step-decode.webp` | landing How it works, step 02 |
| `step-hold.webp` | landing How it works, step 03 |
| `step-two-keys.webp` | landing How it works, step 04; Costs row: Orak |
| `step-check.webp` | landing How it works, step 05 |
| `step-ledger.webp` | landing How it works, step 06 |
| `proof.webp` | landing: Every demo, on testnet |
| `costs.webp` | Costs page head (FIG. C) |
| `signer-passkey.webp` | Costs row: Passkey |
| `agent-puck.webp` | Costs row: Agent key |
| `docs-head.webp` | Docs head (FIG. D) |
| `docs-run.webp` | Docs: Run it |
| `docs-verify.webp` | Docs: Verify it yourself |
| `docs-security.webp` | Docs: Security notes |
| `docs-blocked.webp` | Docs: What is BLOCKED |
| `sent.webp` | App overview, Recorded on testnet: signed by the QEMU Orak |
| `rejected.webp` | App overview, Recorded on testnet: refused on chain |
| `approvals-empty.webp` | App approvals, when a filter matches nothing |
| `searching.webp` | Connect page, bridge up but no Orak on USB yet |
| `notfound.webp` | 404 page (FIG. 404); unknown paths used to redirect home |

Shared style line for this batch:

```text
Premium studio 3D product render for an engineer's hardware catalogue, part of one set with the Orak's existing renders. Original industrial design, calm and precise. One consistent material set: bead-blasted cast aluminium in a cool light grey (#c9cfca) for casings and blocks, glossy deep green solder-mask circuit board (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for screens, and nothing else. Soft cool daylight from the upper left, gentle contact shading between touching parts, crisp chamfers and realistic material reflections. Palette limited to cool grey, deep green and copper: no gold, no blue, no purple, no neon, no glow. Square 1024x1024 product cutout on a genuinely transparent background with a real alpha channel (transparent): the whole object centred with generous clear margin, no floor, no backdrop, no checkerboard, no cast shadow in the empty space. No text, letters, numbers, logos, real brands, people, hands or watermark.
```

### step-build.png

```text
transparent. An open cast aluminium laptop in three-quarter view with blank unmarked keys and a dark black glass screen; above the keyboard floats one small thin rectangular deep green solder-mask tile with a short copper track pattern, as if the laptop just built a payment.
```

### step-decode.png

```text
transparent. A small cast aluminium reader block with a slot; a long thin ribbon of deep green solder mask covered in a neat row of tiny copper pads feeds through the slot and curls out the other side. Means "decoding the bytes".
```

### step-hold.png

```text
transparent. One round cast aluminium push button set in a small square aluminium base, with a polished copper arc inlaid around it that is three quarters complete and one quarter still bare. Three-quarter view from above. Means "hold to sign".
```

### step-two-keys.png

```text
transparent. Two polished copper keys hanging together from one cast aluminium ring: one with a plain round bow, one whose bow is a dense square lattice grid. Means "two signatures, classic and post-quantum".
```

### step-check.png

```text
transparent. A thick cast aluminium block with a glossy deep green solder-mask top face; two copper keys are inserted side by side into two copper-rimmed slots on top. Means "the contract checks both halves".
```

### step-ledger.png

```text
transparent. A neat stack of seven thin cast aluminium plates with a fine copper stripe on every edge, the top plate carrying one large plated copper via. Means "the ledger has it".
```

### proof.png

```text
transparent. A cast aluminium rack with seven narrow slots holding seven thin deep green solder-mask cards upright, each card with a different simple copper track pattern. Means "seven demos on testnet".
```

### costs.png

```text
transparent. A small precise cast aluminium balance scale with a copper beam; one pan holds a single thin solder-mask chip, the other a short stack of three thin aluminium discs, the beam level. Means "what an approval costs".
```

### signer-passkey.png

```text
transparent. A round cast aluminium puck whose top face has a raised polished copper fingerprint swirl. Three-quarter view. Means "your passkey".
```

### agent-puck.png

```text
transparent. A small round cast aluminium robot puck with exactly two dark lens dots and a short copper antenna, alone, three-quarter view. Means "the AI agent's key".
```

### docs-head.png

```text
transparent. Three thin deep green solder-mask boards fanned slightly like pages of a book, fine copper tracks running across each, resting on a cast aluminium spine block. Means "the docs".
```

### docs-run.png

```text
transparent. A tiny cast aluminium desktop terminal with a dark blank black-glass screen and a short copper-braided cable trailing from its back. Means "run it".
```

### docs-verify.png

```text
transparent. A copper-rimmed round magnifying lens on a short aluminium handle hovering over a small square of deep green solder mask with copper tracks, the tracks enlarged through the lens. Means "verify it yourself".
```

### docs-security.png

```text
transparent. A cast aluminium shield shape with a raised border made of one continuous copper track and a single plated copper via in its centre. Means "security notes".
```

### docs-blocked.png

```text
transparent. A small bare deep green development board with a silver shielded radio module and copper tracks lying flat, a copper-braided USB-C cable lying beside it with its plug clearly unplugged and a gap between them. Means "the real board is not plugged in yet".
```

### sent.png

```text
transparent. A thick rounded-square deep green solder-mask tile with one bold polished copper track bent into a check-mark shape ending in a plated via. Slight tilt showing thickness. Means "sent and confirmed".
```

### rejected.png

```text
transparent. A thick rounded-square deep green solder-mask tile whose single copper track is cut cleanly in two with a visible gap, the two cut ends ending in plated pads. Slight tilt showing thickness. Means "refused".
```

### approvals-empty.png

```text
transparent. A cast aluminium clipboard with a polished copper clip holding nothing, its face a blank matte black glass pad. Three-quarter view. Means "no approvals yet".
```

### searching.png

```text
transparent. A cast aluminium USB-C port block, its port facing the viewer, surrounded on its deep green solder-mask face by three concentric copper ring tracks. Means "looking for the device".
```

### notfound.png

```text
transparent. One copper-braided USB-C cable lying in a loose, irregular, open S-curve (do not shape it into any digit, letter or symbol), both ends free; one aluminium USB-C plug end lifted slightly, pointing at nothing. Means "page not found": a cable with nothing to plug into.
```

## The eight scenes of Dec 22 2026

Each prompt below was sent with this style line, and with the description of the Orak where it appears.

```text
Premium studio 3D product render for an engineer's hardware catalogue, original industrial design, calm and precise. Soft cool daylight from the upper left, crisp chamfers, realistic material reflections, gentle contact shadows. One material set only: cool light grey bead-blasted cast aluminium (#c9cfca), glossy deep green solder mask (#0b231d to #12302a) with fine polished copper tracks, pads and vias (#b8693a), matte black glass for dark screens. No gold, blue, purple, neon or glow. No text, letters, numbers, logos, brands, people, hands or watermark.

The Orak: a palm-size portrait hardware signer about the proportions of a 3.5-inch phone, thick 14 mm body, softly rounded cast-aluminium case, narrow chamfered metal bezel around one large inset completely blank black-glass screen. No front controls. A copper-rimmed USB-C port centred on the top edge, one small round copper button on the right side.
```

### orak-front.png

```text
1024x1536, transparent. The Orak alone, seen EXACTLY straight on from the front (orthographic, zero tilt, zero rotation, perfectly symmetrical and vertical), filling about 90% of the height. The screen is one flat pure black (#000000) sharp rectangle with square inner corners, no reflection, no gloss, no highlight on it, and its proportions are exactly 2 wide to 3 tall. The chamfered bezel is even on all four sides (about 6% of the width) with a slightly deeper chin at the bottom. The copper button just shows on the right edge, the copper USB-C rim just shows on the top edge. The web app draws the live screen exactly over the black rectangle.
```

### hero-bench.png

```text
1536x1024, full. Landing hero backdrop. Pale mineral grey-green studio sweep (#e4e9e3, exactly that colour at all four edges). The LEFT 50% is completely empty. In the right half an empty low cast-aluminium desk dock stands at 72% of the width with a shallow slot in its top (nothing in it: the app places the Orak there), a copper-braided USB-C cable runs from the dock in one relaxed curve off the right edge, and a large bare deep green circuit board with polished copper tracks leans behind the dock like a stage wall. Long soft floor shadow to the right.
```

### board-field.png

```text
1536x1024, full. Full-bleed backdrop for the signing stage: a macro top-down view of a glossy deep green solder-mask circuit board (#0b231d at all four edges), very dark and calm. Fine copper tracks and vias only near the outer left and right thirds, running inwards and stopping. The middle third is plain dark solder mask, empty. Low contrast, so white text is readable everywhere.
```

### attack-scene.png

```text
1536x1024, full. Header band for the "attack it yourself" page. Dark deep green studio (#0b231d at all four edges). LEFT 45% empty and dark. At the right an open cast-aluminium laptop with a black screen, and out of the screen comes a big polished copper fish hook on a thin copper wire, reaching for a small stack of plain aluminium discs. Between the hook and the discs stands the Orak like a shield, the tip of the hook bent flat against it.
```

### rotate-scene.png

```text
1536x1024, full. Header band for the "replace a lost Orak" page. Pale mineral sweep (#e4e9e3 at all four edges). LEFT 45% empty. At the right two Oraks side by side: the back one lies flat, its screen dusty and cracked, the front one stands upright and new. Between them a heavy cast-aluminium hourglass with copper caps, half run through with fine copper dust.
```

### account-face.png

```text
1536x1024, full. The whole face of the account card: a glossy deep green solder-mask surface (#0b231d at all four edges) seen at a low angle, dozens of parallel copper tracks sweeping from the lower left and all converging at the right into one round cast-aluminium vault hub with two copper keyholes side by side. LEFT 50% dark and calm for a big number.
```

### two-locks.png

```text
1024x1024, transparent. The "both signatures landed" moment: one thick rounded cast-aluminium ledger block, slightly turned, with two polished copper keys pushed fully in side by side: the left key has a plain round bow, the right key has a square lattice bow (a 5 by 5 grid). Fine copper seams on the block. Whole object inside the canvas.
```

### cost-scale.png

```text
1536x1024, full. Header band for the costs page. Pale mineral sweep (#e4e9e3 at all four edges). LEFT 45% empty. At the right a large precise cast-aluminium balance scale: on the lower, heavier-looking left pan a big thick deep green circuit slab with a copper lattice, on the right pan one tiny plain copper disc, and yet the beam is level.
```
