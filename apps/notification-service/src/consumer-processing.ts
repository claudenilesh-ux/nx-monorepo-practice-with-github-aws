import { nextOffset } from './consumer-record';

export async function persistThenCommit(offset: string, persist: () => Promise<unknown>, commit: (next: string) => Promise<unknown>): Promise<void> {
  await persist();
  await commit(nextOffset(offset));
}
