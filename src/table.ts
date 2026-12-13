import { MODULE_ID } from './constants.ts';
import { activeSources, KNOWN_SOURCES } from './rules.ts';

/**
 * Which Fear Table is rolled on. The world setting `fearTable` names one (a choice of all tables called "Fear…"
 * in the world and in the compendiums of active modules, filled in at ready); empty means automatic:
 * 1. a world table named "Fear Table" or "Fear" (the GM's own or imported one),
 * 2. the table of the core rules: Pathfinder for Savage Worlds, then SWADE (a Pathfinder world usually has both active),
 * 3. any other "Fear Table" in a compendium of an active module.
 * With the table comes the Phobia Hindrance for its results (from the same module, by SWID).
 */

const FEAR_NAME = /^fear(\s+table)?$/i;
const FEAR_ANY = /fear/i;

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
}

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

/** The module a compendium document comes from ("Compendium.<package>.<pack>…"), null for world documents. */
function packageOf(uuid: string): string | null {
    const match = /^Compendium\.([^.]+)\./.exec(uuid);
    if (!match) return null;
    return game.packs.get(uuid.split('.').slice(1, 3).join('.'))?.metadata?.packageName ?? match[1];
}

async function findInActiveModules(): Promise<any> {
    for (const pack of game.packs ?? []) {
        if (pack.documentName !== 'RollTable' || pack.metadata?.packageType !== 'module') continue;
        if (!game.modules.get(pack.metadata.packageName)?.active) continue;
        const entry = (await pack.getIndex()).find((e: any) => FEAR_NAME.test(e.name));
        if (entry) return fromUuid(entry.uuid);
    }
    return null;
}

/** The Fear Table to roll on, or null. */
export async function fearTable(): Promise<any> {
    const configured = game.settings.get(MODULE_ID, 'fearTable');
    if (configured) {
        const table = await fromUuid(configured).catch(() => null);
        if (table?.documentName === 'RollTable') return table;
        ui.notifications.warn('FEARCHECKS.TableMissing', { localize: true });
    }
    const world = (game.tables ?? []).find((t: any) => FEAR_NAME.test(t.name));
    if (world) return world;

    for (const source of activeSources()) {
        const table = await fromUuid(source.table).catch(() => null);
        if (table) return table;
    }
    return findInActiveModules();
}

/** The Phobia Hindrance for a table's results: from the table's module (by SWID), else from the core rules. */
export async function phobiaFor(table: any): Promise<any> {
    const module = packageOf(table.uuid ?? '');
    const known = KNOWN_SOURCES.find((s) => s.module === module);
    if (known) return fromUuid(known.phobia);
    const packs = [...(game.packs ?? [])].filter((p: any) => p.documentName === 'Item' && (!module || p.metadata?.packageName === module));
    for (const pack of packs) {
        const entry = (await pack.getIndex({ fields: ['system.swid'] })).find((e: any) => e.type === 'hindrance' && e.system?.swid === 'phobia');
        if (entry) return fromUuid(entry.uuid);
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
