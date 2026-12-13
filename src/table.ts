import { MODULE_ID } from './constants.ts';
import { activeSources, KNOWN_SOURCES } from './rules.ts';

/**
 * Which Fear Table is rolled on. The world setting `fearTable` names one (a choice of all tables called "Fear…"
 * in the world and in the compendiums of active modules, filled in at ready); empty means automatic: the table of an
 * active core rules module (Pathfinder for Savage Worlds, then SWADE; a Pathfinder world usually has both). Any other
 * table must be chosen in the setting. Without a table the module rolls itself (src/resolve.ts, FEAR_ROWS).
 * With the table comes the Phobia Hindrance for its results (from the same module, by SWID).
 */

export function registerFearTableSetting() {
    game.settings.register(MODULE_ID, 'fearTable', {
        name: 'FEARCHECKS.Settings.Table.Name',
        hint: 'FEARCHECKS.Settings.Table.Hint',
        scope: 'world',
        config: true,
        type: String,
        default: '',
        // Filled in at ready (see updateFearTableChoices); the settings form reads them when it opens.
        choices: { '': 'FEARCHECKS.Settings.Table.Auto' },
    });
    game.settings.register(MODULE_ID, 'customTableEffects', {
        name: 'FEARCHECKS.Settings.CustomTableEffects.Name',
        hint: 'FEARCHECKS.Settings.CustomTableEffects.Hint',
        scope: 'world',
        config: true,
        type: Boolean,
        default: false,
    });
}

const FEAR_ANY = /fear/i;

/** All tables named like "Fear…" in the world and in the compendiums of active modules, for the setting. */
export async function updateFearTableChoices() {
    const setting = game.settings.settings.get(`${MODULE_ID}.fearTable`);
    if (!setting) return;
    const choices: Record<string, string> = { '': game.i18n.localize('FEARCHECKS.Settings.Table.Auto') };
    for (const table of game.tables ?? []) if (FEAR_ANY.test(table.name)) choices[table.uuid] = table.name;
    for (const pack of game.packs ?? []) {
        if (pack.documentName !== 'RollTable') continue;
        const index = await pack.getIndex();
        for (const entry of index) if (FEAR_ANY.test(entry.name)) choices[entry.uuid] = `${entry.name} (${pack.title})`;
    }
    const current = game.settings.get(MODULE_ID, 'fearTable');
    if (current && !choices[current]) choices[current] = current;
    setting.choices = choices;
}

/** The Fear Table of a core rules module (laid out like the rules, so its results are applied). */
export const isStandardTable = (table: any) => KNOWN_SOURCES.some((s) => s.table === table?.uuid);

/** Whether the results of a table chosen in the setting (not a core rules one) are applied (by row, see resolve.ts). */
export const customTableEffects = () => game.settings.get(MODULE_ID, 'customTableEffects') === true;

/** The module a compendium document comes from ("Compendium.<package>.<pack>…"), null for world documents. */
function packageOf(uuid: string): string | null {
    const match = /^Compendium\.([^.]+)\./.exec(uuid);
    if (!match) return null;
    return game.packs.get(uuid.split('.').slice(1, 3).join('.'))?.metadata?.packageName ?? match[1];
}

/** The Fear Table to roll on: the one chosen in the setting, else that of an active core rules module, else null. */
export async function fearTable(): Promise<any> {
    const configured = game.settings.get(MODULE_ID, 'fearTable');
    if (configured) {
        const table = await fromUuid(configured).catch(() => null);
        if (table?.documentName === 'RollTable') return table;
        ui.notifications.warn('FEARCHECKS.TableMissing', { localize: true });
    }
    for (const source of activeSources()) {
        const table = await fromUuid(source.table).catch(() => null);
        if (table) return table;
    }
    return null;
}

/**
 * The Phobia Hindrance for a table's results: from the table's module (by SWID), else from the world, else from an
 * active core rules module. Without a table (the module rolls itself): from the world, else the core rules.
 */
export async function phobiaFor(table: any | null): Promise<any> {
    const module = table ? packageOf(table.uuid ?? '') : null;
    const known = KNOWN_SOURCES.find((s) => s.module === module);
    if (known) return fromUuid(known.phobia);
    if (module) {
        const packs = [...(game.packs ?? [])].filter((p: any) => p.documentName === 'Item' && p.metadata?.packageName === module);
        for (const pack of packs) {
            const entry = (await pack.getIndex({ fields: ['system.swid'] })).find((e: any) => e.type === 'hindrance' && e.system?.swid === 'phobia');
            if (entry) return fromUuid(entry.uuid);
        }
    }
    const world = (game.items ?? []).find((i: any) => i.type === 'hindrance' && i.system?.swid === 'phobia');
    if (world) return world;
    for (const source of KNOWN_SOURCES) {
        if (!game.modules.get(source.module)?.active) continue;
        const phobia = await fromUuid(source.phobia).catch(() => null);
        if (phobia) return phobia;
    }
    return null;
}
