// Runs inside `npm version`: copies the new package.json version to app.json.
const fs = require('fs');
const { version } = require('../package.json');
const text = fs.readFileSync('app.json', 'utf8');
fs.writeFileSync('app.json', text.replace(/("version": ")[^"]+(")/, `$1${version}$2`));
