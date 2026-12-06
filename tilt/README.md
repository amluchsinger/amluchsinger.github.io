# Tilt Lab

Tilt Lab is a browser workbench for full-tilt motion and assembly. Everyone can run the same board, inspect the same sequence of global moves, and compare what actually crosses an output port with a predicted shape.

- [Try a full tilt](https://amluchsinger.github.io/tilt/)
- [Run the factory constructions](https://amluchsinger.github.io/tilt/factories/)
- [Open the board editor](https://amluchsinger.github.io/tilt/editor/)
- [Explore the earlier papers](https://amluchsinger.github.io/tilt/papers/)

## Using the factory verifier

Choose a construction and target. The verifier runs the initialization and opens a few tilts before the first product. Use **Reset** to see the initial placement and programming sequence. **Next output** advances to the next crossing, and **Verify full run** checks every product’s footprint and exact exit time. The comparison permits translation and preserves orientation. **Copy run link** records the configuration and current tilt in the URL. **Download run log** exports the commands, target, expected trace and observed products. **Open in editor** transfers the initial board, its rules, input schedule and full program for experimentation.

The constructions come from *Replication Factories under Deterministic External Global Control* by Alberto Avila-Jimenez, Austin Luchsinger, Robert Schweller, Evan Tomai, and Tim Wylie.

| Construction | Configurable input | What the executable example covers |
| --- | --- | --- |
| Section 3, Figures 3–8 | One to four constructor stages, with all eight nonempty connected targets in a 2 × 2 box available on the four-stage line | The line is assembled at widths 140, 276, 412 or 548. It supports targets with at most one tile per stage. The finite-fuel instance uses selector connections, address bends, catch pockets, fuel timing and a spent-marker trap described in the construction notes. The four-stage square program emits its first product at tilt 232 and its seventeenth at tilt 360. |
| Appendix B, Figure 17 | One to four column heights, each from one to four | A physical template reader and finite hoppers. Each template produces twelve copies, one per rotation. Widths one and two use a visible registration tab on the input and empty hoppers in the unused lanes. |
| Section 4, Figure 13(c) | Each of the 87 connected triples of contiguous columns with exact bounding box 3 × 3 | The downstream assembly and spacer-return stage. Prepared columns enter through a timed inlet or from finite physical column hoppers. The upstream reader and intersection stages are outside this example. |

The examples demonstrate finite instances of the constructions. The board and product log expose the geometric and timing assumptions that each example uses.

## Editing boards

Open a blank board, a bundled example, or a local TumbleTiles XML file. Draw walls and tiles, paint a rigid piece, set directional glue labels and strengths, and choose the boundary and bonding rules. Use the arrow keys or direction pad for individual global moves. The simulation controls also support single lattice steps, command strings, repeats, undo and reset.

**Open XML** reads a file in the browser. **Save locally** stores a board in this browser. **Export** offers XML for editing and standalone SVG for figures. Exported XML uses the native TumbleTiles layout and a Workbench extension for information such as rigid groups, dynamics and named ports. Older desktop readers support the native fields. Reopen the XML in Tilt Lab to restore its extended settings.

## Source and verification

The browser uses plain JavaScript modules and canvas. The simulator, editor and verifier share one movement and bonding engine. Factory output is collected from pieces crossing named ports. The reference traces are used only for comparison.

The static site can be served over HTTP. The tests run on Node.js 22 or later and require no installed project dependencies.

```sh
npm test
node scripts/verify-factories.mjs
node scripts/verify-drop-stages.mjs
node scripts/verify-factories.mjs --column-hoppers
```

The factory verifier replays every exposed target against the shared engine and compares each observed footprint and tilt number. The tests also exercise native XML, bonding rules, board snapshots and replay, the 2019 reconfiguration traversal, all five-input truth tables for the three 2026 gates, and the addressed 2020 tunnels. The optional geometry extractor in `scripts/extract-factory-data.py` uses PyMuPDF and a separately supplied copy of the 22-page reference manuscript.

## Sources and attribution

- The desktop model and five archived gadget and puzzle boards come from [ASARG/TumbleTiles](https://github.com/asarg/TumbleTiles/tree/6f452efa3924713d79dc6453a571ea567a24c795).
- The three original factory XML files come from the [authors’ companion repository](https://github.com/AvilaBeto50/TumbleTiles-web/tree/7f6a8d6c4aa5e64878b9c3e7e7cec1b3c7dc9568/Verification). Their archived initial states are directly available in the board editor.
- The earlier-paper demonstrations identify their sources, reconstruction details and authors on the [papers page](https://amluchsinger.github.io/tilt/papers/). The ITCS 2026 geometry was transcribed from Figure 23 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [TA Lab](https://robert-schweller.github.io/ta-lab/) inspired the browser-based verification workflow.
- The local Bricolage Grotesque and DM Sans fonts are distributed with their SIL Open Font Licenses in the fonts directory.
