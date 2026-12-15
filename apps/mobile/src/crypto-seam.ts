// A3: Hermes in Expo Go has no Web Crypto. canvas-core hashes with crypto.subtle.digest and
// canvas-sync makes operation IDs with crypto.randomUUID; supply both from expo-crypto, only when absent.
import * as ExpoCrypto from "expo-crypto";

const g = globalThis as { crypto?: Partial<Crypto> };
const c = (g.crypto ??= {}) as Record<string, unknown>;
c.randomUUID ??= () => ExpoCrypto.randomUUID();
c.getRandomValues ??= <T extends ArrayBufferView>(a: T) => ExpoCrypto.getRandomValues(a as never) as T;
c.subtle ??= {
  digest: (alg: string | { name: string }, data: BufferSource) => {
    if ((typeof alg === "string" ? alg : alg.name).toUpperCase() !== "SHA-256") return Promise.reject(new Error("digest: only SHA-256 is supplied"));
    return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
  },
};
