export const MODULE_ID = 'swade-fear-checks';

/** The module's compendium packs (see public/module.json); plain data, imported by the build (build/packs.ts), too. */
export const PACKS = {
    items: 'items',
    macros: 'macros',
    journals: 'journals',
} as const;
