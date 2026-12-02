// fingerprint.config.js
// O runtimeVersion usa a política `fingerprint` (ver app.json). Os scripts do
// package.json não mudam o código nativo, mas entravam na conta: acrescentar um
// script fazia o OTA seguinte deixar de chegar à build instalada.
const { SourceSkips } = require('expo/fingerprint');

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: SourceSkips.PackageJsonScriptsAll,
};
