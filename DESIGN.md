---
name: Domain Divining
description: Names you can actually buy, posted to a departures board as DNS confirms them.
colors:
  board: "#121417"
  panel: "#191c21"
  tile: "#1e2227"
  tile-top: "#23272d"
  hinge: "#121417"
  raised: "#2b3038"
  line: "#2c3139"
  line-strong: "#434a55"
  chalk: "#f1ede4"
  dim: "#a3aab4"
  faint: "#8b939e"
  amber: "#f5b301"
  amber-soft: "#f5b3011f"
  go: "#46d17a"
  gone: "#ef6b63"
  gone-soft: "#ef6b631a"
typography:
  wordmark:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    letterSpacing: "0.08em"
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "0.01em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    letterSpacing: "0.04em"
  board-name:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1
  action:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    letterSpacing: "0.06em"
  body:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
    fontFeature: "tnum"
  body-sm:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    letterSpacing: "0.08em"
rounded:
  hairline: "1px"
  tile: "2px"
  sm: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.board}"
    typography: "{typography.action}"
    rounded: "{rounded.sm}"
    padding: "0 20px"
    height: "48px"
  button-primary-disabled:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.faint}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.chalk}"
    typography: "{typography.action}"
    rounded: "{rounded.sm}"
    padding: "0 20px"
    height: "48px"
  button-find-more:
    backgroundColor: "transparent"
    textColor: "{colors.amber}"
    typography: "{typography.action}"
    rounded: "{rounded.sm}"
    padding: "0 20px"
    height: "44px"
  button-find-more-hover:
    backgroundColor: "{colors.amber-soft}"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.faint}"
    rounded: "{rounded.sm}"
    size: "32px"
  icon-button-hover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.chalk}"
  segment:
    backgroundColor: "transparent"
    textColor: "{colors.faint}"
    rounded: "{rounded.hairline}"
    height: "36px"
  segment-active:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.chalk}"
  chip-ending:
    backgroundColor: "transparent"
    textColor: "{colors.faint}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  chip-ending-on:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.chalk}"
  input-text:
    backgroundColor: "{colors.board}"
    textColor: "{colors.chalk}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  flap-tile:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.chalk}"
    typography: "{typography.board-name}"
    rounded: "{rounded.tile}"
    padding: "0 0.05em"
    height: "1.34em"
  flap-tile-blank:
    backgroundColor: "{colors.tile}"
    rounded: "{rounded.tile}"
    width: "0.5em"
    height: "1.34em"
  progress-strip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  link-register:
    backgroundColor: "transparent"
    textColor: "{colors.dim}"
    typography: "{typography.body-sm}"
    padding: "0 6px"
    height: "32px"
  link-register-hover:
    textColor: "{colors.amber}"
---

# Design System: Domain Divining

## Overview

**Creative North Star: "The Departures Board"**

A search runs like a station board at night. Names that DNS confirms as free flap onto a black board in warm white characters, one per row, and settle. Everything else is the quiet hardware around the board: charcoal panels, hairline rules, condensed caps for labels. The board is the only thing that moves, and amber is the only thing that calls.

The world is dark, dense and calm. It is built for operating, not browsing: three columns on a wide screen (controls, board, shortlist), tabular figures everywhere, one signal per row. The first version was too noisy, so the shipped system is a set of restraint rules. Flap tiles carry letters only for a domain name on the board and the name being checked right now; blank tiles appear only on the resting board. Tiles are barely lifted from the board. The ending of a name is dimmed so the stem reads first. Taken names never stay on screen.

**Key Characteristics:**
- Near-black board ground with charcoal panels and hairline rules. Depth by tone, not shadow.
- Split-flap tiles behind board names only (blank only on the resting board), with a 1px hinge line at mid-height.
- Barlow Condensed in uppercase for labels, headings and actions. Barlow for running text. Tabular numerals throughout.
- One amber accent for the primary action and the few things that need the eye. Green only for confirmed-good outcomes.
- Small, square-ish corners (2px tiles, 4px controls).

## Colors

A black board with warm white chalk, two greys for hierarchy, one amber signal and two quiet status hues.

### Primary
- **Signal Amber** (amber): the board's one call to action. Solid fill on the "Find names" button only. At rest it also marks a starred name, the focus ring and the working dot in the progress strip. It also draws the outline of "Find more names" and the cloud-model privacy warning ("Your idea is sent to Anthropic"). On hover it tints interactive text (Register, shortlist names, recent searches, example ideas). It is also the text selection color and caret.
- **Amber Wash** (amber-soft, 12% amber): hover fill behind the "Find more names" outline button. Nowhere else.

### Secondary
- **Free Green** (go): confirmed-good outcomes, always as text or a small icon, never as a fill or pill. The free count in the progress strip, the copy-done check, and "Available" on a single-name check.

### Tertiary
- **Gone Red** (gone): errors and destructive hover (Remove, Delete, Clear all). A strike line on a taken single-name check at 70%.
- **Error Wash** (gone-soft, 10% red): background of the error notice, with a 50% red border.

### Neutral
- **Board Black** (board): page ground, header, text inputs. Also the hinge line color.
- **Panel Charcoal** (panel): the controls column, the progress strip, the sort select.
- **Tile Charcoal** (tile, lower half) and **Tile Top** (tile-top, upper half): the two halves of a flap tile. Only 3 to 4% lighter than the board, so resting tiles stay quiet.
- **Raised Slate** (raised): selected segment, selected ending chip fill, icon-button hover, disabled primary.
- **Rule** (line): row dividers, column borders, section borders.
- **Strong Rule** (line-strong): input and control borders, the scrollbar thumb.
- **Chalk** (chalk): primary text and board characters. Warm white, never pure white.
- **Dim** (dim): secondary text, counts beside headings, prices, Register at rest, the border of a selected ending chip, the on-device engine icon.
- **Faint** (faint): board labels, hints, rationale lines, the dimmed ending of a name, inactive icons.

### Named Rules
**The One Fill Rule.** Amber is a solid fill on exactly one control per screen: the primary "Find names" button. Every other amber use is a line, an icon, a dot or a hover tint.

**The Quiet Green Rule.** Green never fills, never makes a pill and never becomes a row status. A free name proves itself by being on the board. Green only counts and confirms.

**The One Signal Per Row Rule.** A board row carries no status column. Its actions (star, copy, Register) rest in faint or dim. They take color only when starred or hovered.

## Typography

**Display Font:** Barlow Condensed (with Arial Narrow, sans-serif). Self-hosted at 500, 600 and 700.
**Body Font:** Barlow (with ui-sans-serif, system-ui). Self-hosted at 400, 500 and 600.

**Character:** A narrow, engineered grotesque for everything the board "prints" (labels, headings, buttons, names), set beside its regular-width sibling for sentences. The pair reads as signage plus instructions.

### Hierarchy
- **Wordmark** (700, 1.25rem, 0.08em, uppercase): the product name in the top bar.
- **Display** (600, 2rem, 1.05): the one page headline in the controls column, balanced wrap.
- **Headline** (600, 1.5rem, 0.04em, uppercase): section heads "Available" and "Shortlist", followed by a dim count.
- **Board Name** (600, 1.25rem on wide, 1.125rem on narrow, line-height 1): domain names in flap tiles. Shortlist and single-name results use the same face at 1.125rem without tiles.
- **Action** (600 or 700, 1.125rem, 0.06em, uppercase): button labels. Tone segments and the Check button use the same treatment at 1rem.
- **Body** (400, 1rem, 1.625): textarea and running text. The intro line and the empty-board copy run at 1rem in dim. There is no in-between size: text steps from 0.875rem straight to 1rem. Empty-state copy caps at 52ch, the footer note at 70ch.
- **Body Small** (400, 0.875rem): progress strip, rationale lines, prices, hints. 0.75rem for meta lines.
- **Label** (600, 0.75rem, 0.08em, uppercase, faint): column heads, field labels and collapsible section titles. Always names the thing below it.

### Named Rules
**The Tabular Rule.** All figures are tabular (body sets `tabular-nums`), so counts and prices hold their columns while the board fills.

**The Dim Ending Rule.** In a domain name the stem is chalk and the ending (dot and TLD) is faint. This applies on the board and in the shortlist.

## Layout

A three-column operating grid. From 1280px: controls column at 340px, the board in the flexible center, the shortlist rail at 320px. From 1024px to 1279px the shortlist moves under the board in the second column. Below 1024px everything stacks in one column: controls, board, shortlist, recent searches. Below 640px the board's table head hides and each row becomes a two-line entry (name, rationale, price line, then actions).

The top bar is 64px with the wordmark left and the engine status right. Column padding is 16px on phones, 24px on the controls column and 32px on the board and rail from 640px. Sections inside the controls column stack at 24px. The board's progress strip sits 24px above the Available heading. Board rows have 16px vertical padding and a hairline below. Shortlist rows are tighter (10px top). A shortlist row carries a faint 0.75rem "From" line naming its source idea only when that idea differs from the one in the search box.

Columns are divided by 1px rules, not gutters with cards. Breakpoints are Tailwind's defaults (sm 640px, lg 1024px, xl 1280px).

## Elevation & Depth

Flat by tone. Depth comes from three steps of charcoal (board, panel, raised) and from hairline rules. The single shadow in the system is a soft amber glow under the primary button (`0 2px 8px rgb(245 179 1 / 0.18)`), removed when the button is disabled.

### Named Rules
**The Tonal Depth Rule.** A surface is lifted by moving one step up the charcoal scale, never by a drop shadow. The only glow belongs to the one amber fill.

## Shapes

Small, nearly square corners. Controls, inputs, chips and the progress strip use 4px. Flap tiles and the focus ring use 2px. Segments inside the tone control use 1px so they nest inside the 4px frame with 2px padding. Nothing is a pill and nothing is a circle except the 8px working dot.

Borders are 1px. They are solid for controls and rules. They are dashed in two places that hold optional or provisional input: the "add an ending" input and the developer tools box.

## Components

### Buttons
- **Shape:** gently squared (4px), 48px tall for column-width actions, condensed uppercase labels.
- **Primary ("Find names"):** amber fill, board-black text, 700 weight, trailing arrow that nudges 2px right on hover. Hover raises brightness by 10%. It stays amber and enabled with an empty idea; submitting then shows a field error instead. It is disabled only while the engine is still being detected, when it turns raised slate with faint text and loses the glow.
- **Outline ("Stop"):** transparent with a 70% chalk border and chalk text. Hover fills raised slate. Replaces the primary while a search runs. During model preparation a raised slate block with a spinner and dim label stands in.
- **Find more:** 44px, 70% amber border and amber text, amber wash on hover. The only amber outline.
- **Check (single name):** 40px, strong-rule border, chalk text. Hover turns border and text amber.
- **Icon buttons (star, copy, delete):** 32px square, faint at rest, raised slate on hover. A starred star is amber and filled.

### Chips (ending picker)
- **Style:** 32px, 4px corners, condensed 1rem label with a leading dot (".com").
- **State:** on is raised slate with a dim border and chalk text. Off is transparent with a rule border and faint text, chalk on hover. Selection reads by fill, border and text together; there is no check icon.

### Segmented control (tone)
- Three equal cells inside a 4px strong-rule frame with 2px inset. Active cell raised slate and chalk. Inactive faint, chalk on hover. Condensed uppercase at 1rem.

### Inputs / Fields
- **Style:** board-black fill (darker than the panel it sits on), 1px strong-rule border, 4px corners, chalk text, faint placeholder.
- **Focus:** the border turns amber. No glow. Keyboard focus elsewhere is a 2px amber outline at 2px offset.
- **Error / Disabled:** disabled at 60% opacity. Field errors sit directly under the field in gone red body-small text ("Describe the idea first."), above the hint, and the field is marked invalid. Typing clears the error.

### Navigation
- A 64px top bar on the board ground with a bottom rule: wordmark left, engine status right. The engine status is a 32px bordered icon cell plus two lines: the model name alone in chalk (no "local" or "cloud" suffix), and the privacy line below, which says where the idea goes. On device: strong-rule border, dim icon, dim privacy line. Nothing on device is green. Cloud: amber border, amber icon, amber privacy line.

### Progress strip
- A panel-charcoal strip with a rule border at the top of the board: status sentence with the pulsing amber dot while working, the name now being checked in flap tiles, and right-aligned counts (Tried, Taken, Free). Only the Free count is green, with its target in dim.

### Flap Name (signature component)
- Each character sits on its own tile that hugs its letter: no minimum width, only 0.05em padding each side, 1.34em tall, 1px apart, 2px corners, upper half tile-top, lower half tile, split by a 1px board-black hinge. Characters cycle through random letters and digits every 34ms and settle left to right. Each glyph change drops in over 90ms on `cubic-bezier(0.16, 1, 0.3, 1)`. Reduced motion shows the settled name at once. The real text sits in a visually hidden span. The tiles are hidden from assistive tech.
- Used for exactly two things: a domain name on the board, and the name being checked in the progress strip. Board names are set at 600. Before the first free name lands (on the empty board and while a search runs with nothing free yet), the board rests: a Name and Price label row and three rows of blank tiles (11, 8 and 13 name tiles left, three price tiles right) at board-name size, ruled like real rows. Having no letter to hug, each blank tile carries an explicit 0.5em width. The blank tiles use the full tile colors, not a faded variant; their 3 to 4% lift over the board keeps them quiet. The resting board is hidden from assistive tech.

### Register link
- Dim text with a small external-link icon, 32px tall. Amber and underlined on hover. Never a button.

## Do's and Don'ts

### Do:
- **Do** keep amber as a solid fill on the primary action only. Use it elsewhere as a line, an icon, the focus ring or a hover tint.
- **Do** put lettered flap tiles only behind a domain name on the board and the name being checked now. Blank tiles are allowed only on the resting board, before the first free name lands.
- **Do** dim the ending of every domain name (faint) and keep the stem in chalk.
- **Do** lift surfaces by moving up the charcoal scale (board, panel, raised) and separate areas with 1px rules.
- **Do** set labels in Barlow Condensed caps (600, 0.75rem, 0.08em) in faint, and keep figures tabular.
- **Do** honor reduced motion: flaps and the working dot stop and show the settled state.

### Don't:
- **Don't** add a status column, status pill or colored badge to a board row. Green is only a count or a small confirmation.
- **Don't** put flap tiles on headings, buttons, labels, the shortlist or recent searches.
- **Don't** use drop shadows for depth. The amber glow under the primary button is the only shadow.
- **Don't** add a second amber fill to a screen.
- **Don't** use pure white text or pill-shaped controls.
