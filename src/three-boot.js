// Loads the 3D character module and announces it to the classic scripts on the page.
import { createCharacter3D } from './character3d.js';
import { createModelCharacter } from './model3d.js';

window.Companion3D = { create: createCharacter3D, createModel: createModelCharacter };
window.dispatchEvent(new Event('companion3d-ready'));
