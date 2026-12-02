// Offline stand-in for `npx expo install --check`: every installed package that
// Expo SDK bundles natively must match the SDK's expected version range, or
// Expo Go / dev builds will crash at runtime.
const bundled = require('expo/bundledNativeModules.json');
const semver = require('semver');
let bad = 0;
for (const [name, range] of Object.entries(bundled)) {
  let version;
  try {
    version = require(`${name}/package.json`).version;
  } catch {
    continue;
  }
  if (!semver.satisfies(version, range)) {
    console.error(`${name}@${version} does not match Expo SDK range ${range}`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log('All Expo native module versions match the SDK.');
