import { MODULE_ID } from './constants.ts';

/**
 * Buttons on the system's roll card of every Fear check (Better Rolls 2 shows the item's macro actions on its own
 * card), also after a success: a forgotten bonus or penalty may turn it into a failure afterwards. The roll is marked
 * when it is made (src/fear.ts, flag `fearRoll`); the buttons are shown to the
 * owners of the rolling actor and resolve the failure like the item's macro actions.
 */
export function renderFearButtons(message: any, html: HTMLElement) {
    if (!message.getFlag?.(MODULE_ID, 'fearRoll')) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor?.isOwner) return;
    const root = html instanceof HTMLElement ? html : (html as any)?.[0];
    const content = root?.querySelector('.message-content');
    if (!content || content.querySelector('.fear-checks-buttons')) return;

    const loc = (key: string) => game.i18n.localize(key);
    const buttons = document.createElement('div');
    buttons.className = 'fear-checks-buttons';
    for (const kind of ['nausea', 'terror'] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.innerHTML = `<i class="fa-solid fa-face-scream"></i> ${loc(kind === 'nausea' ? 'FEARCHECKS.Nausea' : 'FEARCHECKS.Terror')}`;
        button.addEventListener('click', async (event) => {
            event.preventDefault();
            buttons.querySelectorAll('button').forEach((b) => (b.disabled = true));
            try {
                await game.modules.get(MODULE_ID)?.api?.resolve(actor, kind);
            } finally {
                buttons.querySelectorAll('button').forEach((b) => (b.disabled = false));
            }
        });
        buttons.append(button);
    }
    content.append(buttons);
}
