import { MODULE_ID } from './constants.ts';
import { FEAR_DOCS_JOURNAL, isLevelAction, SYSTEM_ACTION_ICON } from './content.ts';
import { actionIcon, fearCheckData, hasFearCheck, isFearCheck, MANAGED } from './item.ts';
import { applyFearEffects, loadBr2Actions, onBr2ActionsPopulated, renderFearEffectConfig } from './effects.ts';
import { FEAR_MODIFIERS, fearModifierItem } from './modifiers.ts';
import { fearAbilityUpdates, isFearAbility, postFearRequest, renderFearRequest } from './request.ts';
import { registerFearTableSetting, updateFearTableChoices } from './table.ts';
import { renderFearButtons } from './chat.ts';
import { FEAR_FLAG, type FearCheckRecord, registerFollowUpSetting, renderFearStep, resolveFear } from './resolve.ts';

/**
 * Fear checks (can be switched off in the settings, which also removes what the module added to actors):
 * - the "Fear Check" action (compendium "Items", added to actors per setting), one Spirit roll per creature
 *   Fear penalty, and two macros resolving a failed check (src/resolve.ts);
 * - the Fear request (src/request.ts): the Fear abilities of creatures carry an action posting a chat card whose
 *   button rolls the players' Fear checks;
 * - Edges, Hindrances and abilities that modify Fear checks (src/modifiers.ts): Better Rolls 2 gets them as global
 *   actions, the system's roll dialog as modifiers;
 * - Active Effects for Fear checks (src/effects.ts): Spirit modifiers of effects with the Fear flag count for Fear
 *   checks only (checkbox "Fear checks only" in the effect's configuration);
 * - the last check of an actor is recorded (penalty, Critical Failure) for the macros.
 */

export const AUTO_ADD = ['none', 'characters', 'wildcards', 'all'] as const;
type AutoAdd = (typeof AUTO_ADD)[number];

export function registerFearSettings() {
    game.settings.register(MODULE_ID, 'enabled', {
        name: 'FEARCHECKS.Settings.Enabled.Name',
        hint: 'FEARCHECKS.Settings.Enabled.Hint',
        scope: 'world',
        config: true,
        type: Boolean,
        default: true,
        requiresReload: true,
    });
    game.settings.register(MODULE_ID, 'autoAdd', {
        name: 'FEARCHECKS.Settings.AutoAdd.Name',
        hint: 'FEARCHECKS.Settings.AutoAdd.Hint',
        scope: 'world',
        config: true,
        type: String,
        default: 'characters',
        choices: Object.fromEntries(AUTO_ADD.map((key) => [key, `FEARCHECKS.Settings.AutoAdd.${key}`])),
        onChange: () => syncAllActors(),
    });
    registerFearTableSetting();
    registerFollowUpSetting();
}

export function fearEnabled(): boolean {
    try {
        return game.settings.get(MODULE_ID, 'enabled') !== false;
    } catch {
        return false;
    }
}

/** The names of the item's penalty actions (its trait actions), as the rolls label their modifiers. */
function levelActions(item: any): any[] {
    return Object.values(item.system?.actions?.additional ?? {}).filter(isLevelAction);
}

async function record(actor: any, check: FearCheckRecord) {
    if (actor?.isOwner) await actor.setFlag(MODULE_ID, FEAR_FLAG, check);
}

/**
 * System rolls of the Fear check (the roll dialog): the actor's Fear Edges and Hindrances are applied. Effects for
 * Fear checks (src/effects.ts) are checked on Fear checks and left out of other Spirit rolls. The creature's penalty
 * was chosen with the action already.
 */
function onPreRollAttribute(actor: any, attribute: string, _roll: any, modifiers: any[], options: any) {
    if (attribute !== 'spirit') return;
    const fearCheck = isFearCheck(options?.item);
    applyFearEffects(actor, modifiers, fearCheck);
    if (!fearCheck) return;
    for (const modifier of FEAR_MODIFIERS) {
        if (!modifier.check) continue;
        const item = fearModifierItem(actor, modifier);
        if (!item) continue;
        const label = item.name;
        // The core rules' Brave and Timid bring a conditional effect on Spirit: the dialog lists it unchecked (it only
        // applies to Fear checks). On a Fear check it is checked instead of adding the same modifier again.
        const effectIds = new Set<string>(item.effects.map((e: any) => e.id));
        const existing = modifiers.find((m) => (m.effectID && effectIds.has(m.effectID)) || m.label === label);
        if (existing) {
            existing.ignore = false;
            continue;
        }
        modifiers.push({ label, value: modifier.check });
    }
}

/** System: records the penalty actions checked in the roll dialog and the result. */
function onSwadeAction(actor: any, item: any, _action: any, roll: any) {
    if (!isFearCheck(item) || !roll?.modifiers) return;
    const names = new Set(levelActions(item).map((a) => a.name));
    const penalty = roll.modifiers
        .filter((m: any) => !m.ignore && names.has(m.label))
        .reduce((sum: number, m: any) => sum + (Number(m.value) || 0), 0);
    const critFail = roll.successes === -1 || !!roll.isCritfail;
    // The system's roll card has no buttons for the item's macro actions: every check gets Nausea / Terror (also a
    // success, which a forgotten modifier may still turn into a failure).
    const message = game.messages.get(roll.messageId);
    if (message?.isOwner) message.setFlag(MODULE_ID, 'fearRoll', true);
    return record(actor, { penalty: Math.abs(penalty), critFail });
}

/** Better Rolls 2: records the penalty actions selected on the card and the result (also after a reroll). */
function onBr2RollItem(brCard: any) {
    if (!isFearCheck(brCard?.item)) return;
    const names = new Set(levelActions(brCard.item).map((a) => a.name));
    const penalty = (brCard.getSelectedActions?.() ?? [])
        .filter((a: any) => names.has(a.name))
        .reduce((sum: number, a: any) => sum + (Number(a.code?.skillMod ?? a.code?.modifier) || 0), 0);
    const critFail = !!brCard.traitRoll?.currentRoll?.isCritFail;
    return record(brCard.actor, { penalty: Math.abs(penalty), critFail });
}

/** Better Rolls 2 global actions for the Fear modifiers, shown on the card of the Fear check (an action item). */
function br2Actions(): any[] {
    const isFearCard = [
        { selector_type: 'item_type', selector_value: 'action' },
        { selector_type: 'item_name', selector_value: 'Fear' },
    ];
    const selectorFor: Record<string, string> = { edge: 'actor_has_edge', hindrance: 'actor_has_hindrance', ability: 'actor_has_ability' };
    const groupFor: Record<string, string> = { edge: 'BRSW.Edges', hindrance: 'BRSW.Hindrances', ability: 'BRSW.SituationalModifiers' };
    return FEAR_MODIFIERS
        .filter((m) => m.check)
        .map((m) => ({
            id: `FEAR-CHECKS-${m.name.toUpperCase().replace(/[^A-Z]+/g, '-')}`,
            name: m.name,
            button_name: m.name,
            skillMod: m.check! > 0 ? `+${m.check}` : String(m.check),
            and_selector: [{ selector_type: selectorFor[m.type], selector_value: m.name }, ...isFearCard],
            defaultChecked: 'on',
            group: groupFor[m.type],
        }));
}

/**
 * Registers the global actions with Better Rolls 2. Its API (`addActions`) exists only once its ready hook is
 * through (which awaits first), and saving its world global actions rebuilds the list without ours: both are
 * retried.
 */
function registerBr2Actions(attempt = 0) {
    if (!game.modules.get('betterrolls-swade2')?.active) return;
    if (typeof game.brsw?.addActions !== 'function') {
        if (attempt < 20) setTimeout(() => registerBr2Actions(attempt + 1), 500);
        return;
    }
    game.brsw.addActions(br2Actions());
}

/**
 * Whether the actor should carry the Fear check: the feature is on and the actor is of a kind chosen in the setting
 * (player characters; plus Wild Card NPCs; or all characters and NPCs). `wildcard` overrides the actor's value
 * (creation data).
 */
function wantsFearCheck(actor: any, wildcard?: boolean): boolean {
    if (!fearEnabled()) return false;
    const mode = game.settings.get(MODULE_ID, 'autoAdd') as AutoAdd;
    if (mode === 'none') return false;
    if (actor.type === 'character') return true;
    if (actor.type !== 'npc') return false;
    return mode === 'all' || (mode === 'wildcards' && !!(wildcard ?? actor.system?.wildcard));
}

/**
 * New actors (created or imported from a compendium) get the Fear check and the request action on their Fear
 * abilities with their creation data.
 */
function onPreCreateActor(actor: any, data: any, _options: any, userId: string) {
    if (userId !== game.user.id) return;
    let items: any[] = actor._source.items ?? [];
    // Only additions: the creation data has none of the module's actions to remove.
    const updates = fearEnabled() ? fearAbilityUpdates(items, true) : [];
    if (updates.length) {
        items = items.map((item) => {
            const update = updates.find((u) => u._id === item._id);
            if (!update) return item;
            const copy = foundry.utils.deepClone(item);
            const { _id, ...changes } = update;
            for (const [path, value] of Object.entries(changes)) foundry.utils.setProperty(copy, path, value);
            return copy;
        });
    }
    if (wantsFearCheck(actor, data.system?.wildcard) && !hasFearCheck(items)) items = [...items, fearCheckData()];
    if (items !== actor._source.items) actor.updateSource({ items });
}

/** A Fear ability added to an actor (dropped from a compendium) gets the request action. */
function onPreCreateItem(item: any, _data: any, _options: any, userId: string) {
    // A Fear Check dragged from the compendium has the system's icon; it gets the one of the core rules module too.
    if (userId === game.user.id && isFearCheck(item) && item.img === SYSTEM_ACTION_ICON) {
        const img = actionIcon();
        if (img !== item.img) item.updateSource({ img });
    }
    if (userId !== game.user.id || !fearEnabled() || item.parent?.documentName !== 'Actor' || !isFearAbility(item)) return;
    const [update] = fearAbilityUpdates([item, ...item.parent.items], true).filter((u) => u._id === item._id || u._id === item.id);
    if (!update) return;
    const { _id, ...changes } = update;
    item.updateSource(changes);
}

/**
 * Adds or removes the Fear check of one actor according to the settings. Only checks the module added are removed;
 * one the user added by hand stays.
 */
async function syncActor(actor: any) {
    if (!actor?.isOwner || !actor.items) return;
    const items = [...actor.items];
    const abilityUpdates = fearAbilityUpdates(items, fearEnabled());
    if (abilityUpdates.length) await actor.updateEmbeddedDocuments('Item', abilityUpdates);
    if (wantsFearCheck(actor)) {
        if (!hasFearCheck(items)) await actor.createEmbeddedDocuments('Item', [fearCheckData()]);
        else await refreshManaged(items);
        return;
    }
    const managed = items.filter((i: any) => isFearCheck(i) && i.getFlag(MODULE_ID, MANAGED));
    if (managed.length) await actor.deleteEmbeddedDocuments('Item', managed.map((i: any) => i.id));
}

/**
 * Fear checks the module added from an older version of its compendium (other actions) get the current actions and
 * description; name, image, category and favourite stay as the user left them. Checks whose description lacks the
 * link to the guide get the current description.
 */
async function refreshManaged(items: any[]) {
    const data = fearCheckData();
    const source = data._stats.compendiumSource;
    const keys = Object.keys(data.system.actions.additional).sort().join();
    for (const item of items) {
        if (!isFearCheck(item) || !item.getFlag(MODULE_ID, MANAGED)) continue;
        const current = Object.keys(item.system?.actions?.additional ?? {}).sort().join();
        if (item._stats?.compendiumSource === source && current === keys) {
            // Checks from before the guide existed get the description linking it.
            if (!String(item.system?.description ?? '').includes(FEAR_DOCS_JOURNAL)) await item.update({ 'system.description': data.system.description });
            continue;
        }
        await item.update({
            'system.actions.additional': data.system.actions.additional,
            'system.description': data.system.description,
            '_stats.compendiumSource': source,
        });
    }
}

/** Only one client changes all actors: the active GM. */
function isSyncingClient(): boolean {
    const activeGM = game.users?.activeGM;
    return activeGM ? activeGM.isSelf : !!game.user?.isGM;
}

/** All world actors (at startup and when the settings change). */
export async function syncAllActors() {
    if (!game.ready || !isSyncingClient()) return;
    for (const actor of game.actors) {
        try {
            await syncActor(actor);
        } catch (error) {
            console.error(`${MODULE_ID} | Could not update the Fear check of ${actor.name}`, error);
        }
    }
}

/**
 * Changes that can change the answer for one actor: its items replaced (import from a file replaces the whole
 * actor) or its Wild Card status. Handled by the client that made the change.
 */
function onUpdateActor(actor: any, changes: any, _options: any, userId: string) {
    if (userId !== game.user.id) return;
    if ('items' in changes || foundry.utils.hasProperty(changes, 'system.wildcard')) syncActor(actor);
}

/** The module's API (`game.modules.get(id).api`), used by the macros. */
export function fearApi() {
    return {
        resolve: (actor: any, kind: 'nausea' | 'terror') => resolveFear(actor, kind, fearEnabled()),
        /** Adds or removes the Fear Checks of all world actors according to the settings (the active GM only). */
        sync: () => syncAllActors(),
        /** Posts the Fear request of a creature's Fear ability (without one, the penalty is asked for). */
        request: (item?: any) => {
            if (!fearEnabled()) return ui.notifications?.warn('FEARCHECKS.Disabled', { localize: true });
            return postFearRequest(isFearAbility(item) ? item : undefined);
        },
    };
}

/** Registers the hooks (init). */
export function registerFear() {
    // Adding and removing the Fear check also runs with the feature off: then it removes what the module added.
    Hooks.on('preCreateActor', onPreCreateActor);
    Hooks.on('updateActor', onUpdateActor);
    Hooks.on('preCreateItem', onPreCreateItem);
    Hooks.once('ready', () => syncAllActors());
    if (!fearEnabled()) return;

    Hooks.on('swadePreRollAttribute', onPreRollAttribute);
    Hooks.on('swadeAction', onSwadeAction);
    Hooks.on('BRSW-RollItem', onBr2RollItem);
    Hooks.on('BRSWCardActionsPopulated', onBr2ActionsPopulated);
    Hooks.on('renderActiveEffectConfig', renderFearEffectConfig);
    Hooks.on('renderChatMessageHTML', renderFearButtons);
    Hooks.on('renderChatMessageHTML', renderFearRequest);
    Hooks.on('renderChatMessageHTML', renderFearStep);
    // Saving Better Rolls 2's world global actions rebuilds its list without ours.
    Hooks.on('updateSetting', (setting: any) => {
        if (setting.key?.startsWith('betterrolls-swade2.')) setTimeout(() => registerBr2Actions(), 0);
    });
    Hooks.once('ready', () => {
        registerBr2Actions();
        loadBr2Actions();
        if (game.user.isGM) updateFearTableChoices();
    });
}
