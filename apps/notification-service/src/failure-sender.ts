import { KafkaJS } from '@confluentinc/kafka-javascript';

export class FailurePublisherShutdownError extends Error {}
type Producer = Pick<KafkaJS.Producer, 'connect' | 'disconnect' | 'send'>;

export function createFailureSender(create: () => Producer, topic: string) {
  let producer: Producer | undefined;
  async function close(): Promise<void> {
    if (!producer) return;
    const current = producer;
    producer = undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([current.disconnect(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new FailurePublisherShutdownError()), 5000); })]);
    } catch { throw new FailurePublisherShutdownError(); }
    finally { if (timer) clearTimeout(timer); }
  }
  return {
    async send(key: string, value: string): Promise<void> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let expired = false;
      try {
        await Promise.race([
          (async () => {
            if (!producer) {
              producer = create();
              try { await producer.connect(); } catch (error) { await close(); throw error; }
            }
            if (expired) return;
            try { await producer.send({ topic, messages: [{ key, value }] }); }
            catch (error) {
              if (error && typeof error === 'object' && 'fatal' in error && error.fatal === true) await close();
              throw error;
            }
          })(),
          new Promise<never>((_, reject) => { timer = setTimeout(() => { expired = true; reject(new FailurePublisherShutdownError()); }, 45_000); }),
        ]);
      } finally { if (timer) clearTimeout(timer); }
    },
    close,
  };
}
