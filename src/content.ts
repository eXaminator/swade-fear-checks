/**
 * Content of the module's compendiums (src/packContents.ts): the "Fear Check" action and the macros resolving a failed
 * check and calling for Fear checks. Plain data without Foundry globals: the build compiles it into the packs
 * (build/packs.ts), the module adds the item to actors (src/item.ts). The macros only call the module's API, so fixes
 * ship with the module.
 */

import { PACKS } from './constants.ts';

export const FEAR_SWID = 'fear-check';

/** The action category of the check: Fear is part of the core rules' Adventure Toolkit. */
export const FEAR_CATEGORY = 'Adventure Toolkit';

/** The journal explaining the module (src/docs.ts), linked from the Fear Check's description. */
export const FEAR_DOCS_JOURNAL = 'fearChecksGuide1';

/** The system's default icon of actions. */
export const SYSTEM_ACTION_ICON = 'systems/swade/assets/icons/action.svg';

export const FEAR_IDS = {
    item: 'fearChecksItem01',
    nausea: 'fearChecksNausea',
    terror: 'fearChecksTerror',
    request: 'fearChecksReqst1',
} as const;

/** The key of the action the module adds to the Fear abilities of creatures (the Fear request). */
export const FEAR_REQUEST_KEY = 'fearChecksRequest';

/** Fear penalties of creatures in the SWADE and Pathfinder bestiaries (the Fear ability: −1, −2, −4). */
export const LEVELS = [0, -1, -2, -3, -4, -5, -6];

/** The key of the Fear check's action for a penalty (0 … −6). */
export const levelKey = (penalty: number) => `fear${Math.abs(penalty)}`;

const macroUuid = (moduleId: string, id: string) => `Compendium.${moduleId}.${PACKS.macros}.Macro.${id}`;

function macro(id: string, name: string, img: string, command: string) {
    return {
        _id: id,
        _key: `!macros!${id}`,
        name,
        type: 'script',
        img,
        scope: 'global',
        command,
        folder: null,
        sort: 0,
        ownership: { default: 0 },
        flags: {},
    };
}

export function fearMacros(moduleId: string) {
    return [
        ...(['nausea', 'terror'] as const).map((kind) =>
            macro(
                FEAR_IDS[kind],
                kind === 'nausea' ? 'Fear: Nausea' : 'Fear: Terror',
                kind === 'nausea' ? 'icons/svg/poison.svg' : 'icons/svg/terror.svg',
                `// SWADE Fear Checks: resolves a failed Fear check (${kind}). The logic lives in the module.\nawait game.modules.get('${moduleId}')?.api?.resolve(actor ?? token?.actor ?? game.user.character, '${kind}');`,
            ),
        ),
        macro(
            FEAR_IDS.request,
            'Fear: Call for Fear Check',
            'icons/svg/terror.svg',
            `// SWADE Fear Checks: posts a Fear request to chat, its button rolls the Fear check of the selected tokens\n// (or the user's character). \`item\` is the creature's Fear ability when run as its action.\nawait game.modules.get('${moduleId}')?.api?.request(typeof item === 'undefined' ? undefined : item);`,
        ),
    ];
}

/** The action added to a creature's Fear ability: posts the Fear request with the creature's penalty. */
export function fearRequestAction(moduleId: string, penalty: number) {
    return {
        name: penalty ? `Call for Fear Check (−${Math.abs(penalty)})` : 'Call for Fear Check',
        type: 'macro',
        uuid: macroUuid(moduleId, FEAR_IDS.request),
        macroActor: 'self',
    };
}

/** The description of the Fear Check item. */
export function fearCheckDescription(moduleId: string): string {
    return `<p>Choose the Fear penalty of the source. After a failed check, run the action for its kind: Nausea or Terror.</p><p>@UUID[Compendium.${moduleId}.${PACKS.journals}.JournalEntry.${FEAR_DOCS_JOURNAL}]{Fear Checks}</p>`;
}

/**
 * The Fear check: no trait of its own (the penalty is chosen with the action), one Spirit roll per creature Fear
 * penalty, and the two failure macros.
 */
export function fearCheckItem(moduleId: string, img = SYSTEM_ACTION_ICON) {
    const additional: Record<string, any> = {};
    for (const level of LEVELS) {
        additional[levelKey(level)] = {
            name: level ? `Fear ${level}` : 'Fear',
            type: 'trait',
            override: 'Spirit',
            modifier: level ? String(level) : '',
        };
    }
    additional.nausea = { name: 'Failure: Nausea', type: 'macro', uuid: macroUuid(moduleId, FEAR_IDS.nausea), macroActor: 'self' };
    additional.terror = { name: 'Failure: Terror', type: 'macro', uuid: macroUuid(moduleId, FEAR_IDS.terror), macroActor: 'self' };
    return {
        _id: FEAR_IDS.item,
        _key: `!items!${FEAR_IDS.item}`,
        name: 'Fear Check',
        type: 'action',
        img,
        system: {
            swid: FEAR_SWID,
            category: FEAR_CATEGORY,
            description: fearCheckDescription(moduleId),
            actions: { trait: '', traitMod: '', dmgMod: '', additional },
        },
        effects: [],
        folder: null,
        sort: 0,
        ownership: { default: 0 },
        flags: {},
    };
}

/** The level actions of the item (trait actions), in the item's order. */
export function isLevelAction(action: any): boolean {
    return action?.type === 'trait';
}

/** The flag (module scope) of Active Effects whose Spirit modifiers count for Fear checks only (src/effects.ts). */
export const FEAR_EFFECT_FLAG = 'fear';
