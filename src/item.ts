import { MODULE_ID, PACKS } from './constants.ts';
import { FEAR_SWID, fearCheckItem, SYSTEM_ACTION_ICON } from './content.ts';

/** The Fear check item of the module ("Fear Check" action) and how it is added to actors. */

const loc = (key: string) => game.i18n.localize(key);

/** The flag marking the Fear checks the module added itself; only those are removed again. */
export const MANAGED = 'managedFearCheck';

export function isFearCheck(item: any): boolean {
    return item?.type === 'action' && item.system?.swid === FEAR_SWID;
}

export const hasFearCheck = (items: any[]) => items.some(isFearCheck);

/** The icon of actions: Pathfinder for Savage Worlds has its own, otherwise the system's. */
export function actionIcon(): string {
    if (game.modules.get('swpf-core-rules')?.active) return 'modules/swpf-core-rules/assets/icons/Pathfinder_Icons_Action.webp';
    return SYSTEM_ACTION_ICON;
}

/** The Fear check as it is added to an actor: the trait in the world's language, a favourite, marked as ours. */
export function fearCheckData(): any {
    const { _key, ...item } = fearCheckItem(MODULE_ID, actionIcon()) as any;
    // The roll's trait is matched by its translated name.
    const spirit = loc(CONFIG.SWADE?.attributes?.spirit?.long ?? 'SWADE.AttrSpr');
    for (const action of Object.values(item.system.actions.additional) as any[]) if (action.override) action.override = spirit;
    // Shown among the favourites of the character sheet.
    item.system.favorite = true;
    item.flags = { [MODULE_ID]: { [MANAGED]: true } };
    item._stats = { compendiumSource: `Compendium.${MODULE_ID}.${PACKS.items}.Item.${item._id}` };
    return item;
}

/**
 * The actor's Fear check; one is added (marked as the module's, so the next sync removes it again when the settings
 * do not want it) when the actor has none, e.g. an NPC answering a Fear request.
 */
export async function ensureFearCheck(actor: any): Promise<any> {
    const existing = actor.items.find(isFearCheck);
    if (existing || !actor.isOwner) return existing ?? null;
    const [created] = await actor.createEmbeddedDocuments('Item', [fearCheckData()]);
    return created ?? null;
}
