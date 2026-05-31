const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: [
    "@hashgraph/hedera-agent-kit",
    "@hashgraph/hedera-agent-kit-langchain",
    "@hiero-ledger/sdk",
    "hak-pyth-plugin"
  ]
};

export default nextConfig;
