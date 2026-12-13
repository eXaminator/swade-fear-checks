import { MODULE_ID } from './constants';
import { fearApi, registerFear, registerFearSettings } from './fear';

Hooks.once('init', () => {
    registerFearSettings();
    registerFear();
    const module = game.modules.get(MODULE_ID);
    if (module) module.api = fearApi();
});
