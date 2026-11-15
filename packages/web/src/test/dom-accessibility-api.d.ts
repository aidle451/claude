// dom-accessibility-api 0.5 は package.json の exports に型の条件が無く、moduleResolution: Bundler では
// 同梱の dist/index.d.ts を見つけられない。テストで使う1つの関数だけ型を書く（同梱の型と同じ形）
declare module 'dom-accessibility-api' {
  export function computeAccessibleName(root: Element, options?: { compute?: 'name' | 'description' }): string;
}
