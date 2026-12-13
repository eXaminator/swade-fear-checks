import { MODULE_ID } from './constants.ts';
import { FEAR_EFFECT_FLAG } from './content.ts';
import { isFearCheck } from './item.ts';

/**
 * Active Effects for Fear checks: an effect with the module's Fear flag (checkbox "Fear checks only" in the effect's
 * configuration) adds its Spirit modifiers to Fear checks only. SWADE lists a Spirit modifier of an effect on every Spirit roll (checked, or unchecked if the effect is
 * conditional); on a Fear check the module checks it, on other Spirit rolls it removes it. With the module off, a
 * conditional effect is still offered unchecked on Spirit rolls.
 */

export function isFearEffect(effect: any): boolean {
    return effect?.getFlag?.(MODULE_ID, FEAR_EFFECT_FLAG) === true;
}

/** The actor's effects in force with the Fear flag. */
function fearEffects(actor: any): any[] {
    return Array.from(actor?.appliedEffects ?? []).filter(isFearEffect);
}

/** The roll dialog's modifiers (SWADE): the Fear effects' checked on a Fear check, removed on other Spirit rolls. */
export function applyFearEffects(actor: any, modifiers: any[], fearCheck: boolean) {
    const ids = new Set(fearEffects(actor).map((e) => e.id));
    if (!ids.size) return;
    for (let i = modifiers.length - 1; i >= 0; i--) {
        const modifier = modifiers[i];
        if (!modifier?.effectID || !ids.has(modifier.effectID)) continue;
        if (fearCheck) modifier.ignore = false;
        else modifiers.splice(i, 1);
    }
}

const SPIRIT_KEY = 'system.attributes.spirit.die.modifier';

/** The sum of an effect's Spirit modifiers. */
function spiritModifier(effect: any): number {
    const changes: any[] = Array.from(effect.system?.changes ?? effect.changes ?? []);
    return changes
        .filter((c) => c.key === SPIRIT_KEY && (c.type ?? 'add') === 'add')
        .reduce((sum, c) => sum + (Number(c.value) || 0), 0);
}

/** Better Rolls 2's action class (its cards hold instances), loaded once BR2 is ready (`loadBr2Actions`). */
let Br2Action: any = null;

export async function loadBr2Actions() {
    if (Br2Action || !game.modules.get('betterrolls-swade2')?.active) return;
    try {
        const module = await import(/* @vite-ignore */ foundry.utils.getRoute('modules/betterrolls-swade2/scripts/actions.js'));
        Br2Action = module.BRAction ?? null;
    } catch (error) {
        console.error(`${MODULE_ID} | Could not load Better Rolls 2's actions`, error);
    }
}

/**
 * Better Rolls 2 (hook `BRSWCardActionsPopulated`): its card lists an effect's Spirit
 * modifier as an action named like the effect, selected unless the effect is conditional, on Spirit cards. On other
 * Spirit cards the Fear effects are removed. The card of a Fear check gets them selected: it is built before the
 * trait (Spirit) is chosen with the penalty action, so they are added unless it lists them already.
 */
export function onBr2ActionsPopulated(card: any) {
    const fearCheck = isFearCheck(card?.item);
    if (!fearCheck && card?.attribute !== 'spirit') return;
    const effects = fearEffects(card.actor);
    if (!effects.length) return;
    const names = new Set(effects.map((e) => e.name));
    // BR2 puts the actions of effects into the section "character" (groups: Active Effects, Edges, Hindrances).
    const groups = card.actionSections?.character?.actionGroups ?? {};
    const listed = new Set<string>();
    for (const [groupId, group] of Object.entries(groups) as [string, any][]) {
        const actions: any[] = group.actions ?? [];
        for (let i = actions.length - 1; i >= 0; i--) {
            const name = actions[i]?.code?.name;
            if (!names.has(name)) continue;
            listed.add(name);
            if (fearCheck) actions[i].selected = true;
            else actions.splice(i, 1);
        }
        if (!actions.length) delete groups[groupId];
    }
    if (!fearCheck || !Br2Action) return;
    for (const effect of effects) {
        const value = spiritModifier(effect);
        if (listed.has(effect.name) || !value) continue;
        const action = new Br2Action(effect.name, { name: effect.name, id: `fear-checks-effect-${effect.id}`, skillMod: value > 0 ? `+${value}` : String(value) });
        action.selected = true;
        card.addActionToGroup('character', 'BRSW.ActiveEffects', action, false);
    }
}

/** The checkbox "Fear checks only" in the configuration of an Active Effect, after SWADE's own (Conditional). */
export function renderFearEffectConfig(app: any, html: HTMLElement) {
    const effect = app.document;
    if (!effect || effect.type === 'modifier') return;
    const root = html instanceof HTMLElement ? html : (html as any)?.[0];
    const details = root?.querySelector('section[data-tab="details"]');
    if (!details || details.querySelector('.fear-checks-effect')) return;
    const field = new foundry.data.fields.BooleanField({ label: 'FEARCHECKS.EffectFlag', hint: 'FEARCHECKS.EffectFlagHint' });
    const group: HTMLElement = field.toFormGroup(
        { localize: true, classes: ['fear-checks-effect'] },
        { name: `flags.${MODULE_ID}.${FEAR_EFFECT_FLAG}`, value: isFearEffect(effect), disabled: !app.isEditable },
    );
    const anchor =
        details.querySelector('[name="system.loseTurnOnHold"]')?.closest('.form-group') ??
        details.querySelector('[name="system.conditionalEffect"]')?.closest('.form-group') ??
        details.querySelector('.form-group.stacked');
    if (anchor) anchor.insertAdjacentElement('afterend', group);
    else details.append(group);
}
