import { createShutdown } from './shutdown';

function fixture(disconnect: () => Promise<unknown>) {
  let onClose: () => void = () => undefined;
  const server = { close: jest.fn((cb: () => void) => { onClose = cb; }), closeIdleConnections: jest.fn(), closeAllConnections: jest.fn() };
  const exit = jest.fn();
  const log = jest.fn();
  const shutdown = createShutdown({ server, disconnect, exit, log });
  return { server, exit, log, shutdown, close: () => onClose() };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('graceful shutdown', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('exits 0 after close and successful disconnect', async () => {
    const f = fixture(() => Promise.resolve());
    f.shutdown('SIGTERM');
    expect(f.server.closeIdleConnections).toHaveBeenCalled();
    f.close();
    await flush();
    expect(f.exit).toHaveBeenCalledWith(0);
    expect(f.exit).toHaveBeenCalledTimes(1);
  });
  it('exits 1 with a sanitized message when disconnect fails', async () => {
    const f = fixture(() => Promise.reject(new Error('postgresql://user:secret@127.0.0.1/db failed')));
    f.shutdown('SIGINT');
    f.close();
    await flush();
    expect(f.exit).toHaveBeenCalledWith(1);
    expect(f.exit).not.toHaveBeenCalledWith(0);
    expect(JSON.stringify(f.log.mock.calls)).not.toContain('secret');
  });
  it('forces connections closed at 3 s and exits 1 at 8 s when the server never closes', () => {
    const f = fixture(() => Promise.resolve());
    f.shutdown('SIGTERM');
    jest.advanceTimersByTime(2999);
    expect(f.server.closeAllConnections).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(f.server.closeAllConnections).toHaveBeenCalledTimes(1);
    expect(f.exit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(5000);
    expect(f.exit).toHaveBeenCalledWith(1);
  });
  it('ignores repeated signals', () => {
    const f = fixture(() => Promise.resolve());
    f.shutdown('SIGTERM');
    f.shutdown('SIGINT');
    expect(f.server.close).toHaveBeenCalledTimes(1);
  });
});
