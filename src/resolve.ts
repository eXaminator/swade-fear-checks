import { MODULE_ID } from './constants.ts';
import { rollAndWait, waitForDice } from './dice.ts';
import { rollRunningDie } from './rolls.ts';
import { statusById, toggleStatus } from './statuses.ts';
import { FEAR_MODIFIERS, fearModifierItem } from './modifiers.ts';
import { customTableEffects, fearTable, isStandardTable, phobiaFor } from './table.ts';

/**
 * Resolving a failed Fear check (the macros "Fear: Nausea" and "Fear: Terror"). The consequences follow the Fear
 * rules of the core rules; the Fear Table is chosen in src/table.ts. With a table, its result text is shown by the
 * table's own chat card and the module applies what the result means (by row, for tables laid out like the core rules'
 * one). Without a table the module rolls itself on the rows of the core rules (FEAR_ROWS) and only names the result.
 */

const loc = (key: string) => game.i18n.localize(key);

/** The last Fear check of an actor, recorded when it was rolled (see src/fear.ts). */
export interface FearCheckRecord {
    /** The creature's Fear penalty as a positive number (added to the Fear Table roll). */
    penalty: number;
    critFail: boolean;
}

export const FEAR_FLAG = 'fearCheck';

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
 * Panicked (Fear Table, Terror for Extras): the character immediately moves its full Pace plus running die away from
 * the danger and is Shaken. Nothing lasts but Shaken: the move is made at once (the roll says how far), out of turn.
 */
async function panic(actor: any, lines: string[]) {
    const shaken = await applyStatus(actor, 'shaken');
    if (shaken) lines.push(shaken);
    await rollAndWait(() => rollRunningDie(actor));
}

/** A formula term with its sign and a label, e.g. " - 2[Brave]". */
function term(value: number, label: string): string {
    if (!value) return '';
    return ` ${value > 0 ? '+' : '-'} ${Math.abs(value)}[${label.replace(/[[\]]/g, '')}]`;
}

/**
 * Rolls on the Fear Table: d20 plus the creature's Fear penalty and further bonuses (Critical Failure on Terror,
 * Brave), then applies the result. Totals outside the table count as its first or last row.
 * - No table (none chosen, no core rules module): the module rolls, applies the row and names it (no rules text).
 * - A core rules table: its card shows the result, which is applied.
 * - Another table chosen in the setting: its card shows the result, applied only if the setting says so.
 */
async function rollFearTable(actor: any, bonuses: { value: number; label: string }[], lines: string[]) {
    const table: any = await fearTable();
    const tableMods = FEAR_MODIFIERS
        .filter((m) => m.table)
        .map((m) => ({ item: fearModifierItem(actor, m), value: m.table! }))
        .filter((m) => m.item)
        .map((m) => ({ value: m.value, label: m.item.name }));
    const formula = `1d20${[...bonuses, ...tableMods].map((b) => term(b.value, b.label)).join('')}`;
    const roll = await new Roll(formula).evaluate();

    if (!table) {
        const effect = FEAR_ROWS.find(([max]) => roll.total <= max)![1];
        const name = loc(`FEARCHECKS.Result.${effect}`);
        const flavor = `${loc('FEARCHECKS.FearTable')}: ${name}`;
        await rollAndWait(() => roll.toMessage({ flavor, speaker: ChatMessage.getSpeaker({ actor }) }));
        await applyTableEffect(actor, effect, null, lines);
        return;
    }

    const results = [...table.results].sort((a: any, b: any) => a.range[0] - b.range[0]);
    if (!results.length) return;
    const total = Math.min(Math.max(roll.total, results[0].range[0]), results.at(-1).range[1]);
    const drawn = table.getResultsForRoll(total);
    // The table's card shows the roll: its dice land before the result is applied.
    await rollAndWait(() => table.draw({ roll, results: drawn, displayChat: true }));

    const index = results.findIndex((r: any) => r.id === drawn[0]?.id);
    const apply = isStandardTable(table) || customTableEffects();
    const effect = apply && results.length === TABLE_EFFECTS.length ? TABLE_EFFECTS[index] : undefined;
    if (!effect) {
        lines.push(loc('FEARCHECKS.ApplyManually'));
        return;
    }
    await applyTableEffect(actor, effect, table, lines, drawn[0]);
}

async function applyTableEffect(actor: any, effect: TableEffect, table: any | null, lines: string[], result?: any) {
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
            if (hesitant) return panic(actor, lines);
            return add(await applyStatus(actor, 'frightened'));
        }
        case 'panicked':
            return panic(actor, lines);
        case 'minorPhobia':
        case 'majorPhobia': {
            const phobia: any = await phobiaFor(table);
            if (!phobia) return add(loc('FEARCHECKS.ApplyManually'));
            const data = phobia.toObject();
            data.system.major = effect === 'majorPhobia';
            await actor.createEmbeddedDocuments('Item', [data]);
            return add(`${phobia.name} ${loc(data.system.major ? 'SWADE.Major' : 'SWADE.Minor')}`);
        }
        case 'heartAttack':
            return heartAttack(actor, lines);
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

/** Vigor −2: success means Stunned, failure Incapacitated and dying in 2d6 rounds (the Heart Attack status). */
async function heartAttack(actor: any, lines: string[]) {
    const label = loc('SWADE.HeartAttack');
    const roll = await rollAndWait<any>(() => actor.rollAttribute('vigor', { title: label, flavour: label, additionalMods: [{ label, value: -2 }] }));
    if (!roll) return;
    if ((roll.successes ?? 0) >= 1) {
        const name = await applyStatus(actor, 'stunned');
        if (name) lines.push(name);
        return;
    }
    for (const id of ['incapacitated', 'heart-attack']) {
        const name = await applyStatus(actor, id);
        if (name) lines.push(name);
    }
    const rounds = await new Roll('2d6').evaluate();
    await waitForDice(await rounds.toMessage({ flavor: label, speaker: ChatMessage.getSpeaker({ actor }) }));
    const effect = actor.effects.find((e: any) => e.statuses?.has('heart-attack'));
    await effect?.update({ duration: { value: rounds.total, units: 'rounds' } });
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

async function summary(actor: any, kind: 'nausea' | 'terror', lines: string[]) {
    const title = loc(kind === 'nausea' ? 'FEARCHECKS.Nausea' : 'FEARCHECKS.Terror');
    const list = lines.length ? `<ul>${lines.map((l) => `<li>${foundry.utils.escapeHTML?.(l) ?? l}</li>`).join('')}</ul>` : '';
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<h3>${title}</h3>${list}` });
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

    const lines: string[] = [];
    const immune = FEAR_MODIFIERS
        .filter((m) => m.immune)
        .map((m) => fearModifierItem(actor, m))
        .find(Boolean);
    if (immune) {
        await actor.unsetFlag(MODULE_ID, FEAR_FLAG);
        lines.push(game.i18n.format('FEARCHECKS.Immune', { source: immune.name }));
        return summary(actor, kind, lines);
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
        if (check.critFail) await rollFearTable(actor, [penalty], lines);
    } else if (!actor.isWildcard) {
        await panic(actor, lines);
    } else {
        const crit = check.critFail ? [{ value: 2, label: loc('FEARCHECKS.CriticalFailure') }] : [];
        await rollFearTable(actor, [penalty, ...crit], lines);
    }
    await summary(actor, kind, lines);
}
