#!/usr/bin/env node
// i18n-check: verifies translation keys in src/lib/i18n/translations/*.json
// against actual usage in the codebase.
//
// Reports:
//   - locale coverage (supported locales without files, files without registration)
//   - missing keys (used in code but absent from a locale file)
//   - unused keys (present in JSON but never referenced)
//   - locale parity (keys present in one locale but not the fallback)
//   - placeholder parity ({param} names must match across locales)
//
// Exit code 1 when any issue is found, 0 when clean

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(APP_ROOT, 'src');
const TRANSLATIONS_DIR = join(SRC_DIR, 'lib', 'i18n', 'translations');
const FALLBACK_LOCALE = 'en';
const REQUIRED_META = ['formatVersion', 'code', 'name', 'direction', 'hourCycle'];

const SCAN_EXTENSIONS = new Set(['.svelte', '.ts', '.js']);
const SKIP_DIRS = new Set(['node_modules', '.svelte-kit', 'build', 'dist']);

// ---------- helpers ----------

function* walk(dir) {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const stat = statSync(full);
        if (stat.isDirectory()) {
            if (!SKIP_DIRS.has(entry)) yield* walk(full);
        } else if (SCAN_EXTENSIONS.has(entry.slice(entry.lastIndexOf('.')))) {
            yield full;
        }
    }
}

function flattenJson(obj, prefix = '', out = new Map()) {
    for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
            flattenJson(v, key, out);
        } else {
            out.set(key, v);
        }
    }
    return out;
}

function extractPlaceholders(value) {
    if (typeof value !== 'string') return new Set();
    const names = new Set();
    let i = 0;
    while (i < value.length) {
        if (value[i] !== '{') {
            i++;
            continue;
        }
        let depth = 0;
        let j = i;
        for (; j < value.length; j++) {
            if (value[j] === '{') depth++;
            else if (value[j] === '}') {
                depth--;
                if (depth === 0) break;
            }
        }
        if (depth !== 0) break;
        const inner = value.slice(i + 1, j).trim();
        const nameMatch = inner.match(/^([A-Za-z_]\w*)\s*(?:,|$)/);
        if (nameMatch) names.add(nameMatch[1]);
        i = j + 1;
    }
    return names;
}

// ---------- load locales ----------

function loadLocales() {
    const locales = new Map();
    const rawLocales = new Map();
    const files = readdirSync(TRANSLATIONS_DIR).filter((f) => f.endsWith('.json'));
    for (const file of files) {
        const locale = file.replace(/\.json$/, '');
        const data = JSON.parse(readFileSync(join(TRANSLATIONS_DIR, file), 'utf8'));
        rawLocales.set(locale, data);
        locales.set(locale, flattenJson(data));
    }
    return { locales, rawLocales };
}

// ---------- scan sources ----------
const CALL_RE = /(?:\b(?:_|t|format)\(|\bget\(\s*[t_]\s*\)\s*\()\s*(['"`])([^'"`]+)\1/g;
const DOTTED_LITERAL_RE = /['"]([A-Za-z][\w]*(?:\.[\w]+)+)['"]/g;

function scanSources() {
    const usedStatic = new Map();
    const dynamicPatterns = [];
    const literals = new Set(); 

    for (const file of walk(SRC_DIR)) {
        const rel = relative(APP_ROOT, file);
        const src = readFileSync(file, 'utf8');

        for (const m of src.matchAll(CALL_RE)) {
            const key = m[2];
            if (key.includes('${')) {
                dynamicPatterns.push({ raw: key, file: rel });
                continue;
            }
            if (!key.includes('.')) continue;
            const window = src.slice(m.index, m.index + m[0].length + 300);
            const hasDefault = /\bdefault\s*:/.test(window);
            if (!usedStatic.has(key)) usedStatic.set(key, { file: rel, hasDefault });
        }

        for (const m of src.matchAll(DOTTED_LITERAL_RE)) {
            literals.add(m[1]);
        }
    }

    return { usedStatic, dynamicPatterns, literals };
}

function buildDynamicMatchers(patterns) {
    const prefixes = [];
    const suffixes = [];
    const unresolved = [];

    for (const { raw, file } of patterns) {
        const firstVar = raw.indexOf('${');
        const lastVarEnd = raw.lastIndexOf('}');
        const prefix = raw.slice(0, firstVar);
        const suffix = raw.slice(lastVarEnd + 1);

        if (prefix.includes('.')) prefixes.push({ prefix, file });
        else if (suffix) suffixes.push({ suffix, file });
        else unresolved.push({ raw, file });
    }

    return { prefixes, suffixes, unresolved };
}

// ---------- analysis ----------

function keySet(locales) {
    const all = new Set();
    for (const map of locales.values()) for (const k of map.keys()) all.add(k);
    return all;
}

function analyze({ locales, rawLocales }, { usedStatic, dynamicPatterns, literals }) {
    const allKeys = keySet(locales);
    const { prefixes, suffixes, unresolved } = buildDynamicMatchers(dynamicPatterns);

    const used = new Set(usedStatic.keys());
    for (const key of allKeys) {
        if (literals.has(key)) used.add(key);
    }
    for (const key of allKeys) {
        if (prefixes.some((p) => key.startsWith(p.prefix))) used.add(key);
        if (suffixes.some((s) => key.endsWith(s.suffix) && key.includes('.'))) used.add(key);
    }

    const issues = { meta: [], missing: [], unused: [], parity: [], placeholders: [] };

    const metaCodes = new Map();
    for (const [locale, data] of rawLocales) {
        const meta = data && typeof data === 'object' && !Array.isArray(data) ? data._meta : null;
        if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
            issues.meta.push(`${locale}.json: no "_meta" object`);
            continue;
        }
        for (const field of REQUIRED_META) {
            if (meta[field] === undefined) issues.meta.push(`${locale}.json: missing "_meta.${field}"`);
        }
        if (typeof meta.code === 'string') {
            if (!metaCodes.has(meta.code)) metaCodes.set(meta.code, locale);
            else if (metaCodes.get(meta.code) !== locale) {
                issues.meta.push(
                    `code "${meta.code}" is declared by both ${metaCodes.get(meta.code)}.json and ${locale}.json`
                );
            }
        }
    }

    const sections = new Set();
    const fallbackKeys = new Set();
    for (const map of locales.values()) {
        for (const k of map.keys()) sections.add(k.split('.')[0]);
    }
    const fallbackLocaleMap = locales.get(FALLBACK_LOCALE);
    if (fallbackLocaleMap) for (const k of fallbackLocaleMap.keys()) fallbackKeys.add(k);
    const literalKeys = [...literals].filter((lit) => {
        if (lit.includes('${')) return false;
        const first = lit.split('.')[0];
        if (!lit.includes('.') || !sections.has(first)) return false;
        if (fallbackKeys.has(`errors.${lit}`)) return false;
        return true;
    });
    for (const key of literalKeys) used.add(key);

    const localeList = [...locales.keys()];
    const missingCandidates = new Map(usedStatic);
    for (const key of literalKeys) {
        if (!missingCandidates.has(key)) missingCandidates.set(key, { file: '(literal)', hasDefault: false });
    }
    for (const [key, info] of [...missingCandidates.entries()].sort()) {
        const missingIn = localeList.filter((loc) => !locales.get(loc).has(key));
        if (missingIn.length === 0) continue;
        const inOther = localeList.filter((loc) => locales.get(loc).has(key));
        issues.missing.push({
            key,
            missingIn,
            presentIn: inOther,
            file: info.file,
            hasDefault: info.hasDefault,
        });
    }

    const unusedByLocale = new Map();
    for (const [loc, map] of locales) {
        for (const key of map.keys()) {
            if (key.startsWith('_')) continue;
            if (!used.has(key)) {
                if (!unusedByLocale.has(key)) unusedByLocale.set(key, []);
                unusedByLocale.get(key).push(loc);
            }
        }
    }
    for (const [key, locs] of [...unusedByLocale.entries()].sort()) {
        issues.unused.push({ key, locales: locs });
    }

    const fallback = locales.get(FALLBACK_LOCALE);
    if (fallback) {
        for (const [loc, map] of locales) {
            if (loc === FALLBACK_LOCALE) continue;
            for (const key of map.keys()) {
                if (!fallback.has(key)) issues.parity.push({ key, locale: loc, direction: `only in '${loc}'` });
            }
            for (const key of fallback.keys()) {
                if (!map.has(key)) issues.parity.push({ key, locale: loc, direction: `missing in '${loc}'` });
            }
        }
    }

    for (const [key, enVal] of fallback ?? []) {
        const enPh = extractPlaceholders(enVal);
        if (enPh.size === 0) continue;
        for (const [loc, map] of locales) {
            if (loc === FALLBACK_LOCALE || !map.has(key)) continue;
            const locPh = extractPlaceholders(map.get(key));
            const missing = [...enPh].filter((p) => !locPh.has(p));
            const extra = [...locPh].filter((p) => !enPh.has(p));
            if (missing.length || extra.length) {
                issues.placeholders.push({ key, locale: loc, missing, extra });
            }
        }
    }

    return { issues, stats: { usedStatic: usedStatic.size, allKeys: allKeys.size, used: used.size, unresolved } };
}

// ---------- report ----------

function printReport({ issues, stats }, { locales }) {
    const totalLocales = locales.size;
    const totalKeys = new Set();
    for (const map of locales.values()) for (const k of map.keys()) totalKeys.add(k);

    console.log(`i18n-check: ${totalLocales} locale(s), ${totalKeys.size} unique key(s), ` +
        `${stats.usedStatic} static call-site key(s), ${stats.used} resolved as used\n`);

    const section = (title, items, formatter) => {
        if (items.length === 0) return;
        console.log(`${title} (${items.length}):`);
        for (const item of items) console.log(`  ${formatter(item)}`);
        console.log('');
    };

    section('Language metadata', issues.meta, (s) => s);

    section('Missing keys (used in code, absent from locale file)', issues.missing, (m) => {
        const flags = [
            m.hasDefault ? 'has inline default' : null,
            m.presentIn.length ? `present in: ${m.presentIn.join(', ')}` : null,
        ].filter(Boolean).join('; ');
        return `${m.key}  [missing in: ${m.missingIn.join(', ')}]${flags ? `  (${flags})` : ''}  <- ${m.file}`;
    });

    section('Unused keys (in JSON, never referenced)', issues.unused, (u) =>
        `${u.key}  [in: ${u.locales.join(', ')}]`);

    section('Locale parity vs fallback', issues.parity, (p) =>
        `${p.key}  ${p.direction}`);

    section('Placeholder mismatches', issues.placeholders, (p) => {
        const parts = [];
        if (p.missing.length) parts.push(`missing: ${p.missing.join(', ')}`);
        if (p.extra.length) parts.push(`extra: ${p.extra.join(', ')}`);
        return `${p.key} [${p.locale}]  ${parts.join('; ')}`;
    });

    if (stats.unresolved.length) {
        console.log(`Unresolved dynamic keys (${stats.unresolved.length}):`);
        for (const u of stats.unresolved) console.log(`  ${u.raw}  <- ${u.file}`);
        console.log('');
    }

    const problemCount =
        issues.meta.length + issues.missing.length +
        issues.unused.length + issues.parity.length + issues.placeholders.length;

    if (problemCount === 0) {
        console.log('All checks passed.');
    } else {
        console.log(`Found ${problemCount} issue(s).`);
    }

    return problemCount;
}

// ---------- main ----------

const localeData = loadLocales();
const sourceData = scanSources();
const { issues, stats } = analyze(localeData, sourceData);
const problemCount = printReport({ issues, stats }, localeData);

process.exit(problemCount > 0 ? 1 : 0);
