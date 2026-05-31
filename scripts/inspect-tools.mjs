import {
  coreAccountPlugin,
  coreAccountQueryPlugin,
  coreConsensusPlugin,
  coreConsensusQueryPlugin,
  coreTokenPlugin,
  coreTokenQueryPlugin,
  coreTransactionQueryPlugin
} from "@hashgraph/hedera-agent-kit/plugins";
import { pythPlugin } from "hak-pyth-plugin";

const enterpriseControlsPlugin = {
  name: "hederaops-enterprise-controls",
  tools: () => [
    {
      method: "enterprise_validate_payment_tool",
      name: "Validate Enterprise Payment"
    },
    {
      method: "enterprise_build_audit_record_tool",
      name: "Build Commercial Audit Record"
    }
  ]
};

const plugins = [
  coreAccountPlugin,
  coreAccountQueryPlugin,
  coreTokenPlugin,
  coreTokenQueryPlugin,
  coreConsensusPlugin,
  coreConsensusQueryPlugin,
  coreTransactionQueryPlugin,
  pythPlugin,
  enterpriseControlsPlugin
];

for (const plugin of plugins) {
  console.log(`\n${plugin.name}`);
  for (const tool of plugin.tools({})) {
    console.log(`- ${tool.method}: ${tool.name}`);
  }
}
