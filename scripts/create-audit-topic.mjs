import { TopicCreateTransaction } from "@hiero-ledger/sdk";
import { createClient } from "./common.mjs";

const client = createClient();

const transaction = await new TopicCreateTransaction()
  .setTopicMemo("HederaOps audit trail")
  .execute(client);

const receipt = await transaction.getReceipt(client);
const topicId = receipt.topicId?.toString();

if (!topicId) {
  throw new Error("Topic creation succeeded without a topic ID");
}

console.log(`HCS_AUDIT_TOPIC_ID=${topicId}`);
console.log(`HashScan: https://hashscan.io/${process.env.HEDERA_NETWORK || "testnet"}/topic/${topicId}`);

client.close();
