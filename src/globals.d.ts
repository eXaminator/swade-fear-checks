// Foundry VTT and the SWADE system are provided at runtime. They are typed loosely on purpose:
// the module relies on documented behaviour and keeps the surface it touches small.
declare const foundry: any;
declare const game: any;
declare const CONFIG: any;
declare const CONST: any;
declare const Hooks: any;
declare const ui: any;
declare const Actor: any;
declare const Item: any;
declare const ActiveEffect: any;
declare function fromUuid(uuid: string): Promise<any>;
declare function getDocumentClass(name: string): any;
declare const ChatMessage: any;
declare const Roll: any;
