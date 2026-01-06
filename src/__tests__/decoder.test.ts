import { TransactionDecoder } from '../mempool/decoder';
import { PendingTransaction } from '../types';

describe('TransactionDecoder', () => {
  let decoder: TransactionDecoder;

  beforeEach(() => {
    decoder = new TransactionDecoder();
  });

  describe('decode', () => {
    it('should decode Uniswap V2 swap', () => {
      const mockTx: PendingTransaction = {
        hash: '0x123',
        from: '0xabc',
        to: '0x7a250d5630b4cf539739df2c5dacb4c659f2488d', // Uniswap V2 Router
        value: 0n,
        data: '0x38ed1739', // swapExactTokensForTokens
        gasLimit: 200000n,
        gasPrice: 50000000000n,
        nonce: 1,
        chainId: 1,
      };

      const decoded = decoder.decode(mockTx);
      expect(decoded).not.toBeNull();
      expect(decoded?.protocol).toBe('UniswapV2');
    });

    it('should return null for non-economic transaction', () => {
      const mockTx: PendingTransaction = {
        hash: '0x123',
        from: '0xabc',
        to: '0xdef',
        value: 0n,
        data: '0x12345678', // Unknown method
        gasLimit: 21000n,
        gasPrice: 50000000000n,
        nonce: 1,
        chainId: 1,
      };

      const decoded = decoder.decode(mockTx);
      expect(decoded).toBeNull();
    });
  });

  describe('isEconomicTransaction', () => {
    it('should identify swap transactions', () => {
      const mockTx: PendingTransaction = {
        hash: '0x123',
        from: '0xabc',
        to: '0xdef',
        value: 0n,
        data: '0x38ed1739', // swapExactTokensForTokens
        gasLimit: 200000n,
        gasPrice: 50000000000n,
        nonce: 1,
        chainId: 1,
      };

      expect(decoder.isEconomicTransaction(mockTx)).toBe(true);
    });
  });
});
