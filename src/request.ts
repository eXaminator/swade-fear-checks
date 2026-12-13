import { MODULE_ID } from './constants.ts';
import { runAdditionalAction } from './rolls.ts';
import { fearRulesPage } from './rules.ts';
import { FEAR_REQUEST_KEY, fearRequestAction, LEVELS, levelKey } from './content.ts';
import { ensureFearCheck } from './item.ts';
import { FEAR_MODIFIERS, fearModifierItem } from './modifiers.ts';

/**
 * The Fear request: a creature's Fear ability carries one macro action (added by the module) that posts a chat card
 * with the creature's penalty. Its button rolls the Fear check of every selected token the user owns (else of the
 * user's character) at that penalty, through the system or Better Rolls 2 (src/rolls.ts); the results
 * come as their own cards (with Nausea / Terror after a failure).
 */

const REQUEST_FLAG = 'fearRequest';
const loc = (key: string) => game.i18n.localize(key);
const escape = (s: unknown) => foundry.utils.escapeHTML(String(s ?? ''));

/** A creature's Fear ability ("Fear", "Fear (−2)", SWID fear / fear-2); not Fearless, not the power Fear. */
export function isFearAbility(item: any): boolean {
    if (item?.type !== 'ability') return false;
    return /^fear(-\d+)?$/.test(String(item.system?.swid ?? '')) || /^fear\b/i.test(String(item.name ?? ''));
}

/**
 * The penalty of a Fear ability (as positive number): from its name ("Fear (−2)"), else its SWID ("fear-2"), else
 * the resist modifier of the creature's own Fear actions (as the bestiaries add them next to the ability).
 */
function penaltyOf(item: any, siblings: any[] = []): number {
    const fromName = /[-–−]\s*(\d+)/.exec(String(item.name ?? ''))?.[1];
    const fromSwid = /^fear-(\d+)$/.exec(String(item.system?.swid ?? ''))?.[1];
    let penalty = Number(fromName ?? fromSwid ?? 0);
    if (!penalty) {
        for (const other of siblings) {
            if (other.type !== 'action' || other.system?.swid !== 'fear') continue;
            for (const action of Object.values<any>(other.system?.actions?.additional ?? {})) {
                if (action?.type === 'resist') penalty = Math.max(penalty, Math.abs(Number(action.modifier) || 0));
            }
        }
    }
    return Math.min(penalty, -LEVELS[LEVELS.length - 1]);
}

/**
 * Item updates bringing the Fear abilities among `items` in line: with the feature on, each carries the request
 * action with its current penalty; with it off, the action is removed.
 */
export function fearAbilityUpdates(items: any[], enabled: boolean): any[] {
    const updates: any[] = [];
    for (const item of items) {
        if (!isFearAbility(item)) continue;
        const current = item.system?.actions?.additional?.[FEAR_REQUEST_KEY];
        if (!enabled) {
            if (current) updates.push({ _id: item._id ?? item.id, [`system.actions.additional.${FEAR_REQUEST_KEY}`]: new foundry.data.operators.ForcedDeletion() });
            continue;
        }
        const wanted = fearRequestAction(MODULE_ID, penaltyOf(item, items));
        if (current && current.type === wanted.type && current.name === wanted.name && current.uuid === wanted.uuid) continue;
        updates.push({ _id: item._id ?? item.id, [`system.actions.additional.${FEAR_REQUEST_KEY}`]: wanted });
    }
    return updates;
}

/** Asks for the penalty when the request macro runs without a Fear ability (e.g. from the hotbar). */
async function askPenalty(): Promise<number | null> {
    const fields = foundry.applications.fields;
    const group = fields.createFormGroup({
        label: loc('FEARCHECKS.Penalty'),
        input: fields.createNumberInput({ name: 'penalty', value: 0, step: 1, max: 0 }),
    });
    const result = await foundry.applications.api.DialogV2.prompt({
        window: { title: loc('FEARCHECKS.Title'), icon: 'fa-solid fa-face-scream' },
        position: { width: 320 },
        content: `<fieldset>${group.outerHTML}</fieldset>`,
        ok: { label: loc('COMMON.Confirm'), callback: (_event: Event, button: any) => Number(button.form.elements.penalty.value) || 0 },
        rejectClose: false,
    });
    return result === undefined || result === null ? null : Math.min(Math.abs(Number(result)), -LEVELS[LEVELS.length - 1]);
}

/** Posts the Fear request of a creature's Fear ability (or, without one, with a penalty asked for). */
export async function postFearRequest(item?: any) {
    const source = item?.actor ?? null;
    const penalty = item ? penaltyOf(item, source ? [...source.items] : []) : await askPenalty();
    if (penalty === null) return;
    const rules = await fearRulesPage();
    const text = source ? game.i18n.format('FEARCHECKS.Request', { source: source.name }) : loc('FEARCHECKS.RequestAnonymous');
    const content = `
        <div class="fear-checks-request">
            ${source ? `<header><img src="${escape(source.img)}" alt=""><h3>${escape(source.name)}</h3></header>` : ''}
            <p>${escape(text)}</p>
            ${rules?.toAnchor ? `<p>${rules.toAnchor().outerHTML}</p>` : ''}
            <button type="button" data-fear-checks-roll><i class="fa-solid fa-face-scream"></i> ${escape(requestLabel(penalty))}</button>
        </div>`;
    await ChatMessage.create({
        speaker: source ? ChatMessage.getSpeaker({ actor: source }) : ChatMessage.getSpeaker(),
        content,
        flags: { [MODULE_ID]: { [REQUEST_FLAG]: { penalty } } },
    });
}

const requestLabel = (penalty: number) => (penalty ? `${loc('FEARCHECKS.Title')} −${penalty}` : loc('FEARCHECKS.Title'));

/** The immunity of an actor to Fear (e.g. the Fearless ability), if any. */
function immunity(actor: any): string | null {
    const modifier = FEAR_MODIFIERS.find((m) => m.immune && fearModifierItem(actor, m));
    return modifier ? (fearModifierItem(actor, modifier)?.name ?? modifier.name) : null;
}

/** The button of a request: the Fear checks of the selected tokens the user owns, else of the user's character. */
async function answerRequest(penalty: number, event: Event) {
    const tokens = ((globalThis as any).canvas?.tokens?.controlled ?? []).filter((t: any) => t.actor?.isOwner);
    const answering = tokens.length
        ? tokens.map((t: any) => ({ actor: t.actor, token: t.document?.actorLink ? null : t.document }))
        : game.user.character
          ? [{ actor: game.user.character, token: null }]
          : [];
    if (!answering.length) {
        ui.notifications?.warn('FEARCHECKS.NoActor', { localize: true });
        return;
    }
    for (const origin of answering) {
        const immune = immunity(origin.actor);
        if (immune) {
            ui.notifications?.info(`${origin.actor.name}: ${game.i18n.format('FEARCHECKS.Immune', { source: immune })}`);
            continue;
        }
        const check = await ensureFearCheck(origin.actor);
        if (check) await runAdditionalAction(origin, check, levelKey(penalty), event);
    }
}

/** Binds the button of a Fear request card (visible to everyone). */
export function renderFearRequest(message: any, html: HTMLElement) {
    const request = message.getFlag?.(MODULE_ID, REQUEST_FLAG);
    if (!request) return;
    const root = html instanceof HTMLElement ? html : (html as any)?.[0];
    const button = root?.querySelector('[data-fear-checks-roll]') as HTMLButtonElement | null;
    if (!button) return;
    button.addEventListener('click', async (event) => {
        event.preventDefault();
        button.disabled = true;
        try {
            await answerRequest(Number(request.penalty) || 0, event);
        } finally {
            button.disabled = false;
        }
    });
}
