/**
 * The core rules modules the Fear rules come from (Pathfinder for Savage Worlds first: a Pathfinder world usually has
 * both active): their Fear Table, Phobia Hindrance and the page with the Fear rules.
 */
export const KNOWN_SOURCES = [
    {
        module: 'swpf-core-rules',
        pack: 'swpf-core-rules.swpf-rules',
        table: 'Compendium.swpf-core-rules.swpf-tables.RollTable.yzWdKVPeUw2mX1Qg',
        phobia: 'Compendium.swpf-core-rules.swpf-hindrances.Item.Rzjnbi0Vpj1KGxZI',
        rules: 'Compendium.swpf-core-rules.swpf-rules.JournalEntry.swpfcore04theadv.JournalEntryPage.04fear0000000000',
    },
    {
        module: 'swade-core-rules',
        pack: 'swade-core-rules.swade-rules',
        table: 'Compendium.swade-core-rules.swade-tables.RollTable.jhkI6HatGAeyflta',
        phobia: 'Compendium.swade-core-rules.swade-hindrances.Item.qg2JfyMripHqS1O0',
        rules: 'Compendium.swade-core-rules.swade-rules.JournalEntry.swadecor04theadv.JournalEntryPage.04fear0000000000',
    },
];

/** The known core rules modules that are active, in their order. */
export const activeSources = () => KNOWN_SOURCES.filter((s) => game.modules.get(s.module)?.active);

/** A page whose text only embeds or links another document (the Pathfinder rules' "Powers › Fear" page, the power). */
function isOnlyReference(html: string): boolean {
    const text = html
        .replace(/<[^>]+>/g, ' ')
        .replace(/@(?:Embed|UUID)\[[^\]]*\](?:\{[^}]*\})?/g, '')
        .trim();
    return !text;
}

const hasRules = (page: any) => page?.documentName === 'JournalEntryPage' && page.text?.content && !isOnlyReference(page.text.content);

/** A page named "Fear" in a rules compendium, the one of the Adventure Toolkit if there are several. */
async function fearPageIn(packId: string): Promise<any> {
    const pack = game.packs.get(packId);
    if (pack?.documentName !== 'JournalEntry') return null;
    const pages = (await pack.getDocuments())
        .flatMap((e: any) => e.pages.contents)
        .filter((p: any) => String(p.name ?? '').trim().toLocaleLowerCase() === 'fear' && hasRules(p));
    const toolkit = (p: any) => /adventure\s*tool\s*kit/i.test(String(p.parent?.name ?? ''));
    return pages.find(toolkit) ?? pages[0] ?? null;
}

/** The page with the Fear rules of the active core rules module, or null. */
export async function fearRulesPage(): Promise<any> {
    for (const source of activeSources()) {
        const page = await fromUuid(source.rules).catch(() => null);
        if (hasRules(page)) return page;
        const found = await fearPageIn(source.pack);
        if (found) return found;
    }
    return null;
}
