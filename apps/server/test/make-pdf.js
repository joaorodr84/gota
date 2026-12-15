// The builders live in src/invented.js because the staging seed (bin/seed-staging.js) needs them
// too and the image has no test folder. Tests keep importing them from here.
export { affideaPdf, makePdf } from '../src/invented.js';
