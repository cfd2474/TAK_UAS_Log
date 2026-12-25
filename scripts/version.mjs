// Raises the version number and checks that everything that names it agrees.
//   node scripts/version.mjs next <patch|minor|major>   raise VERSION
//   node scripts/version.mjs check --before-tag         before the release commit is tagged
//   node scripts/version.mjs check                      after tagging
//   node scripts/version.mjs check --tag v1.2.3         when that tag is built
//   node scripts/version.mjs notes                      print the release notes of VERSION
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const versionFile = resolve(root, 'VERSION');
const composeFile = resolve(root, 'docker-compose.yml');
const COMPOSE_IMAGE = /(image: ghcr\.io\/cfd2474\/open-dronelog:)(\S+)/;
const FORMAT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const parse = (version) => version.match(FORMAT)?.slice(1).map(Number);
const compare = (a, b) => {
  const [left, right] = [parse(a), parse(b)];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index < 0 ? 0 : left[index] - right[index];
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

function currentVersion() {
  const version = readFileSync(versionFile, 'utf8').trim();
  return parse(version) ? version : fail(`VERSION must look like 1.2.3, but is "${version}"`);
}

function newestTag() {
  return execFileSync('git', ['tag', '--list', 'v*'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .map((tag) => tag.trim().slice(1))
    .filter(parse)
    .sort(compare)
    .pop();
}

function next(part) {
  const index = ['major', 'minor', 'patch'].indexOf(part);
  if (index < 0) fail('Use: next patch, next minor or next major');
  const numbers = parse(currentVersion()).map((n, i) => (i < index ? n : i === index ? n + 1 : 0));
  const version = numbers.join('.');
  writeFileSync(versionFile, `${version}\n`);
  writeFileSync(composeFile, readFileSync(composeFile, 'utf8').replace(COMPOSE_IMAGE, `$1${version}`));
  console.log(version);
}

const releaseNotes = () => readFileSync(resolve(root, 'docs/release-notes.md'), 'utf8').replaceAll('\r\n', '\n');

function notes() {
  const section = releaseNotes().split(/^(?=## )/m).find((text) => text.startsWith(`## v${currentVersion()} `));
  const text = section?.split('\n').slice(1).join('\n').trim();
  console.log(text || fail('docs/release-notes.md has no text for this version'));
}

function check(option, givenTag) {
  const version = currentVersion();
  const newest = releaseNotes().match(/^## v(\S+) — \d{4}-\d{2}-\d{2}\s*$/m)?.[1];
  if (newest !== version) fail(`The newest section of docs/release-notes.md is ${newest ?? 'missing'}, but VERSION is ${version}`);
  const image = readFileSync(composeFile, 'utf8').match(COMPOSE_IMAGE)?.[2];
  if (image !== version) fail(`docker-compose.yml names version ${image ?? 'none'}, but VERSION is ${version}`);
  if (option === '--tag') {
    if (givenTag !== `v${version}`) fail(`The tag is ${givenTag}, but VERSION is ${version}`);
  } else {
    const tag = newestTag();
    if (option === '--before-tag' && tag && compare(version, tag) <= 0) fail(`VERSION is ${version}, but v${tag} is already released`);
    if (!option && tag !== version) fail(`The newest tag is ${tag ? `v${tag}` : 'missing'}, but VERSION is ${version}`);
  }
  console.log(`Version ${version} is consistent.`);
}

const [command, option, value] = process.argv.slice(2);
if (command === 'next') next(option);
else if (command === 'check' && [undefined, '--before-tag', '--tag'].includes(option)) check(option, value);
else if (command === 'notes') notes();
else fail('Use: next <patch|minor|major>, notes, or check [--before-tag | --tag vX.Y.Z]');
