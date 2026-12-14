/**
 * The "Fear Checks" journal of the journal compendium: how the module works and how to give
 * characters bonuses or penalties on Fear checks. Describes the module only, no rules texts (those come from the
 * core rules). Plain data without Foundry globals, compiled into the pack by build/packs.ts.
 */
import { PACKS } from './constants.ts';
import { FEAR_DOCS_JOURNAL, FEAR_IDS } from './content.ts';

export const FEAR_DOCS_IDS = {
    journal: FEAR_DOCS_JOURNAL,
    overview: 'fearChecksPage01',
    rolling: 'fearChecksPage02',
    failure: 'fearChecksPage03',
    modifiers: 'fearChecksPage04',
} as const;

/** The journal's uuid (links between its pages). */
const fearDocsUuid = (moduleId: string) => `Compendium.${moduleId}.${PACKS.journals}.JournalEntry.${FEAR_DOCS_IDS.journal}`;

function pages(moduleId: string): { id: string; name: string; content: string }[] {
    const uuid = (pack: string, type: string, id: string, text: string) => `@UUID[Compendium.${moduleId}.${pack}.${type}.${id}]{${text}}`;
    const fearCheck = uuid(PACKS.items, 'Item', FEAR_IDS.item, 'Fear Check');
    const nausea = uuid(PACKS.macros, 'Macro', FEAR_IDS.nausea, 'Fear: Nausea');
    const terror = uuid(PACKS.macros, 'Macro', FEAR_IDS.terror, 'Fear: Terror');
    const request = uuid(PACKS.macros, 'Macro', FEAR_IDS.request, 'Fear: Call for Fear Check');
    const page = (id: string, text: string) => `@UUID[${fearDocsUuid(moduleId)}.JournalEntryPage.${id}]{${text}}`;

    return [
        {
            id: FEAR_DOCS_IDS.overview,
            name: 'Overview',
            content: `
<p>SWADE Fear Checks rolls Fear checks, calls for them from a creature's Fear ability and resolves a failed check.
The core rules' Fear rules apply; the module only does the bookkeeping. Everything on these pages can be switched off
under <em>Configure Settings › SWADE Fear Checks › Fear checks</em>; that also removes the Fear Checks and the
actions the module added to actors.</p>
<h2>What comes with it</h2>
<ul>
<li>The action ${fearCheck}: one Spirit roll per Fear penalty of the source. See ${page(FEAR_DOCS_IDS.rolling, 'Rolling a Fear Check')}.</li>
<li>A call for Fear checks on the Fear abilities of creatures, posted to chat for the players.</li>
<li>The macros ${nausea} and ${terror}, which apply the result of a failed check. See ${page(FEAR_DOCS_IDS.failure, 'After a Failure')}.</li>
<li>Bonuses and penalties: Fear Edges and Hindrances are recognised, and Active Effects can be marked for Fear checks.
See ${page(FEAR_DOCS_IDS.modifiers, 'Bonuses and Penalties')}.</li>
</ul>
<h2>Settings</h2>
<table><tbody>
<tr><th>Fear checks</th><td>Switches the whole feature on or off.</td></tr>
<tr><th>Add the Fear Check to new actors</th><td>Which actors carry the Fear Check action: none, player characters,
player characters and Wild Card NPCs, or everyone. It is added and removed automatically; a Fear Check added by hand stays.</td></tr>
<tr><th>Fear Table</th><td>The table rolled on after a failed check. <em>Automatic</em> takes the one of the active
core rules module (Pathfinder for Savage Worlds before SWADE); any other table must be chosen here. Without a table the
module rolls d20 itself, applies the result and names it in chat.</td></tr>
<tr><th>Apply the results of a custom Fear Table</th><td>For a chosen table that is not a core rules one: apply its
results (recognised by row, see ${page(FEAR_DOCS_IDS.failure, 'After a Failure')}) or only show them.</td></tr>
<tr><th>Follow-up rolls</th><td>Rolls a result calls for (the distance fled when Panicked, the Vigor roll and the
rounds until death of a Heart Attack): <em>Automatic</em> rolls them one after another on the same card;
<em>Manual</em> gives each a card of its own with a button.</td></tr>
</tbody></table>`,
        },
        {
            id: FEAR_DOCS_IDS.rolling,
            name: 'Rolling a Fear Check',
            content: `
<h2>From the character sheet</h2>
<p>The ${fearCheck} action is a favourite of the character. Use it and choose the Fear penalty of the source (none,
−1 … −6). The roll goes through the system's roll dialog or through Better Rolls 2; bonuses and penalties for Fear
checks are already checked there.</p>
<h2>When a creature calls for it</h2>
<p>A creature's Fear ability gets the action <em>Call for Fear Check</em> with the creature's penalty. Run it (from
the creature's sheet or its token) and a card appears in chat. Each player selects their tokens (or none for their
own character) and clicks the card's button: every selected character rolls its Fear check at that penalty.
Characters immune to Fear (such as Fearless) are skipped. The macro ${request} does the same without a creature and
asks for the penalty.</p>`,
        },
        {
            id: FEAR_DOCS_IDS.failure,
            name: 'After a Failure',
            content: `
<p>Every Fear check card gets the buttons <em>Fear: Nausea</em> and <em>Fear: Terror</em> (with Better Rolls 2, the
Fear Check's actions <em>Failure: Nausea</em> and <em>Failure: Terror</em>). Click the one the source calls for. The
same is done by the macros ${nausea} and ${terror}, for example from the hotbar.</p>
<p>The module remembers the penalty and a Critical Failure of the character's last Fear check; without one it asks
for them. It then applies the consequences: statuses, Fatigue and, where the rules call for it, a roll on the Fear
Table, whose result is applied too. Results it cannot apply are named in chat so the GM can apply them by hand.
Characters immune to Fear are not affected.</p>
<h2>The Fear Table</h2>
<ul>
<li><em>No table</em> (none chosen and no core rules module active): the module rolls d20 itself on the rows of the
core rules, applies the result and lists in chat what it applied.</li>
<li><em>The table of a core rules module</em>: the table's card shows the result, which is applied.</li>
<li><em>A custom table</em> (chosen in the settings): the table's card shows the result. It is applied only if the
setting <em>Apply the results of a custom Fear Table</em> is on.</li>
</ul>
<p>Results are recognised by their row, not by their text. To be applied, a custom table needs exactly 10 rows with
consecutive ranges in the order of the core rules: Adrenaline Surge, Distracted, Vulnerable, Shaken, The Mark of
Fear, Frightened, Panicked, Minor Phobia, Major Phobia, Heart Attack. Rolls below the first or above the last range
count as the first or last row. Adrenaline Surge takes its name from the text before the first colon. Phobias use
the Phobia Hindrance (SWID <code>phobia</code>) of the table's module, the world or the core rules.</p>`,
        },
        {
            id: FEAR_DOCS_IDS.modifiers,
            name: 'Bonuses and Penalties',
            content: `
<h2>Edges, Hindrances and abilities</h2>
<p>These are recognised by their SWID and applied to Fear checks (and, where the rules say so, to the Fear Table)
without anything else to do: <em>Brave</em>, <em>Timid</em> and <em>Fearless</em>.</p>
<h2>Active Effects</h2>
<p>For anything else that changes Fear checks (a spell, an item, a haunted place, the allies around a paladin's
<em>Aura of Courage</em>), any Active Effect can count for Fear checks only:</p>
<ol>
<li>Create an effect on the character, an item or an Edge, or edit an existing one. For a place, give a scene region
the behavior <em>Apply Active Effect</em> with that effect: characters get it while their token is inside.</li>
<li>On the <em>Changes</em> tab, add the key <code>system.attributes.spirit.die.modifier</code> with the type
<em>Add</em> and the bonus or penalty as value (e.g. <code>2</code> or <code>-1</code>).</li>
<li>On the <em>Details</em> tab, tick <strong>Fear checks only</strong>. Also tick <em>Conditional Effect</em>: if
the module is switched off, the system then offers the modifier unchecked on Spirit rolls instead of adding it to all
of them.</li>
</ol>
<p>An effect marked <em>Fear checks only</em> adds its Spirit modifiers to Fear checks, already checked in the roll
dialog and on Better Rolls 2's card, and is left out of every other Spirit roll. Its other changes work as usual.
The roll lists it under the effect's name, so name it after its source (e.g. the place).</p>`,
        },
    ];
}

/** The "Fear Checks" journal entry of the journal compendium. */
export function fearJournal(moduleId: string) {
    const { journal } = FEAR_DOCS_IDS;
    return {
        _id: journal,
        _key: `!journal!${journal}`,
        name: 'Fear Checks',
        folder: null,
        sort: 0,
        ownership: { default: 0 },
        flags: {},
        pages: pages(moduleId).map(({ id, name, content }, index) => ({
            _id: id,
            _key: `!journal.pages!${journal}.${id}`,
            name,
            type: 'text',
            title: { show: true, level: 1 },
            text: { format: 1, content: content.trim() },
            sort: (index + 1) * 100,
            ownership: { default: -1 },
            flags: {},
        })),
    };
}
