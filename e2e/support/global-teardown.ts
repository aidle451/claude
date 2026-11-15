// E2E の全体が終わった後に、開発 DB をシードの直後の状態に戻す（ADR 0012 の 3「E2E の全体が終わった後にももう一度入れ直し」）。
// developer は e2e/playwright.config.ts の globalTeardown にこのファイルを指定する
import { reseed } from './seed';

export default function globalTeardown(): void {
  reseed();
}
