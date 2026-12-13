import { PACKS } from './constants.ts';
import { fearCheckItem, fearMacros } from './content.ts';
import { fearJournal } from './docs.ts';

/** The documents of the compendium packs, by pack (plain data, compiled by build/packs.ts). */
export function packContents(moduleId: string): Record<string, any[]> {
    return {
        [PACKS.items]: [fearCheckItem(moduleId)],
        [PACKS.macros]: fearMacros(moduleId),
        [PACKS.journals]: [fearJournal(moduleId)],
    };
}
