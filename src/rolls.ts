/**
 * The rolls of the module. When Better Rolls 2 is active, item actions go to its API (honouring its
 * click/shift/ctrl/alt configuration); its "system" action falls back to SWADE.
 */

const BR2_ID = 'betterrolls-swade2';

export function isBr2Active(): boolean {
    return !!game.modules.get(BR2_ID)?.active && typeof game.brsw?.createItemCard === 'function';
}

/** Who rolls: the actor, and the token document for unlinked actors (BR2 expects the token for those). */
export interface RollOrigin {
    actor: any;
    token: any;
}

/** Runs one of the item's additional actions (by key); BR2 handles trait and macro actions. */
export async function runAdditionalAction(origin: RollOrigin, item: any, key: string, event: Event) {
    const action = foundry.utils.getProperty(item, `system.actions.additional.${key}`);
    if (action?.type === 'macro' && action.macroActor !== 'target') return runMacroAction(origin, item, action);
    if (await traitActionViaBr2(origin, item, key, action, event)) return;
    await game.swade.itemChatCardHelper.handleAction(item, origin.actor, key, { event, additionalMods: [] });
}

/** A macro action runs for the rolling actor: the macro gets it as `actor`, with its token and the item. */
async function runMacroAction(origin: RollOrigin, item: any, action: any) {
    const macro: any = action.uuid ? await fromUuid(action.uuid) : null;
    if (!macro) {
        ui.notifications?.warn(game.i18n.format('SWADE.CouldNotFindMacro', { uuid: action.uuid ?? '' }));
        return;
    }
    const actor = origin.actor;
    const token = origin.token?.object ?? actor.getActiveTokens?.(true)?.[0] ?? null;
    await macro.execute({ actor, token, item });
}

/**
 * Mirrors BR2's click handler for item buttons on character sheets: the action is preselected on the card, then the
 * card is rolled or shown as BR2's click setting says. Returns false when the system should handle the click.
 */
async function traitActionViaBr2(origin: RollOrigin, item: any, key: string, action: any, event: Event): Promise<boolean> {
    if (!isBr2Active() || action?.type !== 'trait') return false;
    const click: string = game.brsw.getActionFromClick(event);
    if (!click || click === 'system') return false;
    const card = await game.brsw.createItemCard(origin.token ?? origin.actor, item.id, { actions_stored: { [key]: true } });
    if (!card) return true;
    if (card.trait && click.includes('trait')) await game.brsw.rollItem(card, '', false, false);
    else if (click.includes('dialog')) game.brsw.dialog?.show_card(card);
    return true;
}

/**
 * The running die roll for the actor's active movement mode (Pace plus running die, evaluated, no chat message), for
 * Panicked: the character flees immediately, without a dialog. Null if the pace data is not as expected.
 */
export async function runningDieRoll(actor: any): Promise<any | null> {
    const system = actor.system;
    const paceKey: string = system.pace?.base ?? 'ground';
    const running = system.pace?.running;
    if (!running?.die || !system.pace?.[paceKey]) return null;

    const loc = (key: string) => game.i18n.localize(key);
    let pace = system.pace[paceKey];
    const mods: { label: string; value: number }[] = [];
    // The system labels it "Modifier" on its own roll; its name in the system is "Running Modifier".
    if (running.mod) mods.push({ label: loc('SWADE.RunningMod'), value: running.mod });
    if (system.encumbered) {
        pace += 2; // the system adds the encumbrance penalty as a roll modifier instead
        mods.push({ label: loc('SWADE.Encumbered'), value: -2 });
    }
    const modeLabel = loc(`SWADE.Movement.Pace.${paceKey.charAt(0).toUpperCase()}${paceKey.slice(1)}.Label`);
    mods.unshift({ label: `${loc('SWADE.Pace')} (${modeLabel})`, value: pace });

    const terms = mods.map((m) => ` ${m.value < 0 ? '-' : '+'} ${Math.abs(m.value)}[${m.label.replace(/[[\]]/g, '')}]`).join('');
    return new Roll(`1d${running.die}[${loc('SWADE.RunningDie')}]${terms}`).evaluate();
}
