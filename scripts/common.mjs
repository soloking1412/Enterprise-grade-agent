import { config } from "dotenv";
import { Client, PrivateKey } from "@hiero-ledger/sdk";

config({ path: ".env.local" });
config();

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

export function optionalEnv(name) {
  return process.env[name] || "";
}

export function parseOperatorKey(rawKey) {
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

export function createClient() {
  const accountId = requireEnv("HEDERA_ACCOUNT_ID");
  const privateKey = parseOperatorKey(requireEnv("HEDERA_PRIVATE_KEY"));
  const network = process.env.HEDERA_NETWORK || "testnet";
  const client =
    network === "mainnet"
      ? Client.forMainnet()
      : network === "previewnet"
        ? Client.forPreviewnet()
        : Client.forTestnet();

  client.setOperator(accountId, privateKey);
  return client;
}
