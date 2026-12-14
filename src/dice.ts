/**
 * Dice So Nice: code that continues with the result of a roll (applies a status, rolls on, posts a summary) waits
 * until the dice have been shown, so the result does not appear before the dice land. Without the module nothing
 * waits.
 */

/** Longest wait for one animation, in case Dice So Nice never reports it as done (e.g. the canvas is off). */
const MAX_WAIT_MS = 15000;

function waitForMessage(id: string): Promise<unknown> {
    const dice3d = (game as any).dice3d;
    if (!dice3d?.waitFor3DAnimationByMessageID || !id) return Promise.resolve();
    return Promise.race([dice3d.waitFor3DAnimationByMessageID(id), new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
}

/** Waits for the dice of a chat message (a message, or its id). */
export async function waitForDice(message: any): Promise<void> {
    const id = typeof message === 'string' ? message : message?.id;
    if (id) await waitForMessage(id);
}

/**
 * Runs something that rolls (a system roll, a table draw, …) and waits for the dice of every chat message with
 * rolls this user created meanwhile; returns its result.
 */
export async function rollAndWait<T>(run: () => Promise<T>): Promise<T> {
    if (!(game as any).dice3d) return run();
    const ids: string[] = [];
    const hook = Hooks.on('createChatMessage', (message: any) => {
        if (message.isAuthor && message.rolls?.length) ids.push(message.id);
    });
    let result: T;
    try {
        result = await run();
    } finally {
        Hooks.off('createChatMessage', hook);
    }
    await Promise.all(ids.map(waitForMessage));
    return result;
}

/** Shows the dice of a roll that gets no chat message of its own (it is rendered into another card). */
export async function showDice(roll: any): Promise<void> {
    const dice3d = (game as any).dice3d;
    if (!dice3d?.showForRoll) return;
    await Promise.race([dice3d.showForRoll(roll, game.user, true), new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
}
