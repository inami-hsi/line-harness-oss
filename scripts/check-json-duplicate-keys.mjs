#!/usr/bin/env node
/**
 * JSON の重複キー検査。
 *
 * git の自動マージは、両側が同じキーのブロックを別々の位置に足したとき、衝突と
 * みなさず両方を残すことがある。JSON.parse は重複キーを黙って後勝ちにするので、
 * 片方の設定が無視されたまま CI も素通りする。
 *
 * 実際に upstream マージで root package.json の "pnpm" が二重になり、fork 側の
 * セキュリティ用 overrides が丸ごと効かなくなった事故があったため、機械で見張る。
 *
 * 使い方:
 *   node scripts/check-json-duplicate-keys.mjs path/a.json path/b.json
 *   git ls-files '*.json' | node scripts/check-json-duplicate-keys.mjs
 *
 * 重複または解析不能が1件でもあれば exit 1。
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * 整形済みの JSON テキストから、同一オブジェクト内で重複しているキーを拾う。
 *
 * JSON.parse は重複を教えてくれないので、生テキストを走査する。文字列リテラルを
 * エスケープ込みで読み飛ばし、`{` `}` でオブジェクトの入れ子を数え、直後の非空白が
 * `:` のものだけをキーとみなす。正しい JSON では値の文字列の後ろに `:` は来ない。
 */
export function findDuplicateKeys(text) {
  const duplicates = [];
  const stack = [];
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (ch === '{') {
      stack.push(new Set());
      i += 1;
      continue;
    }
    if (ch === '}') {
      stack.pop();
      i += 1;
      continue;
    }
    if (ch !== '"') {
      i += 1;
      continue;
    }

    let j = i + 1;
    let name = '';
    while (j < text.length) {
      if (text[j] === '\\') {
        name += text[j + 1] ?? '';
        j += 2;
        continue;
      }
      if (text[j] === '"') break;
      name += text[j];
      j += 1;
    }

    let k = j + 1;
    while (k < text.length && /\s/.test(text[k])) k += 1;

    if (text[k] === ':' && stack.length > 0) {
      const keys = stack[stack.length - 1];
      if (keys.has(name)) duplicates.push({ key: name, depth: stack.length });
      else keys.add(name);
    }

    i = j + 1;
  }

  return duplicates;
}

function collectPaths(argv) {
  const args = argv.slice(2).filter((a) => a !== '-');
  if (args.length > 0) return args;
  let stdin = '';
  try {
    stdin = readFileSync(0, 'utf8');
  } catch {
    return [];
  }
  return stdin.split('\n').map((s) => s.trim()).filter(Boolean);
}

function main() {
  const paths = collectPaths(process.argv);
  if (paths.length === 0) {
    process.stderr.write('No JSON files given (pass paths or pipe a file list).\n');
    process.exit(1);
  }

  const problems = [];
  let checked = 0;

  for (const path of paths) {
    let text;
    try {
      text = readFileSync(path, 'utf8');
    } catch (err) {
      problems.push(`${path}: cannot read (${err.message})`);
      continue;
    }
    // BOM は JSON.parse が受け付けない。
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    if (text.trim() === '') continue;

    try {
      JSON.parse(text);
    } catch (err) {
      problems.push(`${path}: parse error (${err.message})`);
      continue;
    }

    checked += 1;
    for (const { key, depth } of findDuplicateKeys(text)) {
      problems.push(`${path}: duplicate key "${key}" (depth ${depth})`);
    }
  }

  if (problems.length > 0) {
    for (const line of problems) process.stdout.write(`[FAIL] ${line}\n`);
    process.stdout.write(`${problems.length} problem(s) in ${paths.length} file(s).\n`);
    process.exit(1);
  }

  process.stdout.write(`OK — ${checked} JSON file(s) have no duplicate keys.\n`);
}

// テストから import されたときに stdin を読みにいかないよう、CLI 実行時だけ動かす。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
