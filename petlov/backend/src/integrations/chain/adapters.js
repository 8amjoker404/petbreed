const { fetchJson, withRetry } = require('./http');
const { tokenFor } = require('./assets');

const SOLANA_RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const TRON_API = process.env.TRON_API_URL || 'https://api.trongrid.io';

function transfer(network, { hash, index, to, amount, confirmations, contract, timestamp }) {
  return {
    network,
    hash: String(hash),
    index: String(index),
    to: String(to),
    amount: String(amount),
    confirmations: Number(confirmations || 0),
    contract: contract ? String(contract) : null,
    timestamp: timestamp || null,
  };
}

async function bitcoinCheck() {
  const tip = await withRetry(() => fetchJson('https://blockstream.info/api/blocks/tip/height'));
  if (!Number.isInteger(tip)) throw new Error('Bitcoin tip was not available.');
  return { ok: true, detail: `tip ${tip}` };
}

async function bitcoinIncoming(address) {
  const [txs, tip] = await Promise.all([
    withRetry(() => fetchJson(`https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`)),
    withRetry(() => fetchJson('https://blockstream.info/api/blocks/tip/height')),
  ]);
  const rows = [];
  for (const tx of Array.isArray(txs) ? txs.slice(0, 25) : []) {
    const confirmed = Boolean(tx.status && tx.status.confirmed && tx.status.block_height != null);
    const confirmations = confirmed ? Math.max(0, Number(tip) - Number(tx.status.block_height) + 1) : 0;
    (tx.vout || []).forEach((output, index) => {
      if (output.scriptpubkey_address !== address) return;
      rows.push(transfer('bitcoin', {
        hash: tx.txid,
        index,
        to: address,
        amount: formatUnits(output.value, 8),
        confirmations,
        timestamp: tx.status && tx.status.block_time ? new Date(tx.status.block_time * 1000).toISOString() : null,
      }));
    });
  }
  return rows;
}

function explorer(base) {
  return {
    async check() {
      const stats = await withRetry(() => fetchJson(`${base}/api/v2/stats`));
      if (!stats || stats.total_blocks == null) throw new Error('Explorer status was not available.');
      return { ok: true, detail: `blocks ${stats.total_blocks}` };
    },
    async incoming(network, address, assetCode) {
      const token = tokenFor(assetCode, network);
      if (token) {
        const payload = await withRetry(() => fetchJson(`${base}/api/v2/addresses/${address}/token-transfers?type=ERC-20`));
        return (payload.items || []).slice(0, 25).flatMap((item, index) => {
          const contract = item.token && (item.token.address_hash || item.token.address);
          const destination = item.to && (item.to.hash || item.to);
          if (!contract || String(contract).toLowerCase() !== token.contract.toLowerCase()) return [];
          if (String(destination).toLowerCase() !== address.toLowerCase()) return [];
          const raw = item.total && (item.total.value || item.total);
          const decimals = Number((item.total && item.total.decimals) || token.scale);
          const text = formatUnits(raw, decimals);
          return [transfer(network, {
            hash: item.tx_hash,
            index: item.log_index == null ? index : item.log_index,
            to: address,
            amount: text,
            confirmations: item.confirmations || 0,
            contract: token.contract,
            timestamp: item.timestamp,
          })];
        });
      }
      const payload = await withRetry(() => fetchJson(`${base}/api/v2/addresses/${address}/transactions?filter=to`));
      return (payload.items || []).slice(0, 25).flatMap((item) => {
        const destination = item.to && (item.to.hash || item.to);
        if (String(destination).toLowerCase() !== address.toLowerCase()) return [];
        if (item.status && item.status !== 'ok') return [];
        return [transfer(network, {
          hash: item.hash,
          index: 'native',
          to: address,
          amount: formatUnits(item.value, 18),
          confirmations: item.confirmations || 0,
          timestamp: item.timestamp,
        })];
      });
    },
  };
}

function formatUnits(raw, decimals) {
  const digits = String(raw || '0').replace(/\D/g, '') || '0';
  const padded = digits.padStart(decimals + 1, '0');
  const whole = padded.slice(0, -decimals);
  const fraction = padded.slice(-decimals);
  return `${whole}.${fraction}`;
}

const ethereumExplorer = explorer('https://eth.blockscout.com');
const BSC_RPC = process.env.BNB_RPC_URL || 'https://bsc-dataseed.binance.org';
const bscExplorer = explorer(process.env.BNB_EXPLORER_URL || 'https://bsc.blockscout.com');

async function bnbCheck() {
  const payload = await withRetry(() => fetchJson(BSC_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
  }));
  const height = payload && payload.result ? Number.parseInt(String(payload.result), 16) : NaN;
  if (!Number.isFinite(height)) throw new Error('BNB tip was not available.');
  return { ok: true, detail: `block ${height}` };
}

async function solanaCheck() {
  const payload = await withRetry(() => fetchJson(SOLANA_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot', params: [{ commitment: 'finalized' }] }),
  }));
  if (!payload || payload.result == null) throw new Error('Solana slot was not available.');
  return { ok: true, detail: `slot ${payload.result}` };
}

async function solanaIncoming(address, assetCode) {
  const token = tokenFor(assetCode, 'solana');
  const signatures = await withRetry(() => fetchJson(SOLANA_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [address, { limit: 20 }] }),
  }));
  const rows = [];
  for (const signature of (signatures.result || []).slice(0, 8)) {
    const tx = await withRetry(() => fetchJson(SOLANA_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [signature.signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }] }),
    }));
    const meta = tx && tx.result && tx.result.meta;
    if (!meta || meta.err) continue;
    const confirmations = signature.confirmationStatus === 'finalized' ? 32 : 1;
    if (!token) {
      const keys = tx.result.transaction.message.accountKeys.map((key) => key.pubkey || key);
      const index = keys.indexOf(address);
      if (index >= 0 && meta.postBalances && meta.preBalances) {
        const lamports = BigInt(meta.postBalances[index]) - BigInt(meta.preBalances[index]);
        if (lamports > 0n) {
          rows.push(transfer('solana', { hash: signature.signature, index: 'native', to: address, amount: formatUnits(lamports, 9), confirmations, timestamp: tx.result.blockTime ? new Date(tx.result.blockTime*1000).toISOString() : null }));
        }
      }
    } else {
      for (const balance of meta.postTokenBalances || []) {
        const owner = balance.owner;
        const mint = balance.mint;
        if (owner !== address || mint !== token.contract) continue;
        const pre = (meta.preTokenBalances || []).find((item) => item.accountIndex === balance.accountIndex);
        const after = BigInt(String(balance.uiTokenAmount.amount || '0'));
        const before = BigInt(String((pre && pre.uiTokenAmount && pre.uiTokenAmount.amount) || '0'));
        if (after > before) {
          rows.push(transfer('solana', {
            hash: signature.signature,
            index: String(balance.accountIndex),
            to: address,
            amount: formatUnits(after - before, token.scale),
            confirmations,
            contract: token.contract,
            timestamp: tx.result.blockTime ? new Date(tx.result.blockTime*1000).toISOString() : null,
          }));
        }
      }
    }
  }
  return rows;
}

async function tronCheck() {
  const payload = await withRetry(() => fetchJson(`${TRON_API}/wallet/getnowblock`, { method: 'POST', body: '{}' }));
  const number = payload && payload.block_header && payload.block_header.raw_data && payload.block_header.raw_data.number;
  if (!number) throw new Error('Tron block was not available.');
  return { ok: true, detail: `block ${number}` };
}

async function tronIncoming(address, assetCode) {
  const token = tokenFor(assetCode, 'tron');
  if (!token) throw new Error('Tron native transfers are not enabled. USDT on Tron is the supported asset.');
  const payload = await withRetry(() => fetchJson(`${TRON_API}/v1/accounts/${address}/transactions/trc20?limit=20&contract_address=${token.contract}`));
  return (payload.data || []).flatMap((item, index) => {
    if (item.to !== address || String(item.token_info && item.token_info.address) !== token.contract) return [];
    if (item.type && item.type !== 'Transfer') return [];
    return [transfer('tron', {
      hash: item.transaction_id,
      index,
      to: address,
      amount: formatUnits(item.value, Number(item.token_info.decimals || token.scale)),
      confirmations: 20,
      contract: token.contract,
      timestamp: item.block_timestamp ? new Date(Number(item.block_timestamp)).toISOString() : null,
    })];
  });
}

const ADAPTERS = {
  bitcoin: { check: bitcoinCheck, incoming: (address) => bitcoinIncoming(address) },
  ethereum: { check: () => ethereumExplorer.check(), incoming: (address, asset) => ethereumExplorer.incoming('ethereum', address, asset) },
  bnb: { check: bnbCheck, incoming: (address, asset) => bscExplorer.incoming('bnb', address, asset) },
  solana: { check: solanaCheck, incoming: (address, asset) => solanaIncoming(address, asset) },
  tron: { check: tronCheck, incoming: (address, asset) => tronIncoming(address, asset) },
};

function adapterFor(network) {
  return ADAPTERS[network] || null;
}

module.exports = { adapterFor, formatUnits };
