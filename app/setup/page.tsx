'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Wallet } from 'lucide-react';
import {
  createWalletClient,
  custom,
  formatEther,
  isAddress,
  parseUnits,
  type Address,
  type Hash,
  type Hex,
} from 'viem';
import { monadTestnet } from 'viem/chains';
import artifacts from '@/lib/deployment-artifacts.json';
import { publicClient, networkConfig } from '@/lib/onchain';

const storageKey = 'traderift-testnet-deployment-v1';
const explorer = monadTestnet.blockExplorers.default.url;
const reserve = parseUnits('1000', 6);

type Deployment = { token?: Address; arena?: Address; reserveFunded?: boolean };

export default function SetupPage() {
  const [account, setAccount] = useState<Address>();
  const [balance, setBalance] = useState('0');
  const [deployment, setDeployment] = useState<Deployment>({});
  const [oracle, setOracle] = useState('');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    try {
      setDeployment(JSON.parse(localStorage.getItem(storageKey) || '{}'));
    } catch {
      setDeployment({});
    }
  }, []);

  function save(next: Deployment) {
    setDeployment(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
  }

  async function connect() {
    if (networkConfig.mainnet) throw new Error('The test-token setup page is unavailable on mainnet.');
    if (!window.ethereum) throw new Error('Install an EVM wallet first.');
    const accounts = (await window.ethereum.request({ method: 'eth_requestAccounts' })) as Address[];
    if (!accounts[0]) throw new Error('No wallet account selected.');
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${monadTestnet.id.toString(16)}` }],
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 4902) throw error;
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: `0x${monadTestnet.id.toString(16)}`,
          chainName: monadTestnet.name,
          nativeCurrency: monadTestnet.nativeCurrency,
          rpcUrls: monadTestnet.rpcUrls.default.http,
          blockExplorerUrls: [explorer],
        }],
      });
    }
    setAccount(accounts[0]);
    setBalance(formatEther(await publicClient.getBalance({ address: accounts[0] })));
    setStatus('Wallet connected to Monad testnet.');
  }

  async function transact(label: string, send: (wallet: ReturnType<typeof walletClient>) => Promise<Hash>) {
    if (networkConfig.mainnet) throw new Error('The test-token setup page is unavailable on mainnet.');
    if (!account || !window.ethereum) throw new Error('Connect your wallet first.');
    setBusy(label);
    setStatus(`Confirm ${label} in your wallet.`);
    try {
      const hash = await send(walletClient(account));
      setStatus(`${label} submitted. Waiting for confirmation...`);
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
      setBalance(formatEther(await publicClient.getBalance({ address: account })));
      setStatus(`${label} confirmed: ${hash}`);
      return receipt;
    } finally {
      setBusy('');
    }
  }

  function walletClient(address: Address) {
    return createWalletClient({ account: address, chain: monadTestnet, transport: custom(window.ethereum!) });
  }

  async function run(action: () => Promise<void>) {
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Wallet transaction failed.');
    }
  }

  async function deployToken() {
    const receipt = await transact('MockUSD deployment', (wallet) => wallet.deployContract({
      abi: artifacts.MockUSD.abi,
      bytecode: artifacts.MockUSD.bytecode as Hex,
    }));
    if (!receipt.contractAddress) throw new Error('Deployment receipt has no token address.');
    save({ ...deployment, token: receipt.contractAddress });
  }

  async function deployArena() {
    if (!deployment.token || !account) throw new Error('Deploy the token first.');
    const receipt = await transact('Arena deployment', (wallet) => wallet.deployContract({
      abi: artifacts.TradeRiftArena.abi,
      bytecode: artifacts.TradeRiftArena.bytecode as Hex,
      args: [deployment.token, account],
    }));
    if (!receipt.contractAddress) throw new Error('Deployment receipt has no arena address.');
    save({ ...deployment, arena: receipt.contractAddress });
  }

  async function fundReserve() {
    if (!deployment.token || !deployment.arena || !account) throw new Error('Deploy both contracts first.');
    const balance = await publicClient.readContract({
      address: deployment.token,
      abi: artifacts.MockUSD.abi,
      functionName: 'balanceOf',
      args: [account],
    }) as bigint;
    if (balance < reserve) {
      await transact('Mint 1,000 test USD', (wallet) => wallet.writeContract({
        address: deployment.token!, abi: artifacts.MockUSD.abi, functionName: 'mint',
        args: [account, reserve],
      }));
    }
    await transact('Fund arena reserve', (wallet) => wallet.writeContract({
      address: deployment.token!, abi: artifacts.MockUSD.abi, functionName: 'transfer',
      args: [deployment.arena, reserve],
    }));
    save({ ...deployment, reserveFunded: true });
  }

  async function updateOracle() {
    if (!deployment.arena || !isAddress(oracle)) throw new Error('Enter a valid dedicated oracle wallet address.');
    await transact('Set oracle', (wallet) => wallet.writeContract({
      address: deployment.arena!, abi: artifacts.TradeRiftArena.abi,
      functionName: 'setOracle', args: [oracle],
    }));
  }

  const env = deployment.token && deployment.arena
    ? `NEXT_PUBLIC_TRADERIFT_TOKEN=${deployment.token}\nNEXT_PUBLIC_TRADERIFT_ARENA=${deployment.arena}\nTRADERIFT_ARENA=${deployment.arena}\nNEXT_PUBLIC_TRADERIFT_FAUCET=true`
    : '';

  if (networkConfig.mainnet) return (
    <main className="chain-page setup-page">
      <header className="chain-header"><a href="/"><ArrowLeft size={16} /> Battlefield</a><span>TRADERIFT / MAINNET</span></header>
      <div className="chain-content"><h1>Mainnet deployment</h1><p>The test-token setup page is unavailable on mainnet. Mainnet uses native USDC.</p></div>
    </main>
  );
  return (
    <main className="chain-page setup-page">
      <header className="chain-header">
        <a href="/onchain"><ArrowLeft size={16} /> Onchain arena</a>
        <span>TRADERIFT / TESTNET SETUP</span>
        <a href="https://faucet.monad.xyz" target="_blank" rel="noreferrer">MON faucet <ExternalLink size={15} /></a>
      </header>
      <div className="chain-shell">
        <div className="chain-title"><div className="eyebrow">MONAD TESTNET</div><h1>Deploy the arena</h1></div>
        <>
            <p>Use a dedicated testnet owner wallet. Every transaction is reviewed and signed in your wallet. No private key enters this app or repository.</p>
            <section className="chain-section">
              <div className="chain-section-head"><Wallet size={18} /><h2>Owner wallet</h2></div>
              <p>{account || 'Not connected'} {account && ` / ${Number(balance).toFixed(4)} MON`}</p>
              <div className="chain-actions"><button disabled={!!busy} onClick={() => void run(connect)}>Connect Monad testnet</button><a href="https://faucet.monad.xyz" target="_blank" rel="noreferrer">Get test MON <ExternalLink size={15} /></a></div>
            </section>
            <section className="chain-section">
              <div className="chain-section-head"><h2>Contracts</h2></div>
              <div className="setup-steps">
                <div><strong>1. Test token</strong><span>{deployment.token || 'Not deployed'}</span><button disabled={!account || !!busy || !!deployment.token} onClick={() => void run(deployToken)}>{deployment.token ? <Check size={16} /> : 'Deploy token'}</button></div>
                <div><strong>2. Arena</strong><span>{deployment.arena || 'Not deployed'}</span><button disabled={!account || !deployment.token || !!busy || !!deployment.arena} onClick={() => void run(deployArena)}>{deployment.arena ? <Check size={16} /> : 'Deploy arena'}</button></div>
                <div><strong>3. Payout reserve</strong><span>{deployment.reserveFunded ? '1,000 tUSD funded' : 'Not funded'}</span><button disabled={!account || !deployment.arena || !!busy || !!deployment.reserveFunded} onClick={() => void run(fundReserve)}>{deployment.reserveFunded ? <Check size={16} /> : 'Fund reserve'}</button></div>
              </div>
            </section>
            <section className="chain-section">
              <div className="chain-section-head"><h2>Operator wallet</h2></div>
              <p>Create a separate testnet wallet for the price operator and fund it with test MON. Keep its key in a local secret store, never in Git or chat. Set its public address as the oracle here.</p>
              <label>Oracle address <input value={oracle} onChange={(event) => setOracle(event.target.value)} placeholder="0x..." /></label>
              <button disabled={!account || !deployment.arena || !!busy || !isAddress(oracle)} onClick={() => void run(updateOracle)}>Set oracle address</button>
            </section>
            {env && <section className="chain-section"><div className="chain-section-head"><h2>Public configuration</h2></div><pre className="setup-env">{env}</pre><button onClick={() => void navigator.clipboard.writeText(env)}><Copy size={15} /> Copy public values</button><p>Set the operator and relayer keys only in your private runtime environment. These addresses are public.</p></section>}
            {status && <div className="chain-alert" role="status">{status}</div>}
        </>
      </div>
    </main>
  );
}
