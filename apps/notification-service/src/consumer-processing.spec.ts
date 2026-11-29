import { persistThenCommit } from './consumer-processing';

describe('offset acknowledgement', () => {
  it('does not commit after persistence fails', async () => {
    const commit = jest.fn();
    await expect(persistThenCommit('9007199254740993', async () => { throw new Error('db'); }, commit)).rejects.toThrow('db');
    expect(commit).not.toHaveBeenCalled();
  });
  it('propagates commit failure only after durable persistence', async () => {
    const operations: string[] = [];
    await expect(persistThenCommit('9007199254740993', async () => {operations.push('persist');}, async offset => {operations.push(offset); throw new Error('commit');})).rejects.toThrow('commit');
    expect(operations).toEqual(['persist','9007199254740994']);
  });
});
