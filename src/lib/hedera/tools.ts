import {
  coreAccountPluginToolNames,
  coreAccountQueryPluginToolNames,
  coreConsensusPluginToolNames,
  coreConsensusQueryPluginToolNames,
  coreTokenPluginToolNames,
  coreTokenQueryPluginToolNames,
  coreTransactionQueryPluginToolNames
} from "@hashgraph/hedera-agent-kit/plugins";
import { pythPluginToolNames } from "hak-pyth-plugin";
import {
  ENTERPRISE_BUILD_AUDIT_RECORD_TOOL,
  ENTERPRISE_VALIDATE_PAYMENT_TOOL
} from "./plugins/enterprise-controls";

export const writeToolMethods = [
  coreAccountPluginToolNames.TRANSFER_HBAR_TOOL,
  coreTokenPluginToolNames.CREATE_FUNGIBLE_TOKEN_TOOL,
  coreTokenPluginToolNames.MINT_FUNGIBLE_TOKEN_TOOL,
  coreTokenPluginToolNames.AIRDROP_FUNGIBLE_TOKEN_TOOL,
  coreTokenPluginToolNames.CREATE_NON_FUNGIBLE_TOKEN_TOOL,
  coreTokenPluginToolNames.MINT_NON_FUNGIBLE_TOKEN_TOOL,
  coreConsensusPluginToolNames.SUBMIT_TOPIC_MESSAGE_TOOL
] as const;

export const allowedToolMethods = [
  ENTERPRISE_VALIDATE_PAYMENT_TOOL,
  ENTERPRISE_BUILD_AUDIT_RECORD_TOOL,
  ...writeToolMethods,
  coreAccountQueryPluginToolNames.GET_HBAR_BALANCE_QUERY_TOOL,
  coreAccountQueryPluginToolNames.GET_ACCOUNT_QUERY_TOOL,
  coreTokenQueryPluginToolNames.GET_TOKEN_INFO_QUERY_TOOL,
  coreConsensusQueryPluginToolNames.GET_TOPIC_INFO_QUERY_TOOL,
  coreConsensusQueryPluginToolNames.GET_TOPIC_MESSAGES_QUERY_TOOL,
  coreTransactionQueryPluginToolNames.GET_TRANSACTION_RECORD_QUERY_TOOL,
  pythPluginToolNames.PYTH_LIST_PRICE_FEEDS_TOOL,
  pythPluginToolNames.PYTH_GET_LATEST_PRICE_TOOL,
  pythPluginToolNames.PYTH_GET_LATEST_PRICES_TOOL
] as const;

export const blockedToolMethods = [
  coreAccountPluginToolNames.DELETE_ACCOUNT_TOOL,
  coreTokenPluginToolNames.UPDATE_TOKEN_TOOL,
  coreTokenPluginToolNames.DELETE_NFT_ALLOWANCE_TOOL,
  coreAccountPluginToolNames.DELETE_HBAR_ALLOWANCE_TOOL,
  coreConsensusPluginToolNames.DELETE_TOPIC_TOOL,
  coreConsensusPluginToolNames.UPDATE_TOPIC_TOOL
] as const;

export const visibleToolLabels: Record<string, string> = {
  transfer_hbar_tool: "HBAR transfer",
  create_fungible_token_tool: "Receipt token created",
  mint_fungible_token_tool: "Receipt token minted",
  airdrop_fungible_token_tool: "Receipt token issued",
  create_non_fungible_token_tool: "Receipt NFT class created",
  mint_non_fungible_token_tool: "Receipt NFT minted",
  submit_topic_message_tool: "HCS audit submitted",
  get_hbar_balance_query_tool: "Balance checked",
  get_account_query_tool: "Account checked",
  get_token_info_query_tool: "Token checked",
  get_topic_info_query_tool: "Audit topic checked",
  get_topic_messages_query_tool: "Audit log read",
  get_transaction_record_query_tool: "Transaction verified",
  pyth_list_price_feeds: "Pyth feed found",
  pyth_get_latest_price: "HBAR price checked",
  pyth_get_latest_prices: "Pyth prices checked",
  enterprise_validate_payment_tool: "Enterprise controls passed",
  enterprise_build_audit_record_tool: "Audit record composed"
};
