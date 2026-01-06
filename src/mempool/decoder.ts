import { ethers } from 'ethers';
import { PendingTransaction, DecodedTransaction } from '../types';
import { logger } from '../utils/logger';

// Common DEX method signatures
const DEX_METHODS = {
  // Uniswap V2
  swapExactTokensForTokens: '0x38ed1739',
  swapTokensForExactTokens: '0x8803dbee',
  swapExactETHForTokens: '0x7ff36ab5',
  swapTokensForExactETH: '0x4a25d94a',
  swapExactTokensForETH: '0x18cbafe5',
  swapETHForExactTokens: '0xfb3bdb41',

  // Uniswap V3
  exactInputSingle: '0x414bf389',
  exactInput: '0xc04b8d59',
  exactOutputSingle: '0xdb3e2198',
  exactOutput: '0xf28c0498',

  // Curve
  exchange: '0x3df02124',
  exchange_underlying: '0xa6417ed6',

  // Balancer
  swap: '0x52bbbe29',
  batchSwap: '0x945bcec9',
};

const PROTOCOL_ADDRESSES: Record<string, string> = {
  // Uniswap V2
  '0x7a250d5630b4cf539739df2c5dacb4c659f2488d': 'UniswapV2',
  // Uniswap V3
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'UniswapV3',
  // Sushiswap
  '0xd9e1ce17f2641f24ae83637ab66a2cca9c378b9f': 'Sushiswap',
  // Curve (various pools)
  // Balancer V2
  '0xba12222222228d8ba445958a75a0704d566bf2c8': 'BalancerV2',
};

export class TransactionDecoder {
  private iface: Map<string, ethers.Interface> = new Map();

  constructor() {
    this.initializeInterfaces();
  }

  private initializeInterfaces(): void {
    // Uniswap V2 Router ABI (simplified)
    const uniV2Abi = [
      'function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] path, address to, uint deadline)',
      'function swapTokensForExactTokens(uint amountOut, uint amountInMax, address[] path, address to, uint deadline)',
      'function swapExactETHForTokens(uint amountOutMin, address[] path, address to, uint deadline)',
      'function swapTokensForExactETH(uint amountOut, uint amountInMax, address[] path, address to, uint deadline)',
      'function swapExactTokensForETH(uint amountIn, uint amountOutMin, address[] path, address to, uint deadline)',
      'function swapETHForExactTokens(uint amountOut, address[] path, address to, uint deadline)',
    ];
    this.iface.set('UniswapV2', new ethers.Interface(uniV2Abi));

    // Uniswap V3 Router ABI (simplified)
    const uniV3Abi = [
      'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96))',
      'function exactInput((bytes path, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum))',
    ];
    this.iface.set('UniswapV3', new ethers.Interface(uniV3Abi));
  }

  decode(tx: PendingTransaction): DecodedTransaction | null {
    try {
      const methodId = tx.data.slice(0, 10);
      
      // Identify protocol
      const protocol = this.identifyProtocol(tx.to, methodId);
      if (!protocol) {
        return null;
      }

      // Decode based on protocol
      const decoded = this.decodeByProtocol(tx, protocol);
      if (!decoded) {
        return null;
      }

      return {
        ...tx,
        method: decoded.method,
        params: decoded.params,
        protocol,
      };
    } catch (error) {
      logger.debug({ error, txHash: tx.hash }, 'Failed to decode transaction');
      return null;
    }
  }

  private identifyProtocol(to: string | null, methodId: string): string | null {
    if (!to) return null;

    // Check known protocol addresses
    const protocol = PROTOCOL_ADDRESSES[to.toLowerCase()];
    if (protocol) {
      return protocol;
    }

    // Check method signatures
    if (Object.values(DEX_METHODS).includes(methodId)) {
      return 'Unknown DEX';
    }

    return null;
  }

  private decodeByProtocol(
    tx: PendingTransaction,
    protocol: string
  ): { method: string; params: any } | null {
    const iface = this.iface.get(protocol);
    if (!iface) {
      // Try to decode with generic method matching
      return this.decodeGeneric(tx);
    }

    try {
      const decoded = iface.parseTransaction({ data: tx.data });
      if (!decoded) return null;

      return {
        method: decoded.name,
        params: this.parseParams(decoded.args),
      };
    } catch {
      return this.decodeGeneric(tx);
    }
  }

  private decodeGeneric(tx: PendingTransaction): { method: string; params: any } | null {
    const methodId = tx.data.slice(0, 10);
    
    // Find method name from signature
    const methodName = Object.entries(DEX_METHODS).find(
      ([_, sig]) => sig === methodId
    )?.[0];

    if (!methodName) return null;

    return {
      method: methodName,
      params: { raw: tx.data },
    };
  }

  private parseParams(args: ethers.Result): any {
    const params: any = {};
    
    for (let i = 0; i < args.length; i++) {
      const key = args.getName(i) || `param${i}`;
      const value = args[i];
      
      if (typeof value === 'bigint') {
        params[key] = value;
      } else if (Array.isArray(value)) {
        params[key] = value.map((v) => (typeof v === 'bigint' ? v : v.toString()));
      } else {
        params[key] = value.toString();
      }
    }

    return params;
  }

  isEconomicTransaction(tx: PendingTransaction): boolean {
    const methodId = tx.data.slice(0, 10);
    return Object.values(DEX_METHODS).includes(methodId);
  }

  extractTokens(decoded: DecodedTransaction): string[] {
    const tokens: string[] = [];

    if (decoded.params.path) {
      return decoded.params.path;
    }

    if (decoded.params.tokenIn && decoded.params.tokenOut) {
      return [decoded.params.tokenIn, decoded.params.tokenOut];
    }

    return tokens;
  }

  estimateSize(decoded: DecodedTransaction): bigint {
    // Extract the input amount from various parameter formats
    if (decoded.params.amountIn) {
      return BigInt(decoded.params.amountIn);
    }

    if (decoded.params.amountOut) {
      return BigInt(decoded.params.amountOut);
    }

    // Fallback to transaction value
    return decoded.value;
  }
}
