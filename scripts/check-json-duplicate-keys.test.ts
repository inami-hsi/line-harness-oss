import { describe, expect, it } from 'vitest';
// @ts-expect-error Node-only checker is intentionally plain JS, also usable as a CLI.
import { findDuplicateKeys } from './check-json-duplicate-keys.mjs';

describe('findDuplicateKeys', () => {
  it('重複がなければ何も返さない', () => {
    expect(findDuplicateKeys('{"a": 1, "b": {"a": 2}}')).toEqual([]);
  });

  it('同じオブジェクト内の重複キーを拾う', () => {
    expect(findDuplicateKeys('{"a": 1, "a": 2}')).toEqual([{ key: 'a', depth: 1 }]);
  });

  // 実際に起きた事故: fork は devDependencies の前、upstream は後ろに "pnpm" を
  // 置いており、git が別々の追加とみなして両方残した。
  it('離れた位置に置かれた同名ブロックの重複を拾う', () => {
    const text = [
      '{',
      '  "pnpm": { "overrides": { "hono": "4.13.11" } },',
      '  "devDependencies": { "vitest": "^2.1.0" },',
      '  "pnpm": { "overrides": { "hono": "^4.13.14" } }',
      '}',
    ].join('\n');
    expect(findDuplicateKeys(text)).toEqual([{ key: 'pnpm', depth: 1 }]);
  });

  it('入れ子ごとにキーを数えるので、別オブジェクトの同名キーは重複ではない', () => {
    const text = '{"x": {"name": 1}, "y": {"name": 2}}';
    expect(findDuplicateKeys(text)).toEqual([]);
  });

  it('値の文字列をキーと取り違えない', () => {
    // 値が ':' を含んでいても、キー判定は「閉じ引用符の次の非空白が ':'」で行う。
    expect(findDuplicateKeys('{"url": "https://example.com", "note": "a: b"}')).toEqual([]);
  });

  it('エスケープされた引用符をまたいでも文字列を読み切る', () => {
    expect(findDuplicateKeys('{"a": "say \\"hi\\"", "a": 1}')).toEqual([{ key: 'a', depth: 1 }]);
  });

  it('キーに波括弧が入っていても入れ子を数え違えない', () => {
    expect(findDuplicateKeys('{"a{b}": 1, "a{b}": 2}')).toEqual([{ key: 'a{b}', depth: 1 }]);
  });

  it('配列の中のオブジェクトも個別に数える', () => {
    const text = '{"list": [{"id": 1}, {"id": 2, "id": 3}]}';
    expect(findDuplicateKeys(text)).toEqual([{ key: 'id', depth: 2 }]);
  });
});
