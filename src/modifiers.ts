/**
 * Edges, Hindrances and special abilities that change Fear checks or Fear Table results, from the SWADE and
 * Pathfinder for Savage Worlds core rules. Actors' items are recognised by their SWID (language independent); the
 * English name is what Better Rolls 2's selectors compare (they match item names only).
 */

export interface FearModifier {
    /** SWID of the item on the actor. */
    swid: string;
    type: 'edge' | 'hindrance' | 'ability';
    /** English name of the item, for Better Rolls 2's selectors. */
    name: string;
    /** Modifier to the Fear check. */
    check?: number;
    /** Modifier to the Fear Table roll. */
    table?: number;
    /** Immune to Fear: a failed check has no effect. */
    immune?: boolean;
}

export const FEAR_MODIFIERS: FearModifier[] = [
    // Brave: +2 to Fear checks, −2 to Fear Table results (SWADE, SWPF).
    { swid: 'brave', type: 'edge', name: 'Brave', check: 2, table: -2 },
    // Timid: −2 to Fear checks (SWADE, SWPF).
    { swid: 'timid', type: 'hindrance', name: 'Timid', check: -2 },
    // Fearless: immune to Fear effects (SWADE, SWPF bestiary ability).
    { swid: 'fearless', type: 'ability', name: 'Fearless', immune: true },
];

/** The actor's item behind a modifier (by SWID and type), if it has one. */
export function fearModifierItem(actor: any, modifier: FearModifier): any {
    return actor.items.find((i: any) => i.type === modifier.type && i.system?.swid === modifier.swid) ?? null;
}
