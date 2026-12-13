/**
 * Access to the status effects. `CONFIG.statusEffects` is a record keyed by id; SWADE Ultimate Condition Changer
 * (SUCC) replaces it at `ready` with its own, so statuses are looked up at the time they are needed. Toggling goes
 * through Foundry's `toggleStatusEffect`: SUCC reacts to the created effect no matter who creates it.
 */

function isSuccActive(): boolean {
    return !!game.modules.get('succ')?.active && !!game.succ;
}

export function statusById(id: string): any {
    return (Array.from(foundry.utils.iterateValues(CONFIG.statusEffects)) as any[]).find((s) => s.id === id);
}

/** Whether a status covers the whole token: SUCC's condition option "overlay", else only the defeated status. */
function isOverlay(id: string): boolean {
    if (isSuccActive()) return !!statusById(id)?.flags?.succ?.overlay;
    return id === (CONFIG.specialStatusEffects?.DEFEATED || 'dead');
}

/** Toggles a status, as an overlay where that is configured. */
export function toggleStatus(actor: any, id: string, active?: boolean) {
    return actor.toggleStatusEffect(id, { active, overlay: isOverlay(id) });
}
