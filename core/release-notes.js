// ==================== RELEASE NOTES ====================
// Release history shown in the "What's New" popup (auto-shown once per new
// version, and openable from the home-page footer button).
// A new entry is prepended on every version bump (see /commit workflow).
// Newest first. Depends on: APP_VERSION (declared inline in index.html).

const RELEASE_NOTES = [
  { version: '2.11.315', date: '2026-12-17', notes: 'Add per-screen processor number and landing units to the Combined data list' },
  { version: '2.11.314', date: '2026-12-17', notes: 'Add block overview pages, a combined tables page and a weights table to the block PDF' },
  { version: '2.11.313', date: '2026-12-15', notes: 'Add wide-desktop sidebar layouts, tidy Combined view and draw layout labels as tags' },
  { version: '2.11.312', date: '2026-12-14', notes: 'Update dimension and raster tests for commit-on-blur fields and Auto canvas' },
  { version: '2.11.311', date: '2026-12-14', notes: 'Push nested Combined screens apart so screen names never overlap' },
  { version: '2.11.310', date: '2026-12-13', notes: 'Remove unused Raster save and load code and stale .blinkrast mentions' },
  { version: '2.11.309', date: '2026-12-13', notes: 'Give each canvas its own processor and move screens when reassigned' },
  { version: '2.11.308', date: '2026-12-09', notes: 'Name Resolume Advanced Output screens after their canvas tabs' },
  { version: '2.11.307', date: '2026-12-07', notes: 'Let each Combined block follow its own redundancy setting' },
  { version: '2.11.306', date: '2026-12-07', notes: 'Show white screen names on Combined cabling and hide the shared processor dropdown in Per Screen' },
  { version: '2.11.305', date: '2026-12-07', notes: 'Tidy the Combined options into single rows and set processors and cabling for all screens' },
  { version: '2.11.304', date: '2026-12-07', notes: 'Show port numbers on the data layouts and keep their size the same without redundancy' },
  { version: '2.11.303', date: '2026-12-07', notes: 'Match data label sizes in Combined and make Flip turn drawn data lines round' },
  { version: '2.11.302', date: '2026-12-07', notes: 'Put the open block on the bottom row of tabs on phones' },
  { version: '2.11.301', date: '2026-12-07', notes: 'Sharpen the PDF preview text and the Standard and Cabling drawings' },
  { version: '2.11.300', date: '2026-12-07', notes: 'Separate the block tabs when they wrap onto several rows' },
  { version: '2.11.299', date: '2026-12-07', notes: 'Match the block tab arrows on phones to the desktop ones' },
  { version: '2.11.298', date: '2026-12-06', notes: 'Keep processor labels off the port numbers in the Combined data layout' },
  { version: '2.11.297', date: '2026-12-06', notes: 'Group the Cable tab screens by block, the same way as the Complex tab' },
  { version: '2.11.296', date: '2026-12-06', notes: 'Draw hand-drawn data lines behind the port and processor labels in the Combined view' },
  { version: '2.11.295', date: '2026-12-06', notes: 'Add Snap to line up screens while dragging them in the Combined standard layout' },
  { version: '2.11.294', date: '2026-12-06', notes: 'Show joins between screens as a plain line and arrow' },
  { version: '2.11.293', date: '2026-12-06', notes: 'Draw joins between screens as coloured cables that carry the power and data flow through' },
  { version: '2.11.292', date: '2026-12-06', notes: 'List screens by block and name in the PDF and the Combined tables' },
  { version: '2.11.291', date: '2026-12-06', notes: 'Only say a project was saved once the app knows the file was written' },
  { version: '2.11.290', date: '2026-12-06', notes: 'Build the PDF report by block, with one gear list per block and a page for shared gear' },
  { version: '2.11.289', date: '2026-12-06', notes: 'Size cables between screens from 25 feet up, with a setting in the Combined gear list' },
  { version: '2.11.288', date: '2026-12-06', notes: 'List the cables between screens on their own in the gear list, with editable quantities' },
  { version: '2.11.287', date: '2026-12-06', notes: 'Draw data lines through several screens in Combined, with each block on its own distribution boxes' },
  { version: '2.11.286', date: '2026-12-06', notes: 'Show connecting plates on the Combined structure layout' },
  { version: '2.11.285', date: '2026-12-06', notes: 'Join circuits across screens in Combined, with SOCAs filling up per block' },
  { version: '2.11.284', date: '2026-12-06', notes: 'Make room for screen names between stacked screens on Combined Power and Data' },
  { version: '2.11.283', date: '2026-12-06', notes: 'Keep a separate zoom for each layout in each Combined block' },
  { version: '2.11.282', date: '2026-12-06', notes: 'Match the Complex block names to the screen tab font' },
  { version: '2.11.281', date: '2026-12-06', notes: 'Let the block holding the open screen close in the Complex tabs' },
  { version: '2.11.280', date: '2026-12-06', notes: 'Show Complex screen tabs under the block names and drop the No block group' },
  { version: '2.11.279', date: '2026-12-06', notes: 'Center the Combined power, data and structure zoom controls above their options' },
  { version: '2.11.278', date: '2026-12-06', notes: 'Add separate zoom controls to the Combined power, data and structure layouts' },
  { version: '2.11.277', date: '2026-12-06', notes: 'Add block tabs to the Combined view and group screen tabs by block' },
  { version: '2.11.276', date: '2026-12-06', notes: 'Line up Combined structure panels with Standard and only drop screens under another' },
  { version: '2.11.275', date: '2026-12-06', notes: 'Keep arranged Combined screens in place when screens are added, resized or reloaded' },
  { version: '2.11.274', date: '2026-12-06', notes: 'Speed up Combined view dragging, Share Distro, Undo and project loading on big projects' },
  { version: '2.11.273', date: '2026-12-01', notes: 'Apply typed number fields on commit so the canvas never jumps mid-typing' },
  { version: '2.11.272', date: '2026-12-01', notes: 'Keep suggested custom canvas size following screens added after picking Custom' },
  { version: '2.11.271', date: '2026-12-01', notes: 'Grey out suggested custom canvas size until the user types over it' },
  { version: '2.11.270', date: '2026-12-01', notes: 'Apply custom canvas size on commit and prefill it with the screens\' size' },
  { version: '2.11.269', date: '2026-12-01', notes: 'Add Auto canvas size, split by canvas only, and hide oversized presets per processor' },
  { version: '2.11.268', date: '2026-11-27', notes: 'Move pending-approval counts onto button corners and tidy submission alert emails' },
  { version: '2.11.267', date: '2026-11-27', notes: 'Add pending-approval badges and email alerts for community submissions' },
  { version: '2.11.266', date: '2026-11-27', notes: 'Send full specs when sharing custom panels and processors to the community' },
  { version: '2.11.265', date: '2026-11-27', notes: 'Draw custom, V4ST-V and V4ST-H panels in their real shape in every layout' },
  { version: '2.11.264', date: '2026-11-27', notes: 'Give the iPhone status bar its own solid strip so the header isn\'t fogged' },
  { version: '2.11.263', date: '2026-11-27', notes: 'Show Home and Quick Save in the phone header and drop Quick Save\'s sign-in prompt' },
  { version: '2.11.262', date: '2026-11-27', notes: 'Split test pattern cross and outline with own px widths and outline colour' },
  { version: '2.11.261', date: '2026-11-27', notes: 'Warn when a half panel\'s pixel width differs from the full panel\'s' },
  { version: '2.11.260', date: '2026-11-27', notes: 'Add half panel pixel width, panel MM/IN switch, pixel grid lines; fix raster canvas and panel refresh' },
  { version: '2.11.259', date: '2026-11-27', notes: 'Add Match LED tile to fit the test pattern checker and grid to panels' },
  { version: '2.11.258', date: '2026-11-27', notes: 'Add a half panel option to custom panels for half-height rows' },
  { version: '2.11.257', date: '2026-11-27', notes: 'Read half-panel rows from each panel\'s spec instead of CB5 only' },
  { version: '2.11.256', date: '2026-11-18', notes: 'Give columns whose top panels sit on different rows their own 1W bumpers' },
  { version: '2.11.255', date: '2026-11-17', notes: 'Draw every wall\'s Structure bumpers in CB5 MKII\'s proportion to its panels' },
  { version: '2.11.254', date: '2026-11-17', notes: 'Show half rows in the PDF summary bar\'s size, resolution, pixels and panel weight' },
  { version: '2.11.253', date: '2026-11-17', notes: 'Bring back Home and Quick Save on desktop and shrink the panel dropdown\'s series headings' },
  { version: '2.11.252', date: '2026-11-17', notes: 'Centre the Combined screen name on the nearest panel to the wall\'s middle' },
  { version: '2.11.251', date: '2026-11-17', notes: 'Count Combined gear plates from each wall\'s Structure layout instead of guessing' },
  { version: '2.11.250', date: '2026-11-17', notes: 'Count panels above a dropped 2W in its pickup weight on notched walls' },
  { version: '2.11.249', date: '2026-11-16', notes: 'Draw canvas corner squares in off-white, underneath the screen text' },
  { version: '2.11.248', date: '2026-11-16', notes: 'Label each screen\'s own cable distances under its drop in the Combined cable diagram' },
  { version: '2.11.247', date: '2026-11-16', notes: 'Widen the Complex page, move Specs beside the form on cards, and put layout toggles in the options boxes' },
  { version: '2.11.246', date: '2026-11-16', notes: 'Keep the panel right-click menu inside the window near its edges' },
  { version: '2.11.245', date: '2026-11-16', notes: 'Group ROE panels under their series names in the panel dropdowns' },
  { version: '2.11.244', date: '2026-11-16', notes: 'Draw small Combined data unit labels as black-edged letters instead of on a plate' },
  { version: '2.11.243', date: '2026-11-16', notes: 'Add per-screen cable distances to the Combined cabling panel' },
  { version: '2.11.242', date: '2026-11-16', notes: 'Move Power, Data and Structure options beside their layouts on desktop' },
  { version: '2.11.241', date: '2026-11-16', notes: 'Add one app-wide Undo/Redo in the top bar covering every project change' },
  { version: '2.11.240', date: '2026-11-16', notes: 'Add 1px corner squares to each screen in the Canvas and Raster views' },
  { version: '2.11.239', date: '2026-11-16', notes: 'Draw small data unit labels in Combined as plain text on a dark plate' },
  { version: '2.11.238', date: '2026-11-04', notes: 'Add ROE Vanish ST V4ST, V4ST-H, V4ST-V and V4ST-Q panels' },
  { version: '2.11.237', date: '2026-10-20', notes: 'Recalculate every reset screen so combined-view resets update the gear list' },
  { version: '2.11.236', date: '2026-10-20', notes: 'Match Cable tab gear layout to combined view and measure backup data cables correctly' },
  { version: '2.11.235', date: '2026-10-20', notes: 'Count True1 twofers per extra circuit column from the drawn circuit layout' },
  { version: '2.11.234', date: '2026-10-20', notes: 'Count CB5 couplers across the top and cross jumpers across the bottom only' },
  { version: '2.11.233', date: '2026-10-18', notes: 'Show every Source feed in the Cable tab and match processor and XD counts' },
  { version: '2.11.232', date: '2026-10-17', notes: 'Fit each screen on one page and keep panel shape in the Simple PDF' },
  { version: '2.11.231', date: '2026-10-17', notes: 'Update help modal and README for split screens, source feeds, data lines and test pattern rasters' },
  { version: '2.11.230', date: '2026-10-17', notes: 'Blank knocked-out panels and fit labels around overlapped screens in combined view' },
  { version: '2.11.229', date: '2026-10-17', notes: 'Show cable lengths in metres across the gear list, PDF and email' },
  { version: '2.11.228', date: '2026-10-17', notes: 'Add left and right data directions and refresh test pattern names on raster import' },
  { version: '2.11.227', date: '2026-10-17', notes: 'Remove in-progress data direction lines that were shipped by mistake' },
  { version: '2.11.226', date: '2026-10-17', notes: 'Add a Cable Units toggle for showing and typing cable distances in feet or meters' },
  { version: '2.11.225', date: '2026-10-17', notes: 'Fix dragging screens in the canvas after loading a project' },
  { version: '2.11.224', date: '2026-10-17', notes: 'Export one Resolume output per canvas reading from a side-by-side composition' },
  { version: '2.11.223', date: '2026-10-17', notes: 'Export split screens as their part on each canvas in test patterns and outlines' },
  { version: '2.11.222', date: '2026-10-17', notes: 'Keep other data lines in place when one port changes and flag lines left without a port' },
  { version: '2.11.221', date: '2026-10-17', notes: 'Colour data lines by the port they plug into instead of their line number' },
  { version: '2.11.220', date: '2026-10-17', notes: 'Add a right-click option to change a whole data line from its start panel' },
  { version: '2.11.219', date: '2026-10-17', notes: 'Number data lines along the data path and keep typed numbers as ports' },
  { version: '2.11.218', date: '2026-10-17', notes: 'Keep the processor number beside the processor on data unit labels' },
  { version: '2.11.217', date: '2026-10-16', notes: 'Give each split screen part its own processor and data lines and mark the split in data layouts' },
  { version: '2.11.216', date: '2026-10-16', notes: 'Switch the canvas to 8K when an SQ200 is picked and reuse empty split canvases' },
  { version: '2.11.215', date: '2026-10-16', notes: 'Add 8K UHD and 8K DCI canvas sizes so SQ200 screens fit one canvas' },
  { version: '2.11.214', date: '2026-10-16', notes: 'Split screens too big for one processor across seamless canvases with adjustable parts' },
  { version: '2.11.213', date: '2026-10-15', notes: 'Warn when a screen is too big for one processor input or canvas' },
  { version: '2.11.212', date: '2026-10-15', notes: 'Line up the Cable tab Source lock hint with its input on mobile' },
  { version: '2.11.211', date: '2026-10-15', notes: 'Limit the auto-shown release notes popup to updates since the last seen version' },
  { version: '2.11.210', date: '2026-10-15', notes: 'Ask whether overflow processors share a source and lock Cable tab feeds for multi-screen projects' },
  { version: '2.11.209', date: '2026-10-15', notes: 'Stop Source feed edits jumping the page and tidy the cable input layout' },
  { version: '2.11.208', date: '2026-10-15', notes: 'Shrink the test pattern center circle to fit inside each screen and corner circles' },
  { version: '2.11.207', date: '2026-10-15', notes: 'Replace the single server cable with editable per-processor Source feeds' },
  { version: '2.11.206', date: '2026-10-15', notes: 'Allow CB5 half rows above and below screens and limit Manual Adjust to the standard canvas' },
  { version: '2.11.205', date: '2026-10-15', notes: 'Make combined layouts follow the standard arrangement and fix serpentine data turns' },
  { version: '2.11.204', date: '2026-08-29', notes: 'Repoint the Playwright specs at the controls that replaced the old canvas and cabling UI' },
  { version: '2.11.203', date: '2026-08-29', notes: 'Stop the refresh button wiping the offline cache and apply updates in one tap' },
  { version: '2.11.202', date: '2026-08-29', notes: 'Delete the unreachable visible-screens toggles and refresh stale Playwright specs' },
  { version: '2.11.201', date: '2026-08-28', notes: 'Fix aspect ratio lock overwriting the wall size and pixel fields while typing' },
  { version: '2.11.200', date: '2026-08-28', notes: 'Split combined gear bumpers by panel type and stop double-counting the CB5 half row' },
  { version: '2.11.199', date: '2026-08-28', notes: 'Make panel counts the source of truth and show size and pixels together' },
  { version: '2.11.198', date: '2026-08-28', notes: 'Make phase balance drive the shared distro total, SOCA amps and every screen tab' },
  { version: '2.11.197', date: '2026-08-27', notes: 'Keep a raster imported from the current project linked so it tracks screen moves' },
  { version: '2.11.196', date: '2026-08-27', notes: 'Make the bouncing logo and diagonal scroll follow per-screen mode' },
  { version: '2.11.195', date: '2026-08-27', notes: 'Prompt for a save location on test pattern exports instead of dropping to Downloads' },
  { version: '2.11.194', date: '2026-08-27', notes: 'Bundle the whole-canvas PNG and MP4 into the per-screen export zips' },
  { version: '2.11.193', date: '2026-08-27', notes: 'Default rasters to per-screen and keep colour bars one shape on every screen' },
  { version: '2.11.192', date: '2026-08-27', notes: 'Export one MP4 per raster screen and share a single codec probe' },
  { version: '2.11.191', date: '2026-08-27', notes: 'Import a project raster into the test pattern tool and slice it per screen' },
  { version: '2.11.190', date: '2026-08-27', notes: 'Clear every combined table when no screens are selected and follow tab order' },
  { version: '2.11.189', date: '2026-08-27', notes: 'Recalculate every screen a combined edit touches and batch multi-panel deletes' },
  { version: '2.11.188', date: '2026-08-27', notes: 'Spell SOCA numbers in two-digit resistor bands and fix stale combined table' },
  { version: '2.11.187', date: '2026-08-27', notes: 'Colour SOCA circuit cards by resistor code instead of fixed orange' },
  { version: '2.11.186', date: '2026-08-27', notes: 'Drag screen and canvas tabs to reorder them everywhere including exports' },
  { version: '2.11.185', date: '2026-08-27', notes: 'Open projects through a file picker and keep borrowed screen data from blanking the view' },
  { version: '2.11.184', date: '2026-08-27', notes: 'Add New Project to the menu and reorder the Configuration buttons' },
  { version: '2.11.183', date: '2026-08-27', notes: 'Route every export through one Save As picker with share and download fallbacks' },
  { version: '2.11.182', date: '2026-08-26', notes: 'Document Export All zip layout, combined per-screen tables and spare cable lengths' },
  { version: '2.11.181', date: '2026-08-25', notes: 'Add per-length cable spares with overrides and rework the gear and specs display' },
  { version: '2.11.180', date: '2026-08-25', notes: 'Keep combined data tables on the layout page and order all tables left to right' },
  { version: '2.11.179', date: '2026-08-25', notes: 'Run combined power and structure tables four screens across' },
  { version: '2.11.178', date: '2026-08-25', notes: 'Run combined power and structure tables three screens across' },
  { version: '2.11.177', date: '2026-08-25', notes: 'Pack combined power and structure tables two across and fit them on one page' },
  { version: '2.11.176', date: '2026-08-25', notes: 'Add per-screen SOCA and structure tables to the combined views and PDFs' },
  { version: '2.11.175', date: '2026-08-25', notes: 'Fix per-screen structure tables showing the open screen pickup weights' },
  { version: '2.11.174', date: '2026-08-25', notes: 'Unify all app hints onto one compact green box style' },
  { version: '2.11.173', date: '2026-08-25', notes: 'Export layout views as PDF pages per screen instead of PNGs' },
  { version: '2.11.172', date: '2026-08-25', notes: 'Document editable spares, gear list quantities and screen-scoped gear exports' },
  { version: '2.11.171', date: '2026-08-25', notes: 'Add per-view PDF exports, editable spares, and screen-scoped gear list export' },
  { version: '2.11.170', date: '2026-08-24', notes: 'Update help modal and README for SOCA, data ports, Select Mode and exports' },
  { version: '2.11.169', date: '2026-08-24', notes: 'Size the PDF power layout marker bands so row and column numbers never clip' },
  { version: '2.11.168', date: '2026-08-24', notes: 'Add sweep style toggles for horizontal, vertical, radar and circle sweeps' },
  { version: '2.11.167', date: '2026-08-24', notes: 'Show the uploaded logo in the PDF preview and move it left of the date' },
  { version: '2.11.166', date: '2026-08-24', notes: 'Keep panel counts on a panel swap and reset the affected layouts' },
  { version: '2.11.165', date: '2026-08-24', notes: 'Band tall SOCA selections into circuits by row instead of rejecting them' },
  { version: '2.11.164', date: '2026-08-24', notes: 'Route cable layout from each SOCA own rows and clear SOCA labels of size lines' },
  { version: '2.11.163', date: '2026-08-24', notes: 'Show SOCAs and data lines per screen in combined specs, harden exports' },
  { version: '2.11.162', date: '2026-08-24', notes: 'Show SOCA counts in the power specs and per screen in combined specs' },
  { version: '2.11.161', date: '2026-08-24', notes: 'Warn before assigning a data port number another line already holds' },
  { version: '2.11.160', date: '2026-08-24', notes: 'Keep an assigned data port number when Processor and Box are left on Auto' },
  { version: '2.11.159', date: '2026-08-24', notes: 'Stack the combined equipment lane on two rows and fit box labels' },
  { version: '2.11.158', date: '2026-08-23', notes: 'Save power-in and dist box positions so cable lengths survive a reload' },
  { version: '2.11.157', date: '2026-08-23', notes: 'Add the SOCA Outlines toggle to the combined power layout' },
  { version: '2.11.156', date: '2026-08-23', notes: 'Label combined cable diagram units by processor type instead of P1/P2' },
  { version: '2.11.155', date: '2026-08-23', notes: 'Draw combined cables per screen to their assigned units, fix live SOCA labels' },
  { version: '2.11.154', date: '2026-08-22', notes: 'Make the standard layout hint follow Select Mode' },
  { version: '2.11.153', date: '2026-08-22', notes: 'Align Select Mode across combined layouts, add Data Redun., fix mobile Port column' },
  { version: '2.11.152', date: '2026-08-21', notes: 'Confine mobile panel selection and the options menu to Select Mode' },
  { version: '2.11.151', date: '2026-08-21', notes: 'Stop iOS input auto-zoom detaching the fixed header and bottom nav' },
  { version: '2.11.150', date: '2026-08-21', notes: 'Number data lines by their port and start numbering from the first selected screen' },
  { version: '2.11.149', date: '2026-08-21', notes: 'Keep each screen connection mode independent and ask for a mode on apply-to-all' },
  { version: '2.11.148', date: '2026-08-21', notes: 'Label each screen on the combined data layout with its distribution box or processor' },
  { version: '2.11.147', date: '2026-08-20', notes: 'Give an explicitly assigned data line its own number as its port' },
  { version: '2.11.146', date: '2026-08-20', notes: 'Let an explicit data port assignment take over instead of refusing a full unit' },
  { version: '2.11.145', date: '2026-08-20', notes: 'Show backup destinations on the data line maps and in the PDF' },
  { version: '2.11.144', date: '2026-08-20', notes: 'Accept a letter or number for processor and box, and block mains on loop-backs' },
  { version: '2.11.143', date: '2026-08-20', notes: 'Model backup port pairing so loop-backs land on the right box and port' },
  { version: '2.11.142', date: '2026-08-20', notes: 'Add unit label formatter and backup pairing helpers to the processor topology' },
  { version: '2.11.141', date: '2026-08-20', notes: 'Stop combined data map cards overlapping and align their column headers' },
  { version: '2.11.140', date: '2026-08-20', notes: 'Split the data line map into Line, Panel, Unit and Port columns' },
  { version: '2.11.139', date: '2026-08-20', notes: 'Scope the combined reset option to its layout and reduce it to one entry' },
  { version: '2.11.138', date: '2026-08-20', notes: 'Add reset options to combined panel menu and compact the processor pickers' },
  { version: '2.11.137', date: '2026-08-20', notes: 'Show processor, distribution box and port destination on every data line map' },
  { version: '2.11.136', date: '2026-08-20', notes: 'Add per-screen processor pickers and apply-to-all to the combined data layout' },
  { version: '2.11.135', date: '2026-08-20', notes: 'Add Assign Data Port dialog with processor, distribution box and port fields' },
  { version: '2.11.134', date: '2026-08-20', notes: 'Add port availability lookup reporting which screen holds each port on a unit' },
  { version: '2.11.133', date: '2026-08-20', notes: 'Let manual processor and distribution box assignments drive gear list counts' },
  { version: '2.11.132', date: '2026-08-20', notes: 'Add data port plan resolving processor and distribution box per data line' },
  { version: '2.11.131', date: '2026-08-20', notes: 'Add customDataDestinations screen state and persist mx40ConnectionMode to file' },
  { version: '2.11.130', date: '2026-08-20', notes: 'Unify distribution box resolution behind processor topology across five call sites' },
  { version: '2.11.129', date: '2026-08-20', notes: 'Add processor topology specs and shared resolver for distribution boxes' },
  { version: '2.11.128', date: '2026-08-19', notes: 'Add SOCA field to combined Assign Circuit # prompt, matching the complex tab' },
  { version: '2.11.127', date: '2026-08-19', notes: 'Add combined power/data selection, group phase balance, PDF, bumper and data fixes' },
  { version: '2.11.126', date: '2026-08-17', notes: 'Remove dead buildGearListContent from PDF export' },
  { version: '2.11.125', date: '2026-08-17', notes: 'Give landscape PDF one layout per page, align gear list, split spares' },
  { version: '2.11.124', date: '2026-08-17', notes: 'Give each portrait PDF layout its own page, make CB5 half row clickable' },
  { version: '2.11.123', date: '2026-08-16', notes: 'Match combined power SOCA outlines and labels to complex, fix CB5 half row' },
  { version: '2.11.122', date: '2026-08-13', notes: 'Apply NEC 80% derate to combined power layout, cable diagram and circuit limit' },
  { version: '2.11.121', date: '2026-08-13', notes: 'Stop deleted panels showing selection outlines in the combined view' },
  { version: '2.11.120', date: '2026-08-05', notes: 'Add drag-box panel selection, match cable and gear SOCA spans to manual assignments' },
  { version: '2.11.119', date: '2026-08-05', notes: 'Sync panel counts and wall size in every dimension mode, fix combined view crash' },
  { version: '2.11.118', date: '2026-08-04', notes: 'Label each visible screen island with its own canvas coordinates and size' },
  { version: '2.11.117', date: '2026-08-04', notes: 'Count data cross jumpers at both ends of each column crossing' },
  { version: '2.11.116', date: '2026-08-04', notes: 'Stop release-notes popup from breaking Playwright runs, correct PDF and font docs' },
  { version: '2.11.115', date: '2026-08-04', notes: 'Remove stale agent tooling and empty test scaffolding, fix SW asset list' },
  { version: '2.11.114', date: '2026-08-04', notes: 'Make canvas PNG exports pixel-perfect and keep screen labels whole across dead panels' },
  { version: '2.11.113', date: '2026-08-04', notes: 'Inherit canvas size on new screens and size screen labels per panel' },
  { version: '2.11.112', date: '2026-08-04', notes: 'Split Resolume slices around dead panels and name exports after the project' },
  { version: '2.11.111', date: '2026-08-04', notes: 'Route behind-drop cables through live panels and snap SOCA feed points off dead panels' },
  { version: '2.11.110', date: '2026-08-04', notes: 'Add Pixels dimension mode and fix dimension mode persistence across screens' },
  { version: '2.11.109', date: '2026-08-02', notes: 'Open loaded project files under their saved file name' },
  { version: '2.11.108', date: '2026-07-26', notes: 'Blank combined dead panels with overlay labels, add release-notes popup, fix data-line gaps and tall-panel structure sizing' },
  { version: '2.11.107', date: '2026-07-26', notes: 'Keep red centre-of-wall mark in structure view when bumpers are off' },
  { version: '2.11.106', date: '2026-07-25', notes: 'Rework connecting plates for gaps and bumpers, keep bumper config, add shared-distro phase balance' },
  { version: '2.11.105', date: '2026-07-23', notes: 'Add red center-of-wall mark on bumpers in structure view' },
  { version: '2.11.104', date: '2026-07-23', notes: 'Show + half row suffix in Simple mode wall dimensions specs' },
  { version: '2.11.103', date: '2026-07-13', notes: 'Add phase-balance feedback, SOCA-local circuit labels, LED/SOCA numbering fixes, preview sizing' },
  { version: '2.11.102', date: '2026-07-09', notes: 'Reset the screen name to default when resetting a screen' },
  { version: '2.11.101', date: '2026-07-09', notes: 'Recalculate on panel-type change and add reset button to screen edit modal' },
  { version: '2.11.100', date: '2026-07-09', notes: 'Replace header Load and Save icons with Recents and Export' },
  { version: '2.11.99', date: '2026-07-09', notes: 'Ignore deleted panels in SOCA/circuit assignment; add green SOCA label outline, refine coordinate labels' },
  { version: '2.11.98', date: '2026-07-09', notes: 'Use newest-wins cloud sync so a stale device can\'t overwrite a fresher copy of projects, panels, or processors' },
  { version: '2.11.97', date: '2026-07-09', notes: 'Reorganize hamburger menu Configuration into Save/Save As/Load, Recent/Export, and Send to Jared rows' },
  { version: '2.11.96', date: '2026-07-09', notes: 'Shorten panel display names by dropping brand-line words across dropdowns, gear, and PDF' },
  { version: '2.11.95', date: '2026-07-09', notes: 'Enlarge the CB5 +½ chip text and widen it for readability' },
  { version: '2.11.94', date: '2026-07-09', notes: 'Add CB5 +½ half-panel-row toggle to Screens table, sync main Dimensions toggle' },
  { version: '2.11.93', date: '2026-07-08', notes: 'Show full Screens table on Canvas page in simple and complex modes' },
  { version: '2.11.92', date: '2026-07-02', notes: 'Make SOCA outline flush with panel edges and scale down small-wall PDF layouts' },
  { version: '2.11.91', date: '2026-07-02', notes: 'Rework Canvas export options into aligned grid with Export in its own row' },
  { version: '2.11.90', date: '2026-07-01', notes: 'Align Band Height control with Header/Footer toggles on mobile' },
  { version: '2.11.89', date: '2026-07-01', notes: 'Fix Send to Jared email choice modal hidden behind Export modal' },
  { version: '2.11.88', date: '2026-06-30', notes: 'Hide redundant menu and canvas export controls, drop Export button icon' }
];

// Build the list of release entries into #releaseNotesList.
// With sinceVersion, only the entries newer than that version are shown
// (just the newest one if sinceVersion isn't in the list).
function renderReleaseNotesList(sinceVersion) {
  const list = document.getElementById('releaseNotesList');
  if (!list) return;
  list.textContent = '';
  let entries = RELEASE_NOTES;
  if (sinceVersion !== undefined) {
    const seenIndex = RELEASE_NOTES.findIndex(function(rel) { return rel.version === sinceVersion; });
    entries = RELEASE_NOTES.slice(0, seenIndex === -1 ? 1 : seenIndex);
  }
  entries.forEach(function(rel) {
    const entry = document.createElement('div');
    entry.className = 'release-note-entry';

    const heading = document.createElement('div');
    heading.className = 'release-note-heading';
    const ver = document.createElement('span');
    ver.className = 'release-note-version';
    ver.textContent = 'v' + rel.version;
    const date = document.createElement('span');
    date.className = 'release-note-date';
    date.textContent = rel.date;
    heading.appendChild(ver);
    heading.appendChild(date);

    const body = document.createElement('p');
    body.className = 'release-note-text';
    body.textContent = rel.notes;

    entry.appendChild(heading);
    entry.appendChild(body);
    list.appendChild(entry);
  });
}

function openReleaseNotesModal(sinceVersion) {
  const modal = document.getElementById('releaseNotesModal');
  if (modal) {
    renderReleaseNotesList(sinceVersion);
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
}

function closeReleaseNotesModal() {
  const modal = document.getElementById('releaseNotesModal');
  if (modal) {
    modal.classList.remove('active');
    if (!isWelcomePageVisible) {
      document.body.style.overflow = '';
    }
  }
  // Mark this version as seen so the popup won't auto-show again.
  if (typeof APP_VERSION !== 'undefined') {
    localStorage.setItem('lastSeenWelcomeVersion', APP_VERSION);
  }
}

// Auto-show the popup once on launch when the running version is new to this user.
function maybeAutoShowReleaseNotes() {
  if (typeof APP_VERSION === 'undefined') return;
  const lastSeen = localStorage.getItem('lastSeenWelcomeVersion');
  if (lastSeen !== APP_VERSION) {
    openReleaseNotesModal(lastSeen);
  }
}
