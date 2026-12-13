import { MODULE_ID } from './constants.ts';
import { fearApi, registerFear, registerFearSettings } from './fear.ts';

Hooks.once('init', () => {
    registerFearSettings();
    registerFear();
    const module = game.modules.get(MODULE_ID);
    if (module) module.api = fearApi();
});
