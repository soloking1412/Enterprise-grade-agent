export function accountUrl(network: string, accountId: string): string {
  return `https://hashscan.io/${network}/account/${accountId}`;
}

export function topicUrl(network: string, topicId: string): string {
  return `https://hashscan.io/${network}/topic/${topicId}`;
}

export function transactionUrl(network: string, transactionId: string): string {
  return `https://hashscan.io/${network}/transaction/${encodeURIComponent(transactionId)}`;
}
