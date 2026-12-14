import { MODULE_ID } from './constants.ts';
import { rollAndWait, showDice } from './dice.ts';
import { runningDieRoll } from './rolls.ts';
import { statusById, toggleStatus } from './statuses.ts';
import { FEAR_MODIFIERS, fearModifierItem } from './modifiers.ts';
import { customTableEffects, fearTable, isStandardTable, phobiaFor } from './table.ts';

/**
 * Resolving a failed Fear check (the macros "Fear: Nausea" and "Fear: Terror"). The consequences follow the Fear
 * rules of the core rules; the Fear Table is chosen in src/table.ts.
 *
 * 1. The Fear Table is rolled (if called for) and the card is posted at once: the roll, the table's result and, at the
 *    bottom, "Applied effects to <name>:" with what was applied (plus a hint for what is left to the GM).
 * 2. Rolls the result calls for (follow-up steps: the running die when Panicked, Vigor and the rounds of a Heart
 *    Attack) come one after another. Setting `followUpRolls`: automatic (default), each on the same card, which is
 *    updated; or manual, each on a card of its own with a button for the owners of the character.
 */

const loc = (key: string) => game.i18n.localize(key);

/** The last Fear check of an actor, recorded when it was rolled (see src/fear.ts). */
export interface FearCheckRecord {
    /** The creature's Fear penalty as a positive number (added to the Fear Table roll). */
    penalty: number;
    critFail: boolean;
}

export const FEAR_FLAG = 'fearCheck';

/** A roll the Fear result calls for, made after the card is shown. */
type Step = 'flee' | 'heartVigor' | 'heartRounds';

/**
 * A card of a failed Fear check, kept in the message's flag (`fearCard`) so later steps can add to it: the Fear Table
 * roll with its result, the follow-up rolls, what was applied and hints for the GM. HTML parts are rendered already.
 */
interface FearCard {
    actorUuid: string;
    actorName: string;
    title: string;
    table?: { name: string; roll: string; result: string };
    rolls: { label: string; roll: string; outcome: string }[];
    lines: string[];
    hints: string[];
    /** Steps still to roll; on a manual card the first one waits for its button. */
    steps: Step[];
}

const CARD_FLAG = 'fearCard';

/** Whether follow-up rolls are made at once (on the same card) or each by a button on a card of its own. */
export function registerFollowUpSetting() {
    game.settings.register(MODULE_ID, 'followUpRolls', {
        name: 'FEARCHECKS.Settings.FollowUp.Name',
        hint: 'FEARCHECKS.Settings.FollowUp.Hint',
        scope: 'world',
        config: true,
        type: String,
        default: 'auto',
        choices: { auto: 'FEARCHECKS.Settings.FollowUp.auto', manual: 'FEARCHECKS.Settings.FollowUp.manual' },
    });
}

const manualSteps = () => game.settings.get(MODULE_ID, 'followUpRolls') === 'manual';

/** The results of the Fear Table in the order of their ranges (1–3 … 22+), both core rules use the same rows. */
const TABLE_EFFECTS = [
    'adrenaline',
    'distracted',
    'vulnerable',
    'shaken',
    'markOfFear',
    'frightened',
    'panicked',
    'minorPhobia',
    'majorPhobia',
    'heartAttack',
] as const;

type TableEffect = (typeof TABLE_EFFECTS)[number];

/** The upper end of each row's range when there is no table (as in the core rules: ≤3, 4–6 … 20–21, 22+). */
const FEAR_ROWS: [number, TableEffect][] = [
    [3, 'adrenaline'],
    [6, 'distracted'],
    [9, 'vulnerable'],
    [12, 'shaken'],
    [13, 'markOfFear'],
    [15, 'frightened'],
    [17, 'panicked'],
    [19, 'minorPhobia'],
    [21, 'majorPhobia'],
    [Infinity, 'heartAttack'],
];

async function applyStatus(actor: any, id: string): Promise<string | null> {
    const status = statusById(id);
    if (!status) return null;
    if (!actor.statuses.has(id)) await toggleStatus(actor, id, true);
    return loc(status.name ?? id);
}

/**
 * Panicked (Fear Table, Terror for Extras): the character is Shaken and immediately moves its full Pace plus running
 * die away from the danger (a follow-up step: the roll says how far, out of turn).
 */
async function panic(actor: any, card: FearCard) {
    const shaken = await applyStatus(actor, 'shaken');
    if (shaken) card.lines.push(shaken);
    card.steps.push('flee');
}

/** A formula term with its sign and a label, e.g. " - 2[Brave]". */
function term(value: number, label: string): string {
    if (!value) return '';
    return ` ${value > 0 ? '+' : '-'} ${Math.abs(value)}[${label.replace(/[[\]]/g, '')}]`;
}

/**
 * Rolls on the Fear Table: its formula (d20 without a table) plus the creature's Fear penalty and further bonuses
 * (Critical Failure on Terror, Brave), then applies the result. Totals outside the table's ranges count as its first or
 * last row.
 * - No table (none chosen, no core rules module): the module rolls, applies the row and names it (no rules text).
 * - A core rules table: its card shows the result, which is applied.
 * - Another table chosen in the setting: its card shows the result, applied only if the setting says so.
 */
async function rollFearTable(actor: any, bonuses: { value: number; label: string }[], card: FearCard) {
    const table: any = await fearTable();
    const tableMods = FEAR_MODIFIERS
        .filter((m) => m.table)
        .map((m) => ({ item: fearModifierItem(actor, m), value: m.table! }))
        .filter((m) => m.item)
        .map((m) => ({ value: m.value, label: m.item.name }));
    const results: any[] = table ? [...table.results].sort((a: any, b: any) => a.range[0] - b.range[0]) : [];
    const base = String(table?.formula ?? '').trim() || '1d20';
    const formula = `${base}${[...bonuses, ...tableMods].map((b) => term(b.value, b.label)).join('')}`;
    const roll = await new Roll(formula).evaluate();
    // The roll is shown on the summary card (no card of its own); its dice land before the result is applied.
    await showDice(roll);

    if (!table) {
        const effect = FEAR_ROWS.find(([max]) => roll.total <= max)![1];
        card.table = { roll: await roll.render(), name: loc('FEARCHECKS.FearTable'), result: resultBlock({ name: loc(`FEARCHECKS.Result.${effect}`) }) };
        await applyTableEffect(actor, effect, null, card);
        return;
    }

    if (!results.length) {
        // An empty table (e.g. a new one chosen in the settings): show the roll and leave the result to the GM.
        const message = game.i18n.format('FEARCHECKS.TableEmpty', { table: table.name });
        ui.notifications.warn(message);
        card.table = { roll: await roll.render(), name: table.name, result: '' };
        card.hints.push(`${message} ${loc('FEARCHECKS.ApplyManually')}`);
        return;
    }
    // Bonuses can push the total past the table: it then counts as the first or last row.
    const low = results[0].range[0];
    const high = results.at(-1).range[1];
    const total = Math.min(Math.max(roll.total, low), high);
    const drawn = table.getResultsForRoll(total);
    // Marks the results as drawn (tables without replacement) without a card of their own.
    await table.draw({ roll, results: drawn, displayChat: false });
    card.table = {
        roll: await roll.render(),
        name: table.name,
        result: (await Promise.all(drawn.map((r: any) => resultHtml(r, table)))).join(''),
    };

    const index = results.findIndex((r: any) => r.id === drawn[0]?.id);
    const apply = isStandardTable(table) || customTableEffects();
    const effect = apply && results.length === TABLE_EFFECTS.length ? TABLE_EFFECTS[index] : undefined;
    if (!effect) {
        card.hints.push(loc('FEARCHECKS.ApplyManually'));
        return;
    }
    await applyTableEffect(actor, effect, table, card, drawn[0]);
}

const escape = (text: string) => foundry.utils.escapeHTML?.(text) ?? text;

const enrich = (html: string, relativeTo?: any): Promise<string> => {
    const editor = (foundry as any).applications?.ux?.TextEditor?.implementation ?? (globalThis as any).TextEditor;
    return editor.enrichHTML(html, { relativeTo, secrets: false });
};

/** One result on the card: image, title (a link to the linked document, if any) and description; each if present. */
function resultBlock({ name, img, link, description }: { name: string; img?: string; link?: string; description?: string }): string {
    const title = link ?? (name ? escape(name) : '');
    return `<div class="fear-checks-result">
        ${img ? `<img src="${escape(img)}" alt="">` : ''}
        <div class="fear-checks-result-body">
            ${title ? `<h4>${title}</h4>` : ''}
            ${description ? `<div class="fear-checks-result-text">${description}</div>` : ''}
        </div>
    </div>`;
}

/** A table result in full, as the table's own card would show it. */
async function resultHtml(result: any, table: any): Promise<string> {
    if (!result) return '';
    const text = String(result.description ?? '');
    const uuid: string | undefined = result.documentUuid ?? undefined;
    // Text results often have no name of their own (the core rules' tables put "<b>Title:</b> …" in the description),
    // and Foundry then returns the description as the name: it is only a title if it is plain text of its own.
    const raw = String(result.name || result.text || '').trim();
    const name = raw && raw !== text.trim() && !/<[a-z][^>]*>/i.test(raw) ? raw : '';
    const link = uuid ? await enrich(`@UUID[${uuid}]${name ? `{${name.replace(/[{}]/g, '')}}` : ''}`, table) : undefined;
    const description = text ? await enrich(text, table) : undefined;
    return resultBlock({ name, img: result.img || undefined, link, description });
}

async function applyTableEffect(actor: any, effect: TableEffect, table: any | null, card: FearCard, result?: any) {
    const lines = card.lines;
    const add = (name: string | null) => name && lines.push(name);
    switch (effect) {
        case 'adrenaline':
            return add(await adrenalineSurge(actor, result));
        case 'distracted':
        case 'vulnerable':
        case 'shaken':
            return add(await applyStatus(actor, effect));
        case 'markOfFear':
            return add(await applyStatus(actor, 'stunned'));
        case 'frightened': {
            // Gains Hesitant for the encounter (the Frightened status); already Hesitant: Panicked instead.
            const hesitant = actor.statuses.has('frightened') || actor.items.some((i: any) => i.type === 'hindrance' && i.system?.swid === 'hesitant');
            if (hesitant) return panic(actor, card);
            return add(await applyStatus(actor, 'frightened'));
        }
        case 'panicked':
            return panic(actor, card);
        case 'minorPhobia':
        case 'majorPhobia': {
            const phobia: any = await phobiaFor(table);
            if (!phobia) return card.hints.push(loc('FEARCHECKS.ApplyManually'));
            const data = phobia.toObject();
            data.system.major = effect === 'majorPhobia';
            await actor.createEmbeddedDocuments('Item', [data]);
            return add(`${phobia.name} ${loc(data.system.major ? 'SWADE.Major' : 'SWADE.Minor')}`);
        }
        case 'heartAttack':
            return card.steps.push('heartVigor');
    }
}

/**
 * Adrenaline Surge: the character acts as if it had a Joker this action, i.e. +2 to Trait and damage rolls. An effect
 * with the system's global modifiers (which the system's rolls and Better Rolls 2 both apply), named and described by
 * the table's result; it lasts like the table's Distracted (the system's duration for "until the end of the next
 * turn"). The combatant's Joker is left alone: it would add the same bonus again.
 */
async function adrenalineSurge(actor: any, result: any): Promise<string> {
    const text = String(result?.description ?? result?.text ?? '');
    const name = /^(?:<[^>]+>)*\s*([^:<]{3,40}):/.exec(text)?.[1]?.trim() || loc('FEARCHECKS.Result.adrenaline');
    const changes = ['system.stats.globalMods.trait', 'system.stats.globalMods.damage'].map((key) => ({ key, type: 'add', value: '2' }));
    await actor.createEmbeddedDocuments('ActiveEffect', [
        {
            name,
            img: result?.img && !String(result.img).includes('d20') ? result.img : 'icons/svg/upgrade.svg',
            description: text,
            duration: { value: 2, units: 'rounds', expiry: 'turnEnd' },
            system: { changes },
            flags: { [MODULE_ID]: { fearResult: 'adrenaline' } },
        },
    ]);
    return name;
}

/** Runs a follow-up step: its roll (dice shown) goes on the card, its consequences are applied; it may add a step. */
async function runStep(actor: any, step: Step, card: FearCard) {
    const label = loc(`FEARCHECKS.Step.${step}.Label`);
    const add = async (roll: any, outcome: string) => {
        await showDice(roll);
        card.rolls.push({ label, roll: await roll.render(), outcome });
    };
    switch (step) {
        case 'flee': {
            const roll = await runningDieRoll(actor);
            if (!roll) {
                // Pace data not as expected: the system's own roll (with its card).
                await rollAndWait(() => actor.rollRunningDie());
                return;
            }
            return add(roll, game.i18n.format('FEARCHECKS.Step.flee.Outcome', { name: actor.name, distance: roll.total }));
        }
        case 'heartVigor': {
            // The system's Vigor roll (Wild Die, wounds, Fatigue, effects) without its card or dialog. The roll it returns
            // cannot be evaluated as it is (its pool's dice stay empty): it is built again from its formula.
            const base: any = await actor.rollAttribute('vigor', { suppressChat: true, additionalMods: [{ label: loc('SWADE.HeartAttack'), value: -2 }] });
            if (!base) return;
            const RollClass = base.constructor;
            const roll: any = await new RollClass(base.formula, base.data, base.options).evaluate();
            const success = (roll.successes ?? 0) >= 1;
            await add(roll, loc(`FEARCHECKS.Step.heartVigor.${success ? 'Success' : 'Failure'}`));
            if (success) {
                const name = await applyStatus(actor, 'stunned');
                if (name) card.lines.push(name);
                return;
            }
            for (const id of ['incapacitated', 'heart-attack']) {
                const name = await applyStatus(actor, id);
                if (name) card.lines.push(name);
            }
            card.steps.unshift('heartRounds');
            return;
        }
        case 'heartRounds': {
            const roll = await new Roll(`2d6[${loc('FEARCHECKS.Step.heartRounds.Die')}]`).evaluate();
            const outcome = game.i18n.format('FEARCHECKS.Step.heartRounds.Outcome', { rounds: roll.total });
            await add(roll, outcome);
            const effect = actor.effects.find((e: any) => e.statuses?.has('heart-attack'));
            await effect?.update({ duration: { value: roll.total, units: 'rounds' } });
            card.lines.push(`${loc('SWADE.HeartAttack')}: ${outcome}`);
            return;
        }
    }
}

/** Asks for the Fear penalty and a Critical Failure when no check was recorded (e.g. rolled by hand). */
async function askCheck(): Promise<FearCheckRecord | null> {
    const fields = foundry.applications.fields;
    const penalty = fields.createFormGroup({
        label: loc('FEARCHECKS.Penalty'),
        hint: loc('FEARCHECKS.PenaltyHint'),
        input: fields.createNumberInput({ name: 'penalty', value: 0, step: 1 }),
    });
    const critFail = fields.createFormGroup({
        label: loc('FEARCHECKS.CriticalFailure'),
        input: fields.createCheckboxInput({ name: 'critFail' }),
    });
    const result = await foundry.applications.api.DialogV2.prompt({
        window: { title: loc('FEARCHECKS.Title'), icon: 'fa-solid fa-face-scream' },
        position: { width: 360 },
        content: `<fieldset>${penalty.outerHTML}${critFail.outerHTML}</fieldset>`,
        ok: {
            label: loc('SWADE.Roll'),
            callback: (_event: Event, button: any) => {
                const form = button.form.elements;
                return { penalty: Math.abs(Number(form.penalty.value) || 0), critFail: !!form.critFail.checked };
            },
        },
        rejectClose: false,
    });
    return result ?? null;
}

/** Runs a step; if it fails, the card says what is left to do by hand instead of the process stopping silently. */
async function safeStep(actor: any, step: Step, card: FearCard) {
    try {
        await runStep(actor, step, card);
    } catch (error) {
        console.error(`${MODULE_ID} | follow-up roll ${step} failed`, error);
        card.steps = [];
        card.hints.push(`${loc(`FEARCHECKS.Step.${step}.Label`)}: ${loc('FEARCHECKS.ApplyManually')}`);
    }
}

/** The card's HTML: Fear Table, follow-up rolls, the button of a waiting step, what was applied, hints. */
function renderCard(card: FearCard, waiting?: Step): string {
    const section = (name: string, body: string) => `<section class="fear-checks-section"><div class="fear-checks-section-name">${escape(name)}</div>${body}</section>`;
    const table = card.table ? section(card.table.name, `${card.table.roll}${card.table.result}`) : '';
    const rolls = card.rolls.map((r) => section(r.label, `${r.roll}<p class="fear-checks-outcome">${escape(r.outcome)}</p>`)).join('');
    const button = waiting
        ? section(
              loc(`FEARCHECKS.Step.${waiting}.Label`),
              `<button type="button" data-fear-checks-step><i class="fa-solid fa-dice"></i> ${escape(loc(`FEARCHECKS.Step.${waiting}.Button`))}</button>`,
          )
        : '';
    const applied = card.lines.length
        ? `<div class="fear-checks-applied"><div class="fear-checks-section-name">${escape(game.i18n.format('FEARCHECKS.Applied', { name: card.actorName }))}</div><ul>${card.lines.map((l) => `<li>${escape(l)}</li>`).join('')}</ul></div>`
        : '';
    const hints = card.hints.map((h) => `<p class="fear-checks-hint">${escape(h)}</p>`).join('');
    return `<div class="fear-checks-summary">${table}${rolls}${button}${applied}${hints}</div>`;
}

async function postCard(actor: any, card: FearCard, waiting?: Step) {
    return ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor: card.title,
        content: renderCard(card, waiting),
        flags: { [MODULE_ID]: { [CARD_FLAG]: card } },
    });
}

async function updateCard(message: any, card: FearCard, waiting?: Step) {
    await message.update({ content: renderCard(card, waiting), [`flags.${MODULE_ID}.${CARD_FLAG}`]: card });
}

/**
 * Rolls the card's remaining steps. Automatic: one after another on this card. Manual: the next step gets a card of
 * its own (with the steps after it), whose button continues here.
 */
async function continueSteps(actor: any, message: any, card: FearCard) {
    while (card.steps.length) {
        if (manualSteps()) {
            const next: FearCard = { ...card, table: undefined, rolls: [], lines: [], hints: [], steps: [...card.steps] };
            card.steps = [];
            await updateCard(message, card);
            await postCard(actor, next, next.steps[0]);
            return;
        }
        await safeStep(actor, card.steps.shift()!, card);
        await updateCard(message, card);
    }
}

/** The button of a manual step (shown to owners of the character who may change the card): rolls it on its card. */
export function renderFearStep(message: any, html: HTMLElement) {
    const card: FearCard | undefined = message.getFlag?.(MODULE_ID, CARD_FLAG);
    const root = html instanceof HTMLElement ? html : (html as any)?.[0];
    const button = root?.querySelector('[data-fear-checks-step]') as HTMLButtonElement | null;
    if (!card || !button) return;
    const actor: any = foundry.utils.fromUuidSync(card.actorUuid);
    if (!actor?.isOwner || !message.isOwner) {
        button.closest('.fear-checks-section')?.remove();
        return;
    }
    button.addEventListener('click', async (event) => {
        event.preventDefault();
        button.disabled = true;
        try {
            const state: FearCard = foundry.utils.deepClone(message.getFlag(MODULE_ID, CARD_FLAG));
            const step = state.steps.shift();
            if (!step) return;
            await safeStep(actor, step, state);
            await updateCard(message, state);
            await continueSteps(actor, message, state);
        } finally {
            button.disabled = false;
        }
    });
}

/**
 * Resolves a failed Fear check of the actor. Nausea: Shaken and a level of Fatigue, on a Critical Failure also the
 * Fear Table. Terror: Extras are Panicked, Wild Cards roll on the Fear Table (+2 on a Critical Failure). The
 * creature's Fear penalty and the Critical Failure come from the actor's last Fear check (or are asked for); the
 * record is used up.
 */
export async function resolveFear(actor: any, kind: 'nausea' | 'terror', enabled: boolean) {
    if (!enabled) return ui.notifications.warn('FEARCHECKS.Disabled', { localize: true });
    if (!actor) return ui.notifications.warn('FEARCHECKS.NoActor', { localize: true });
    if (!actor.isOwner) return ui.notifications.warn('FEARCHECKS.NoActor', { localize: true });

    const card: FearCard = {
        actorUuid: actor.uuid,
        actorName: actor.name,
        title: loc(kind === 'nausea' ? 'FEARCHECKS.Nausea' : 'FEARCHECKS.Terror'),
        rolls: [],
        lines: [],
        hints: [],
        steps: [],
    };
    const lines = card.lines;
    const immune = FEAR_MODIFIERS
        .filter((m) => m.immune)
        .map((m) => fearModifierItem(actor, m))
        .find(Boolean);
    if (immune) {
        await actor.unsetFlag(MODULE_ID, FEAR_FLAG);
        lines.push(game.i18n.format('FEARCHECKS.Immune', { source: immune.name }));
        return postCard(actor, card);
    }

    const check: FearCheckRecord | null = actor.getFlag(MODULE_ID, FEAR_FLAG) ?? (await askCheck());
    if (!check) return;
    await actor.unsetFlag(MODULE_ID, FEAR_FLAG);
    const penalty = { value: Math.abs(Number(check.penalty) || 0), label: loc('FEARCHECKS.Penalty') };

    if (kind === 'nausea') {
        const shaken = await applyStatus(actor, 'shaken');
        if (shaken) lines.push(shaken);
        const fatigue = actor.system.fatigue;
        if (fatigue && fatigue.value < fatigue.max) {
            await actor.update({ 'system.fatigue.value': fatigue.value + 1 });
            lines.push(`${loc('SWADE.Fatigue')} +1`);
        }
        if (check.critFail) await rollFearTable(actor, [penalty], card);
    } else if (!actor.isWildcard) {
        await panic(actor, card);
    } else {
        const crit = check.critFail ? [{ value: 2, label: loc('FEARCHECKS.CriticalFailure') }] : [];
        await rollFearTable(actor, [penalty, ...crit], card);
    }
    // The card first (the table's result), then the rolls the result calls for.
    const message = await postCard(actor, card);
    if (message) await continueSteps(actor, message, card);
}
