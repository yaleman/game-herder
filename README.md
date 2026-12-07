# Game Herder

Local Tampermonkey userscripts for browser games. Each script is installed separately.

| Game | Userscript | What it does |
| --- | --- | --- |
| [Series of Tubes](https://seriesoftub.es/) | [series-of-tubes.user.js](series-of-tubes.user.js) | Read cash, quote PoPs, and optionally buy new PoPs while keeping a cash reserve. |

## Series of Tubes

1. In Tampermonkey, create a new userscript, replace its contents with
   `series-of-tubes.user.js`, and save. Reload the main game page.
2. Start or load your network and open **Game Herder** in the bottom-left corner.
3. Use each feature's emoji button to enable or disable it. Configure its
   dropdowns directly in the same status-table row. There are no duplicate
   toggles or manual city lookup controls.

Herder uses the game's normal actions and startup quotes, including configured
standard routers and normal save behaviour. Prices exclude ongoing monthly
bills and prerequisite licences. Puzzle/Architect automation is unsupported.

### Automatic PoP purchases

- **Minimum cash to keep** selects the reserve left after automated spending:
  $50k (default), $500k, $5m, $50m, $500m, $1b, or $5b.
- All automated purchases require **positive monthly profit**: revenue must
  exceed costs. Break-even, losses, or unavailable financial data pause automated
  purchases until profit is positive. This built-in rule cannot be disabled.
- **Buy PoPs in** selects one continent or **Any continent**.
- **Land connections per PoP** selects a target from **1–10**, default **3**.
  Existing distinct land-fibre neighbours count toward the target, including
  connections under construction. Lowering it does not remove existing links.
- **Require one land neighbour before expansion**
  defaults to On and is saved. It first connects isolated existing PoPs to
  eligible owned land neighbours, before extra links toward the configured target,
  new PoPs or IX work. Pending construction counts; any existing land connection
  counts for this minimum. Sites without an eligible owned land peer do not block
  expansion. This pass requires link buying to be enabled; it never overrides
  the link-buying switch. Set its dropdown to Off to bypass this minimum-connectivity gate.
- **PoPs** controls expansion only.
- **Links** independently maintains the
  connection target. With PoP buying off, it connects **owned PoPs only** and never
  creates a destination PoP. With both on, links may create destination PoPs.
- **Resilience** independently
  enables resilience work on existing and newly bought sites.
- **Internet IX** independently enables
  IX founding, main local IX ports and eligible peering setup.
- Each automation has an emoji button in its status row. Click to enable/disable:
  **green = enabled; red = disabled**, with matching On/Off text and pressed state.
  The table buttons are the only enable/disable controls. Budget is a read-only guard.
  All enable switches start off on reload and disarm when a different save is
  loaded. Changing one switch does not enable the others.
- Every second, Herder considers the first eligible unowned city in the game's
  default **Room to grow** order: most potential eyeballs, then city name.
  It waits until that city's full startup cost plus your reserve is available,
  rather than buying a cheaper city further down the list. At most one PoP is
  selected by this ranking per check, even with the panel collapsed. Fibre builds
  may create additional destination PoPs only when both PoP and link buying are enabled.
- Off-map cities and cities requiring a China licence you don't own are skipped.
  After buying a PoP and its configured standard routers, Herder attempts a
  generator and a second metro site when resilience is enabled, then links when
  link buying is enabled, then IXs when IX maintenance is enabled. Cash reserve and
  profitability are checked again before each purchase, using updated financials.
  A recurring resilience sweep also checks every existing owned PoP, installing
  missing generators first across the network, then second metro sites. It performs
  one resilience action per tick after the link pass and before expansion/IX work,
  and retries missing hardware later. Its next action, price and blocker are shown
  in the Resilience status. This uses its own resilience toggle and the same
  reserve, profitability, manual-dialog and network-change guards.
  The game's rules exclude IX founding at sites with an existing exchange and
  at China sites. Broadband, transit, and licences still need to be arranged separately.
- For each newly selected PoP, Herder shortlists the nearest buildable cities
  by network benefit first, then the game's geographic distance. Buildable owned
  peers in a disconnected land-network component rank first; peers that create
  an alternative path around a bridge (a single-link dependency) rank next.
  Remaining cities use distance order. Pending physical links count when planning
  topology, so the same repair is not repeated during construction. The planner
  then orders missing land dark-fibre routes
  toward the configured target. The shortlist contains at least five candidates,
  expanding to the target size for settings above five. It skips sea routes, routes the game
  forbids, and already linked pairs. It never searches beyond that shortlist to fill
  the quota. Destination PoPs are bought if needed, including standard routers,
  and get the same generator/second-site/IX attempts without recursive expansion.
  The continent filter applies to the primary PoP, not these nearby destinations.
- Fibre is owned terrestrial construction using the highest-channel-count line
  system currently unlocked (C+L, ROADM, then Lite). The full quote includes
  digging, line system, amplifiers and any destination PoP/standard routers.
  On game 5.13+, quotes and nearest-land-route ranking use the native overland
  corridor length, including detours, rather than straight-line distance.
  Native route eligibility rejects missing corridors and closed borders.
  Older games retain direct-distance behaviour; existing links keep their saved lengths.
  Amplifiers use the game's current owned-fibre price and line-system multiplier,
  including Real optics. The full quote, cash, profit and network identity are
  checked again immediately before ordering. Automated orders use ordinary routes;
  manual straight-route and hollow-core selections are restored afterwards.
  Saved templates that install optics currently pause automatic link buying,
  because their additional batch charges are not supported by the reserve quote.
  Herder leaves the saved template unchanged and reports the blocker.
  Construction takes the game's
  normal lead time; optical channels are not installed automatically, so these
  routes still need lighting before carrying traffic.
- The **first startup check** scans existing owned PoPs for missing land links.
  With automation off it only reports gaps. Enabling automation repairs existing
  sites before new expansion or IX spending, and repeats the scan each second.
  A site needs the configured number of distinct land-fibre neighbours; links in either
  direction and links under construction count. Parallel links to one city count
  as one neighbour. The same topology-aware shortlist and duplicate checks apply.
  Unaffordable or blocked routes are revisited on later passes.
- Existing-site repair runs in bounded batches of up to five link orders and
  twenty underlinked site checks per tick. A scan continues across ticks before
  expansion and IX spending resume. Newly created endpoints join later scans,
  so a timer tick never recursively expands the whole network.
- While IX maintenance is enabled, it scans owned PoPs each second and
  updates up to **five IX sites per tick**, skipping completed or blocked sites
  immediately. A rotating cursor continues through the network across batches.
  New PoPs finish their nearby-link attempts before any IX purchases. It starts
  an owned IX where allowed, otherwise joins or upgrades the city's **main local
  Internet exchange** to the fastest single-port tier its current router supports.
  Extra exchanges are ignored, existing LAG counts are preserved, and no LAG
  members are added. The reserve, profitability requirement, and router port
  availability apply. Negotiated local IXs use their actual quote without haggling;
  unaffordable or temporarily blocked sites are reconsidered on the next scan.

Reserve, continent, connection target preferences are saved in browser local storage. A purchase
or quote failure stops auto-buy; review the game before enabling it again.
Puzzle and Architect modes are excluded. Automated actions use the game's quiet
operations helper to preserve your selected site, detail tab and confirmation,
then refresh and save after the view is restored. Automation waits while a game
dialog or manual link build is open.

Run the simulated game and UI checks with `node --test tests/series-of-tubes.test.js`.


### Cancel all transit

**Cancel all transit connections…** asks for explicit confirmation showing the
number of transit connections and warning that Internet reach may be lost. Cancel
the prompt to leave them unchanged. Confirming uses the game's normal transit
cancellation action for each connection, preserving your selected site and tab,
then refreshes and saves once. This manual button works with automation off and
is disabled when there are no transit connections or the game API is unavailable.
It does not cancel IX ports, PNIs, or fibre links. If a cancellation fails, the
batch stops and reports how many completed; review the game before retrying.


### Progressive router upgrades

Choose a model in the Routers row’s **Upgrade to** dropdown, then enable **Routers**.
The dropdown includes the game's full router catalogue, including Chonk 800 and
The Router at the End of the Universe. The initial target is Chonk 800. The model
selection is saved; automatic router purchases start off on reload and turn off
when a different network is loaded. This toggle works independently of the
PoP, land-link, resilience and IX toggles.

Herder upgrades one eligible PoP per second directly to the selected model,
replacing all routers at that site together. Sites with the fewest available
router ports are upgraded first, using the game's current port capacity minus
ports used, recalculated every tick. Ties use city ID; unavailable port counts
come last. Sites at **80% or higher forwarding utilisation** take priority over
non-congested sites, using the game's `R.nodeLoad / R.nodeCap` readings. Missing
or stale routing measurements do not trigger congestion priority. The selected
model remains the upgrade ceiling. Blocked sites are skipped so other eligible sites can progress. It uses the game's full replacement
quote, including router count and trade-in, and respects the cash reserve and
built-in profitability rule. Routers already at or above the selected forwarding
capacity are left alone, and port/line classes cannot be reduced. It skips
incompatible sites and the game's same-day replacement cooldown, and waits for
locked targets rather than buying intermediate models. Blocked sites are revisited.

When a site has **fewer than two free ports**, this same toggle adds one router.
With optics enabled, headroom also covers a currently usable optic's full port
requirement, which can exceed two ports. It keeps the site's current model,
respects the game's router limit, and uses the native full quote including extra
chassis/cage costs. Sites below target upgrade first when the replacement is
possible and affordable. A locked target, incompatible replacement, replacement
cooldown, or mixed model capabilities do not prevent current-model additions.
Unknown port counts do not trigger router additions.
This leaves headroom before ports are exhausted. At most one router purchase
or whole-site upgrade occurs per tick; reserve,
positive profit, manual-dialog and network-change checks apply to both.

Replacement uses the normal game action and preserves your open site and tab.
Single-router sites may briefly go offline during replacement; multi-router sites
use the game's normal rolling replacement behavior. A failed replacement stops
this toggle and reports the failure. Manual dialogs pause router purchases.


### Reading link progress

The responsive panel can use up to **900px** of horizontal space and shrinks to
fit smaller screens. All dropdowns live in their corresponding table row:
Budget reserve, PoP continent, link target and minimum-neighbour rule, router
model, and broadband transit mode. An emoji-labelled status board groups Budget, PoPs, Links,
Resilience, Routers, Broadband, Optics and Internet IX, with independent green/red emoji toggle
buttons and per-feature On/Off labels. Existing live status nodes and last-action messages are shown together.
Router and resilience waits identify the next action, price and available
spending balance (after the saved minimum), without showing reserve calculations, or the relevant cooldown, unlock, port or
router-limit blocker. Expansion and IX statuses explicitly say when they are
queued behind link or resilience work.

The panel shows monthly profit and whether its built-in spending guard is paused.
The land-link status identifies when automation is off, when the target is met,
and scan progress (owned PoPs checked and links ordered). Skips are counted
separately for existing pairs, sea routes, game restrictions and unavailable quotes.
Cash waits show the cheapest waiting route, its price and available spending balance. A separate **Last link order** line survives idle scans;
construction time is shown when available, and it reminds you that optical
channels still need to be installed before the dark fibre can carry traffic.


### Automatic broadband

**Broadband**, with its **Transit access** dropdown, has an independent toggle
and a **Direct / Indirect / YOLO** dropdown. Direct is the default; the selected
mode is saved, while automatic purchases start off on reload and stop when a
different network is loaded. Each tick scans owned PoPs without broadband and
processes every eligible site using the game's normal action and quote.
PoPs with direct local transit are checked first, ahead of indirect/YOLO-only
candidates. Every cycle runs this scan before optics and router spending, so
capacity repairs and long maintenance queues cannot starve broadband activation.
Profit and the full launch price are rechecked after every launch.

- **Direct:** requires a transit connection at that PoP.
- **Indirect:** also accepts a path through your network to an owned PoP with transit.
- **YOLO:** does not require transit or a network path.
- **Tier 1 override:** when the game's current `isTier1()` check succeeds,
  Direct and Indirect instead accept any owned PoP with a completed, usable link
  to another owned PoP. Transit is no longer required. Lit dark fibre, leased
  waves and fabric circuits count; unfinished, unlit, out-of-reach, fully reserved,
  self-loop and non-owned-peer links do not. Temporary outages are still ignored.
  The status names the Tier 1 rule. This is reevaluated each cycle; a historical
  victory flag alone does not enable it. YOLO retains its explicit unrestricted
  access rule. Full launch costs and positive cash/profit still apply.

These checks intentionally ignore temporary site, transit and link outages.
Indirect paths still require completed links with configured usable capacity:
unlit, unfinished, out-of-reach or fully reserved dark fibre does not count.
IX/PNI-only Internet reach does not satisfy the Direct/Indirect transit requirement.
The scan checks configured access, not current congestion or guaranteed service.

Broadband is an exception to the cash reserve in all modes, including YOLO. It
requires positive monthly profit, cash above $0, and enough cash for the game's
full launch price. It can spend below the reserve; other automated purchases
continue to preserve the reserve.
Existing broadband is preserved, manual game dialogs pause purchases, and unsupported
modes (Puzzle, Architect and hyperscaler) are skipped. The status shows eligible
and remaining sites, waits and launch failures. Cash waits identify the cheapest
launch, its required balance and exact shortfall, explicitly stating that the
reserve does not apply to broadband; profit
and unavailable-quote blockers are reported separately. A failed launch disables the toggle.


### IX peering setup

With Internet IX maintenance enabled, it also configures peering on each
purchased **main local Internet IX** port, including ports already present in a
loaded save. It enables the route server once for open members, then requests
all further sessions currently permitted by the game's peering rules. Selective
peers are revisited on later scans as traffic and eligibility change. It never
orders a PNI or requests sessions forbidden by the game.

This free setup can run even when the reserve prevents buying a faster port;
positive profit is still required. Up to five IX sites are updated per tick,
preserving your selected site and tab. The IX peering readout shows the last
configured exchange and its established-session count. Extra IXs are excluded.
Owned exchanges are left alone because the game automatically establishes their
qualifying member sessions. A failed setup pauses site automation and reports it.


### Dark-fibre optics monitor

**Optics** independently monitors owned and
leased dark fibre. It excludes leased waves and fabric circuits. The toggle
starts off after reload and disables itself when a different network is loaded.
While this monitor is enabled, existing-link capacity work takes priority over
new links, new PoPs, resilience and IX spending. Broadband has an independent
priority scan and is not blocked by the optics queue. Unlit links
(once construction is complete) and links above **65%** utilisation hold
expansion, even while waiting for funds, endpoint ports or reach upgrades. Completed dark/unlit fibres are lit first, ahead of congestion
repairs and routine upgrades on already-lit links. Missing channel arrays and
links whose installed optics cannot currently reach are also recognised as dark.
An initial optic does not require a traffic measurement. The preferred unlocked
module is installed as soon as it can operate, even at a reduced rate, before
further regeneration toward full speed. If it cannot be installed now, buy the
fastest affordable compatible optic to restore service using current hardware.
If none can operate yet, prepare the reach or line system needed to light it.
Working links retain the spare-only/maximum-regeneration purchase rule for smaller modules. Status reports explicitly
identify previously dark fibres being lit and count outstanding dark links.
If a completed dark link is blocked by funds, ports or prerequisites, other
optical upgrades wait too. Routes still under construction allow repairs on
already-lit links while construction completes.
Router maintenance still runs first so it can free endpoint ports. After an
optical action, expansion waits until the next cycle's capacity check. Healthy
lower-speed links waiting for optional hardware upgrades do not block forever.

New link building is limited to **one order per cycle** with this monitor enabled.
Links still under construction do not block other automation; the Optics row
shows their remaining game days separately. Once a route completes, its first
optic takes priority before further expansion. The Links and PoPs
statuses explicitly show the capacity queue. Disabling the optics monitor
bypasses this gate and restores the normal link batches. A failed optical action
leaves feature switches enabled, delays retries for that link by 30 seconds,
and continues checking other links. Expansion still waits for capacity repairs.
The last issue stays visible with the link, attempted action and failure details.

It makes at most one hardware change per tick using normal game actions,
preserving your selected site/tab. Positive profit is required; optic purchases
and regeneration preserve the cash reserve. Removed optics go into spares.

- Prioritise safe removal of slower optics, aiming for fewer active channels.
  A replacement is installed before removing old channels if existing capacity
  cannot safely carry the load without them.
- Target the **fastest currently unlocked optic**, using the game's native
  availability check, including customer level, charter exemptions and approved
  demos. This is **3.2T at full rate when unlocked**; before then it can be 1.6T,
  800G or 400G. Recheck availability each scan so new unlocks automatically become
  the target. Prepare an unlocked line system and enough terrestrial regeneration
  for the target's full rate. On working links, router-class or price blockers do not justify buying
  below that unlocked target. Completed unlit links instead buy an affordable,
  unlocked optic that fits their current routers, free ports, line system and
  reach, then upgrade later. Reserve and positive-profit requirements still apply.
  The status identifies the available target and the
  game's installation blocker; completely locked optics cause no spending.
- Compatible smaller modules **from spares** may be reused before regeneration
  is finished, including while waiting for routers compatible with the unlocked target.
  Reusing spares does not prevent subsequent reach upgrades. The native quote
  can still charge for regeneration hardware even when the module is a spare.
- On working links, buy a module below the unlocked target only when the target's full rate is physically unreachable
  even with maximum supported regeneration, and terrestrial regeneration is
  already at that maximum. Then choose the best achievable rate, breaking ties
  by fewer line-system upgrades and lower price. Subsea links have no supported
  regeneration additions, so their current reach setup determines this exception.
  The full regeneration quote includes extra hardware for all installed channels.
- Subsea links cannot receive regeneration sites in the game, so use the fastest
  attainable rate with their existing reach upgrades instead.
- Above **65%** utilisation, add another fastest compatible optic if funds,
  channel slots and router ports permit. Unlit completed links get an initial optic.
- Below **50%**, remove excess channels only if the remaining capacity stays
  at or below **65%** utilisation. Slower channels may also be removed first at
  higher utilisation when that same headroom check passes. Keep at least one
  working optic and protect wholesale commitments.

The monitor leaves optics unchanged during construction, outages, equipment
failures, degraded service or an in-progress routing calculation. It requires a
valid traffic measurement before pruning. It upgrades unlocked line systems when
needed for faster optics or more channel slots. Line-system upgrades cause one
game day of equipment downtime; further changes wait for recovery. When slots
are full and no further unlocked system upgrade is available, it lights another
fibre pair on owned ROADM/C+L fibre up to the game's limit. Full hardware quotes,
including pair amplifiers and multi-pair C+L upgrades, must leave the cash reserve.
Leased dark fibre cannot gain pairs. It does not upgrade endpoint routers or
subsea reach hardware; blocked requirements appear in its status. Router upgrades can be enabled separately. The last successful
optical change remains visible alongside the last issue. Line-system upgrades
booked for a future maintenance day count as successful orders; Herder waits
for that maintenance to complete before making further changes to the link.
