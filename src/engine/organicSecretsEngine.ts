import type { Character } from '../types/world';

export interface OrganicSecretInput {
  role: string;
  traits: string[];
  aiArchetype?: string;
  isHighNoble?: boolean;
  realmName?: string;
  burgName?: string;
  localGood?: string;
  mineCommodity?: string;
  religionName?: string;
  clergyTitle?: string;
  spouseName?: string;
  rivalName?: string;
  loverName?: string;
  isCoastal?: boolean;
  usedSecrets?: Set<string>;
  prngNext: () => number;
}

export interface OrganicHookInput {
  holderName: string;
  holderRole?: string;
  targetName: string;
  targetRole?: string;
  targetTraits?: string[];
  burgName?: string;
  localGood?: string;
  mineCommodity?: string;
  prngNext: () => number;
}

function pick<T>(arr: readonly T[], next: () => number): T {
  return arr[Math.floor(next() * arr.length) % arr.length];
}

/**
 * Generates contextual, non-cliché personal secrets rooted in character traits,
 * court office, home settlement, local trade goods, mines, and relationships.
 */
export function generateOrganicCharacterSecret(input: OrganicSecretInput): string {
  const {
    role,
    traits,
    isHighNoble,
    realmName = 'the realm',
    burgName = 'the capital',
    localGood = 'grain',
    mineCommodity,
    religionName = 'the High Faith',
    clergyTitle = 'Prelate',
    spouseName,
    rivalName,
    loverName,
    isCoastal = false,
    usedSecrets,
    prngNext,
  } = input;

  const has = (...t: string[]) => t.some((x) => traits.includes(x));
  const pool: string[] = [];
  const goodLower = localGood.toLowerCase();
  const mineLower = mineCommodity?.toLowerCase();

  // Relationship-rooted secrets
  if (loverName) {
    pool.push(
      `Maintains a ciphered correspondence and nocturnal trysts with ${loverName} behind locked postern gates in ${burgName}`,
      `Paid off a ferryman in ${burgName} to keep silent about ${loverName}'s midnight visits to the ward`
    );
  } else if (has('Lustful') && !has('Chaste')) {
    pool.push(
      spouseName
        ? `Rented a quiet guildhouse loft above the ${burgName} ropewalk away from ${spouseName}'s household`
        : `Supports a secret second household in the lower docks of ${burgName} under an assumed surname`,
      `Was recognized slipping out of a masked winter revelry inside ${burgName}'s merchant quarter`
    );
  }

  // Office & guild-ledger corruption rooted in real commodities / mines
  if (
    has('Greedy', 'Deceitful', 'Arbitrary') ||
    role === 'Steward' ||
    role === 'Lord Mayor' ||
    role === 'Merchant Guildmaster' ||
    role === 'Portmaster'
  ) {
    if (mineLower) {
      pool.push(
        `Conceals an unregistered seam of ${mineLower} near ${burgName}, skimming crown royalties before assay`,
        `Switches low-weight scales at the ${burgName} ${mineLower} weighhouse to pocket a silent tenth`
      );
    } else {
      pool.push(
        `Runs unsealed barges of untaxed ${goodLower} past the ${burgName} customs chain during moonless tides`,
        `Keeps two tally-books for ${burgName}'s ${goodLower} tithes, crediting half to an untraceable syndicate`
      );
    }
  }

  // Faith, heresy & sacred hypocrisy
  if (has('Cynical') || role === 'Court Chaplain' || role === 'High Inquisitor') {
    if (!has('Zealous')) {
      pool.push(
        `Finances an outlawed philosophical circle in ${burgName} that questions the orthodox canon of ${religionName}`,
        `Quietly sold an ancestral relic belonging to ${burgName}'s shrine to cover personal debts`,
        `Secretly consults hedge-stargazers and banned almanacs despite swearing orthodoxy before the ${clergyTitle}`
      );
    }
  }
  if (has('Zealous', 'Sadistic') && !has('Compassionate')) {
    pool.push(
      `Ordered a dissenting scribe vanished into the oubliette below ${burgName} without formal ecclesiastical trial`,
      `Had a rival ${clergyTitle}'s tithe-barn torched and blamed wandering heretics`
    );
  }

  // Martial, espionage & political disloyalty
  if (
    has('Deceitful', 'Ambitious', 'Vengeful', 'Paranoid') ||
    role === 'Spymaster' ||
    role === 'Marshal' ||
    isHighNoble
  ) {
    if (rivalName) {
      pool.push(
        `Dispatched false frontier scouting tallies to leave ${rivalName}'s levies exposed along the marches`,
        `Paid a dismissed clerk to copy ${rivalName}'s seal matrix in soft wax before returning the original`
      );
    }
    pool.push(
      `Carries quiet safe-conduct letters from a rival court outside ${realmName}, sealed beneath wax`,
      `Bribed a gate-sergeant of ${burgName} to leave the northern sally-port unbarred during border maneuvers`,
      `Quietly bought up defaulted mortgages across three border villages to coerce freeholders`,
      `Passes garrison grain-wagon schedules to a disguised salt-merchant riding south from ${burgName}`,
      `Keeps a second signet ring hidden inside a reliquary chest to countersign debts under an alias`,
      `Secretly funded a band of river-raiders harassing merchant barges outside ${realmName}'s toll reach`
    );
  }

  // Cupbearer, Physician, Antiquarian organic secrets
  if (role === 'Royal Cupbearer' || role === 'Court Physician') {
    pool.push(
      `Sells private notes on the sovereign's evening humors and sleeping draughts to curious envoys in ${burgName}`,
      `Quietly replaced imported ${goodLower} stores in the cellar ledger while pocketing the price difference`,
      `Withheld a potent fever tincture during a winter illness to observe how the court reacted`,
      `Copies private marginalia from the royal apothecary book for a foreign monastery agent`
    );
  }

  // Lineage / Bastardy / Forged Charter
  if (isHighNoble && !has('Honest', 'Just')) {
    pool.push(
      `Harbors doubts over a forged grand-parental marriage charter locked inside the ${burgName} muniment chest`,
      `Conceals an illegitimate half-sibling living quietly as a clerk in ${burgName}`,
      `Altered a parish baptismal leaf in ${burgName} to shave two years off a disputed inheritance claim`,
      `Quietly pays a dowager nurse in ${realmName} to keep silent about a switched cradle rumor`
    );
  }

  // Maritime & Shipyard Corruption (coastal hubs or naval officers only)
  if (isCoastal || role === 'Portmaster' || role === 'Grand Admiral') {
    pool.push(
      `Skimmed seasoned oak and bronze nails meant for ${burgName}'s harbor shipyard into a private manor estate`,
      `Sold tide-charts and beacon schedules of ${realmName}'s coast to a foreign admiral across the strait`,
      `Conceals a ruined gamble on three uninsured merchant cogs lost off ${realmName}'s coast`,
      `Accepted kickbacks to certify worm-eaten masts on vessels sailing under ${realmName}'s royal convoy seal`,
      `Quietly leased a royal mooring chain at ${burgName} to contraband smacks during moonless tides`,
      `Misreported storm-salvage bullion recovered from a wrecked carrack outside ${burgName}'s breakwater`,
      `Pockets pilotage fees from foreign galleys bypassing the Crown harbor register after curfew`,
      `Funded a silent share in a privateer sloop preying on coastal grain barges flying neutral flags`,
      `Suppressed a hydrographer's warning of shifting shoals to protect a rival merchant syndicate's berth`,
      `Replaced imported tar and hemp cordage at the dockyard with watered pitch billed at full Crown rate`,
      `Hid a shipwrecked foreign envoy in a bonded sail-loft beneath ${burgName}'s customs pier`,
      `Sold confiscated admiralty sounding-leads and harbor lantern oil to coastal smugglers`,
      `Stamped forged quarantine bills of health so a spice-carrack could unload before inspection`,
      `Diverted ropewalk flax shipments bound for the royal fleet into a private merchant warehouse`,
      `Kept a retired wrecker captain on retainer to lure rival grain barges onto winter reefs`
    );
  }
  // Civic & Public-Works Corruption
  if (isHighNoble || role === 'Steward' || role === 'Lord Mayor' || role === 'Merchant Guildmaster' || has('Greedy', 'Deceitful')) {
    pool.push(
      `Accepted hush-silver from a stone contractor to substitute crumbly mortar inside ${burgName}'s public works`,
      `Diverted custom-house ${goodLower} duties through an unchartered river jetty below ${burgName}`,
      `Quietly speculated against the royal silver mint before a coinage debasement rumor reached the market`,
      `Maintains a ghost payroll of forty phantom masons drawing weekly wages from ${burgName}'s treasury`,
      `Fronted capital to a grain-factor who quietly bought up harvest surpluses before winter shortages hit`,
      `Backdated a guild monopoly charter in ${burgName} after receiving an unmarked chest of florins`,
      `Collected bridge-repair tolls for six years without replacing a single rotted piling across the crossing`,
      `Manipulated assay weights inside ${burgName}'s weighing hall to shave pennies off every pack-train`,
      `Leased forfeited orphan estates to kinsmen at a tenth of their assessed tithe value`,
      `Sold exempt tax tallies to wealthy burghers before the annual hearth-census reached ${burgName}`,
      `Authorized demolition of a civic cistern to sell cut ashlar stone to private town-house builders`,
      `Quietly pocketed charitable poor-box endowments left by plague widows to ${burgName}'s aldermen`,
      `Issued duplicate market stall leases in ${burgName}'s main square and blamed the clerks for the feud`
    );
  }
  if (has('Vengeful', 'Sadistic', 'Deceitful') || role === 'Spymaster') {
    pool.push(
      `Tested slow-acting hemlock infusions on stray hounds inside ${burgName}'s cellars before a coming banquet`,
      `Maintains a ciphered ledger tracking the debts and nocturnal vices of three privy councilors in ${realmName}`,
      `Paid an itinerant scribe to plant forged sedition pamphlets inside a rival's baggage train`,
      `Directs a cellar-keeper in ${burgName} who intercepts and steams open private noble correspondence`,
      `Keeps a hired bravo on retainer in ${burgName} to intimidate hostile witnesses before circuit assizes`,
      `Traded confidential council minutes for silence over an old duel outside ${realmName}'s sanctuary walls`,
      `Suborned a confessor's novice to relay whispered court anxieties to a private town-house`,
      `Conceals a stash of blank letters bearing an impression lifted from a dead chancellor's signet`
    );
  }

  // Quiet general fallbacks (grounded, varied, never cliché)
  if (pool.length === 0) {
    pool.push(
      `Owes substantial quiet silver debts to a syndicate of ${burgName} wool-factors`,
      `Burned an embarrassing wartime dispatch from ${realmName}'s frontier before the council convened`,
      `Helped a fugitive kinsman slip aboard a ${goodLower}-hauling cog bound out of ${burgName}`,
      `Secretly mortgaged a hereditary meadow near ${burgName} without informing the liege chancery`,
      `Gambled away an ancestral silver reliquary in a back-room dice game during the autumn fair`,
      `Sheltered a disgraced scholar whose treatise mocked the senior clergy of ${realmName}`,
      `Quietly broke a solemn betrothal oath sworn in youth to avoid a ruinous dowry dispute`,
      `Conceals a private correspondence defending the customs privileges of a rival border town`
    );
  }

  const freshPool = usedSecrets ? pool.filter((s) => !usedSecrets.has(s)) : pool;
  const chosen = pick(freshPool.length > 0 ? freshPool : pool, prngNext);
  usedSecrets?.add(chosen);
  return chosen;
}

/**
 * Generates contextual hook/blackmail reasons anchored in local settlements,
 * offices, and character personalities.
 */
export function generateOrganicHookReason(input: OrganicHookInput): string {
  const {
    targetName,
    targetRole = 'noble',
    targetTraits = [],
    burgName = 'the capital',
    localGood = 'timber',
    mineCommodity,
    prngNext,
  } = input;

  const has = (...t: string[]) => t.some((x) => targetTraits.includes(x));
  const pool: string[] = [];

  if (mineCommodity) {
    pool.push(
      `Holds stamped weigh-bills proving ${targetName} under-reported ${mineCommodity.toLowerCase()} yields out of ${burgName}`,
      `Knows which unchartered quarry gang in ${burgName} answers quietly to ${targetName}`
    );
  }

  if (has('Greedy', 'Arbitrary') || targetRole === 'Steward' || targetRole === 'Lord Mayor') {
    pool.push(
      `Possesses double-entry ${localGood.toLowerCase()} customs tallies from ${burgName} that do not square with the Crown Ledger`,
      `Covered ${targetName}'s urgent bullion shortfall when ${burgName} merchants threatened foreclosure`
    );
  }

  if (has('Lustful') && !has('Chaste')) {
    pool.push(
      `Intercepted unsealed love verses addressed in ${targetName}'s hand inside ${burgName}`
    );
  }

  pool.push(
    `Rescued a compromised courier carrying ${targetName}'s private signet letters near ${burgName}`,
    `Commands silent loyalty from two garrison watchmen who guard ${targetName}'s private gatehouse`,
    `Knows the true buyer behind ${targetName}'s mortgaged river tolls outside ${burgName}`,
    `Quietly blocked an inquiry into missing ${localGood.toLowerCase()} requisitions signed by ${targetName}`
  );

  return pick(pool, prngNext);
}

export function isCharacterPregnant(
  char?: (Partial<Pick<Character, 'v17Traits' | 'personalityTraits' | 'physicalHealthTraits' | 'monthsPregnant'>> & {
    traits?: string[];
  }) | null
): boolean {
  if (!char) return false;
  if (typeof char.monthsPregnant === 'number' && char.monthsPregnant >= 0) return true;
  if (char.physicalHealthTraits?.some((t) => t.toLowerCase() === 'pregnant')) return true;
  if (char.v17Traits?.some((t) => t.toLowerCase() === 'pregnant')) return true;
  if (char.personalityTraits?.some((t) => t.toLowerCase() === 'pregnant')) return true;
  if (char.traits?.some((t) => t.toLowerCase() === 'pregnant')) return true;
  return false;
}
