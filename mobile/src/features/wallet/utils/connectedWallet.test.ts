import type { WalletHoldings, WalletStatus } from '@snk/contracts';
import {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  resolveConnectedAddresses,
  resolveConnectedAddressForChain,
} from './connectedWallet';

const BSC_ADDR = '0x111122223333444455556666777788889999aaaa';
const LEDGER_ADDR = '0xe119136669ebbcfee2e7192176f15771f0eb5df0';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

const CONNECTED_STATUS: WalletStatus = {
  status: 'CONNECTED',
  login: null,
  addresses: [
    { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
    { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
  ],
};

function makeHoldings(overrides: Partial<WalletHoldings> = {}): WalletHoldings {
  return {
    address: BSC_ADDR,
    scope: buildWalletScopeForAddress('bsc', BSC_ADDR),
    chainId: '56',
    source: 'BSC_RPC',
    addressSource: 'WALLET_STATUS_ADDRESSES',
    fetchedAt: '2026-11-28T01:00:00Z',
    bnbPriceUsd: '600',
    solPriceUsd: null,
    holdersSnapshot: null,
    failures: [],
    assets: [],
    ...overrides,
  };
}

describe('connectedWallet helpers', () => {
  it('returns empty addresses for UNCONNECTED / AUTHORIZING / EXPIRED / FAILED states', () => {
    expect(resolveConnectedAddresses({ status: 'UNCONNECTED', login: null })).toEqual([]);
    expect(
      resolveConnectedAddresses({
        status: 'AUTHORIZING',
        login: { state: 'WAITING', expireAt: String(Date.now() + 60_000) },
        addresses: CONNECTED_STATUS.addresses,
      }),
    ).toEqual([]);
    expect(
      resolveConnectedAddresses({
        status: 'UNCONNECTED',
        login: { state: 'EXPIRED' },
        addresses: CONNECTED_STATUS.addresses,
      }),
    ).toEqual([]);
    expect(
      resolveConnectedAddresses({
        status: 'UNCONNECTED',
        login: { state: 'FAILED' },
        addresses: CONNECTED_STATUS.addresses,
      }),
    ).toEqual([]);
  });

  it('resolves chain-matched addresses from CONNECTED status.addresses and filters invalid addresses', () => {
    const statusWithInvalid: WalletStatus = {
      status: 'CONNECTED',
      login: null,
      addresses: [
        { binanceChainId: '56', chainName: 'Zero', address: '0x0000000000000000000000000000000000000000' },
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
        { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
      ],
    };
    expect(resolveConnectedAddressForChain(statusWithInvalid, 'bsc')?.address).toBe(BSC_ADDR);
    expect(resolveConnectedAddressForChain(statusWithInvalid, 'solana')?.address).toBe(SOL_ADDR);
  });

  it('matches holdings strictly against connected address, chain, and source', () => {
    expect(isHoldingsMatchingConnectedWallet(makeHoldings(), CONNECTED_STATUS, 'bsc')).toBe(true);
    expect(
      isHoldingsMatchingConnectedWallet(
        makeHoldings({ address: BSC_ADDR.toUpperCase() }),
        CONNECTED_STATUS,
        'bsc',
      ),
    ).toBe(true);
    // Reject stale ledger address
    expect(
      isHoldingsMatchingConnectedWallet(
        makeHoldings({ address: LEDGER_ADDR, scope: `EVM:${LEDGER_ADDR}` }),
        CONNECTED_STATUS,
        'bsc',
      ),
    ).toBe(false);
    // Reject chain mismatch (BSC holdings when activeChain is Solana)
    expect(isHoldingsMatchingConnectedWallet(makeHoldings(), CONNECTED_STATUS, 'solana')).toBe(false);
    // Accept Solana holdings matching Solana connected address
    expect(
      isHoldingsMatchingConnectedWallet(
        makeHoldings({
          address: SOL_ADDR,
          scope: `SOLANA:${SOL_ADDR}`,
          chainId: 'CT_501',
          source: 'SOLANA_RPC',
        }),
        CONNECTED_STATUS,
        'solana',
      ),
    ).toBe(true);
    // Reject ledger-tagged source
    expect(
      isHoldingsMatchingConnectedWallet(
        makeHoldings({ source: 'GROK_BOT_LEDGER' }),
        CONNECTED_STATUS,
        'bsc',
      ),
    ).toBe(false);
  });
});
