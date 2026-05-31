import { Client, PrivateKey } from "@hiero-ledger/sdk";
import type { HederaNetwork, HederaRuntimeEnv } from "./env";

export function parseOperatorKey(rawKey: string): PrivateKey {
  const key = rawKey.trim();
  const withoutPrefix = key.replace(/^0x/i, "");
  const parsers = [
    () => PrivateKey.fromString(key),
    () => PrivateKey.fromString(withoutPrefix),
    () => PrivateKey.fromStringECDSA(withoutPrefix),
    () => PrivateKey.fromStringED25519(withoutPrefix)
  ];

  for (const parse of parsers) {
    try {
      return parse();
    } catch {
      continue;
    }
  }

  throw new Error("HEDERA_PRIVATE_KEY is not a valid Hedera private key");
}

export function createHederaClient(env: HederaRuntimeEnv): Client {
  const client = clientForNetwork(env.HEDERA_NETWORK);
  client.setOperator(env.HEDERA_ACCOUNT_ID, parseOperatorKey(env.HEDERA_PRIVATE_KEY));
  return client;
}

function clientForNetwork(network: HederaNetwork): Client {
  if (network === "mainnet") {
    return Client.forMainnet();
  }

  if (network === "previewnet") {
    return Client.forPreviewnet();
  }

  return Client.forTestnet();
}
