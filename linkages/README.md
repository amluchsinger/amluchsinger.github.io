# Linkage Lab

An interactive companion to *Molecular Machines from Topological Linkages* by Keenan Breik, Austin Luchsinger, and David Soloveichik. The simulator runs entirely in the browser. [Open the simulator](https://amluchsinger.github.io/linkages/) · [Read the paper](https://doi.org/10.4230/LIPIcs.DNA.27.7)

## Drag, bind, and exchange partners

The workspace opens on Example 1, **Binding and displacement**. Drag a filled site toward its hollow complement. A highlight shows when a complementary pair is close enough and the solver has found a valid contact. Release to bind. Drag the remaining filled site onto the pair to make a three-way overlap. Pull either of the two dots inside the ring, or grab its rod tip, to complete a displacement. You can also tap the shared symbol and choose a member to drag. Undo reverses a whole gesture, including its geometry.

A free site is a filled dot or an open circle. A complementary pair that binds is drawn at one joint as a dot centered inside a ring. In the three-way intermediate in Example 1, two small dots fit inside the shared ring. There is one bond, and either competing site can hold it. A joint carrying multiple sites through zero-length links displays those sites side by side. Each occupied site gets its own dot inside its ring. [One bound pair](https://amluchsinger.github.io/linkages/?example=binding-sites&step=1) · [A doubly bound multi-site joint](https://amluchsinger.github.io/linkages/?example=multiple-sites&step=2)

![A free dot and ring, one bound pair, and a multi-site joint with one or both sites bound](images/bond-notation.png)

During a drag the linkage follows the planar rigidity constraints. Aiming at a compatible partner temporarily steadies that target, so it stays within reach of the pointer. Contact is committed only after the solver finds a pose with coincident sites, preserved rod lengths and pins, an admissible collapsed graph, and a binding that can survive the step. Drag an inert hinge to bring a reactive tip into contact indirectly. Only fresh, visible approaches made by the mechanism you move can produce this cue. A near miss leaves the sites separate. A strong bond holds when you try to pull it apart on its own.

**Constructions** opens the paper library. **File** holds import, export, sharing, and new construction. **Edit** changes the linkage. A paper walkthrough can open any of its 64 steps as a draggable numerical pose. Each pose realizes its prescribed overlap groups at the preset’s rod lengths. The sequence of groups is a topological witness. The individually fitted poses do not certify a continuous metric path between steps.

## Try a paper experiment

- **Allostery.** Drag either hollow site onto its complement. Once the first brace forms, the other contact would overbrace the collapsed graph. [Open Example 2](https://amluchsinger.github.io/linkages/?example=allostery)
- **Displacement.** In the paper walkthrough, bind the first partner, introduce its competitor into a three-way overlap, and release the original partner. [Open Example 1](https://amluchsinger.github.io/linkages/?example=binding-sites)
- **Logic.** Follow the release of the output flag after one input reaches the OR gate, or both inputs reach the AND gate. [Open the OR gate](https://amluchsinger.github.io/linkages/?example=or-gate) · [Open the AND gate](https://amluchsinger.github.io/linkages/?example=and-gate)
- **Fueled motor.** The intact-fuel preset tests the order in which the two sides can dock. The split-fuel preset tests the two orders in which the products can leave. The two presets model each side of the D→E fuel-splitting primitive in Section 5.2. The explicitly expanded fuel mechanism in Section 5.3 is outside this release. [Intact fuel](https://amluchsinger.github.io/linkages/?example=motor-intact) · [Split fuel](https://amluchsinger.github.io/linkages/?example=motor-split)

The library also includes simple and compound catalysis, a central joint with two binding sites, a signal cascade, and active and inactive docking. Each preset has an editable initial state, a pointer to the paper, and a walkthrough checked against the simulator.

## Geometry and topological transformations

A positive-length link holds its endpoints at a fixed distance. A zero-length link permanently colocates its endpoints. Dragging a joint in Simulate projects its intended velocity into the nullspace of the planar rigidity matrix. Pins and imported fixed angles add constraints. Motion integration corrects accumulated length drift and can work on the component attached to the selected joint. A local contact fit can find a numerical end pose and report its residual. Failure to fit leaves metric reachability undecided. The simulator does not certify a continuous chemical motion or solve global metric reachability.

Section 4.3 defines a topological state by an overlap partition. Contract the joints in each part, omit zero links, retain parallel rods, and reject positive loops and overbracing. The simulator tests generic rigidity using the planar (2,3) pebble game. Pins, signed angles, and numerical positive rod lengths affect the mechanical drawing only.

For a direct step, some maximal binding of the source partition must be contained in a binding of the target. For each source block and complementary domain pair, the required bond count is the smaller polarity count. The same number must be achievable within the intersections of that source block with the target blocks. Such a matching can be extended to a maximal target binding. This count test avoids enumerating every possible binding.

Direct manipulation performs individual realized contacts and separations. **Test a target** accepts an arbitrary overlap partition or another exported state of the same topological construction. It checks the target's validity and direct reachability first. A decrease in the number of bonds of any domain disproves reachability in the strong-bond model. For up to nine permanent joint groups, the search attempts exhaustive partition enumeration and directed breadth-first search. Larger instances use a bounded search through elementary moves. State, time, and comparison limits keep the browser responsive. A witness consists of verified direct steps. An incomplete search returns an inconclusive result.

The paper drawings are redrawings with illustrative lengths. The walkthrough switches between a numerical pose and the collapsed graph, and the target explorer can also display a schematic when a numerical pose is unavailable. To regenerate the paper poses, run `scripts/fit_walkthroughs.py` with Python, NumPy, SciPy and Node.js.

## Files and sharing

**Export** saves a versioned JSON file with the coordinates, joint IDs and binding domains, pins, rod lengths, overlap groups, and any fixed angles. **Import** accepts this file, a bare model object, the legacy mechanical web format containing vertices, edges, fixed vertices and angles, or the original x.st text format with v, f, e and a sections. Fixed-angle records use the first joint as the vertex of the angle. An omitted domain denotes an inert joint. A domain and its starred form are complementary.

**Copy link** creates a short URL for a paper example or a walkthrough state. For an edited construction, the URL fragment contains the model; opening the link reconstructs the saved state. The editor also keeps the current workspace in local browser storage.

## Run and verify

Serve this directory with a static HTTP server. From the containing folder, run `python3 -m http.server 8000` and open the linkages directory in a browser. There is no asset compilation or remote computation service. To run the regression suite, use `npm test` in this directory with Node.js 22 or later.

The engine tests cross-check the pebble game against induced-subgraph inequalities, and the matching test against explicit maximal matchings. Construction tests verify example-specific successes, blocked transformations, and replay of the paper walkthroughs. Other tests cover metric constraints, numerical fitting, persistence formats, target search, and share links.

## Credits

The original paper and figure-based adaptations are credited to Keenan Breik, Austin Luchsinger, and David Soloveichik under CC BY 4.0. The drawings and computational encodings here are adaptations. [Paper](https://doi.org/10.4230/LIPIcs.DNA.27.7) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The metric solver follows Harold Cooper’s rigidity-matrix approach in the mechanical linkage simulator. The public senior-project fork is the source baseline for this port. [Harold Cooper’s mechanical linkages](https://x.st/linkages/) · [Senior-project repository](https://github.com/amluchsinger/chemical-linkages) · [Original license](licenses/harold-cooper.txt)
