# Game Herder

Local Tampermonkey userscripts for browser games. Each script is installed separately.

| Game | Userscript | What it does |
| --- | --- | --- |
| [Series of Tubes](https://seriesoftub.es/) | [series-of-tubes.user.js](series-of-tubes.user.js) | Read cash, quote PoPs, and optionally buy new PoPs while keeping a cash reserve. |

## Series of Tubes

1. In Tampermonkey, create a new userscript, replace its contents with
   `series-of-tubes.user.js`, and save. Reload the main game page.
2. Start or load your network and open **Game Herder** in the bottom-left corner.
3. Enter a city name or code (e.g. Brisbane or BNE). Pick a suggestion if two
   cities share a name. **Refresh** rereads the current network on demand.

The quote is the up-front amount shown by the game for a normal build, including
configured standard routers. It doesn't include the monthly bill or a prerequisite
licence. Puzzle/Architect budgets use different pricing, so only cash and ownership
are shown there. The script reads the published game's live page bindings (checked
against 5.11.0); it cannot quote if a later version removes them. It uses the game's normal build action when you enable automatic purchases, including
its standard router configuration and normal save behavior.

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
- Check **Automatically buy, connect and maintain PoPs** to enable purchases; uncheck it to stop.
  It starts off on each page load and turns off when a different network is loaded.
- Every second, Herder considers the first eligible unowned city in the game's
  default **Room to grow** order: most potential eyeballs, then city name.
  It waits until that city's full startup cost plus your reserve is available,
  rather than buying a cheaper city further down the list. At most one PoP is
  selected by this ranking per check, even with the panel collapsed. Fibre builds
  may create up to the configured target number of additional destination PoPs.
- Off-map cities and cities requiring a China licence you don't own are skipped.
  After buying a PoP and its configured standard routers, Herder attempts a
  generator and a second metro site, then the nearby-link cycle, then IXs. Cash reserve and
  profitability are checked again before each purchase, using updated financials.
  Only affordable upgrades are installed; skipped generators and second sites
  are not retried later.
  The game's rules exclude IX founding at sites with an existing exchange and
  at China sites. Broadband, transit, and licences still need to be arranged separately.
- For each newly selected PoP, Herder shortlists the nearest buildable cities
  by the game's geographic distance, then orders missing land dark-fibre routes
  toward the configured target. The shortlist contains at least five candidates,
  expanding to the target size for settings above five. It skips sea routes, routes the game
  forbids, and already linked pairs. It never searches beyond that shortlist to fill
  the quota. Destination PoPs are bought if needed, including standard routers,
  and get the same generator/second-site/IX attempts without recursive expansion.
  The continent filter applies to the primary PoP, not these nearby destinations.
- Fibre is owned terrestrial construction using the highest-channel-count line
  system currently unlocked (C+L, ROADM, then Lite). The full quote includes
  digging, line system, amplifiers and any destination PoP/standard routers.
  Cash and profit are rechecked for each order. Construction takes the game's
  normal lead time; optical channels are not installed automatically, so these
  routes still need lighting before carrying traffic.
- The **first startup check** scans existing owned PoPs for missing land links.
  With automation off it only reports gaps. Enabling automation repairs existing
  sites before new expansion or IX spending, and repeats the scan each second.
  A site needs the configured number of distinct land-fibre neighbours; links in either
  direction and links under construction count. Parallel links to one city count
  as one neighbour. The same nearest-city shortlist and duplicate checks apply.
  Unaffordable or blocked routes are revisited on later passes.
- Existing-site repair runs in bounded batches of up to five link orders and
  twenty underlinked site checks per tick. A scan continues across ticks before
  expansion and IX spending resume. Newly created endpoints join later scans,
  so a timer tick never recursively expands the whole network.
- While automation is enabled, IX maintenance scans owned PoPs each second and
  makes up to **five IX purchases per tick**, skipping completed or blocked sites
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

Choose a model in **Automatically upgrade routers to**, then tick its checkbox.
The dropdown includes the game's full router catalogue, including Chonk 800 and
The Router at the End of the Universe. The initial target is Chonk 800. The model
selection is saved; automatic router purchases start off on reload and turn off
when a different network is loaded. This checkbox works independently of the
PoP/link/IX automation checkbox.

Herder upgrades one eligible PoP per second directly to the selected model,
replacing all routers at that site together. It uses the game's full replacement
quote, including router count and trade-in, and respects the cash reserve and
built-in profitability rule. Routers already at or above the selected forwarding
capacity are left alone, and port/line classes cannot be reduced. It skips
incompatible sites and the game's same-day replacement cooldown, and waits for
locked targets rather than buying intermediate models. Blocked sites are revisited.

Replacement uses the normal game action and preserves your open site and tab.
Single-router sites may briefly go offline during replacement; multi-router sites
use the game's normal rolling replacement behavior. A failed replacement stops
this checkbox and reports the failure. Manual dialogs pause router purchases.


### Reading link progress

The panel shows monthly profit and whether its built-in spending guard is paused.
The land-link status identifies when automation is off, when the target is met,
and scan progress (owned PoPs checked and links ordered). Skips are counted
separately for existing pairs, sea routes, game restrictions and unavailable quotes.
Cash waits show the cheapest waiting route and its full required cash balance,
including your reserve. A separate **Last link order** line survives idle scans;
construction time is shown when available, and it reminds you that optical
channels still need to be installed before the dark fibre can carry traffic.


### Automatic broadband

**Automatically enable broadband — transit access** has an independent checkbox
and a **Direct / Indirect / YOLO** dropdown. Direct is the default; the selected
mode is saved, while automatic purchases start off on reload and stop when a
different network is loaded. Each tick scans owned PoPs without broadband and
launches at most one eligible site using the game's normal action and quote.

- **Direct:** requires a transit connection at that PoP.
- **Indirect:** also accepts a path through your network to an owned PoP with transit.
- **YOLO:** does not require transit or a network path.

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
and unavailable-quote blockers are reported separately. A failed launch disables the checkbox.
