import { DecodedTransaction, Opportunity, OpportunityType } from '../types';
import { logger } from '../utils/logger';

export class OpportunityClassifier {
  private poolDepthCache: Map<string, bigint> = new Map();

  classify(decoded: DecodedTransaction): Opportunity {
    const type = this.determineType(decoded);
    const protocols = this.extractProtocols(decoded);
    const tokens = this.extractTokens(decoded);
    const size = this.estimateSize(decoded);
    const urgency = this.calculateUrgency(decoded, type);

    return {
      type,
      tx: decoded,
      protocols,
      tokens,
      size,
      urgency,
      metadata: this.extractMetadata(decoded, type),
    };
  }

  private determineType(decoded: DecodedTransaction): OpportunityType {
    // Check for sandwich opportunity
    if (this.isSandwichCandidate(decoded)) {
      return OpportunityType.SANDWICH;
    }

    // Check for DEX arbitrage
    if (this.isDexArbitrage(decoded)) {
      return OpportunityType.DEX_ARBITRAGE;
    }

    // Check for backrun opportunity
    if (this.isBackrunCandidate(decoded)) {
      return OpportunityType.BACKRUN;
    }

    // Check for liquidation trigger
    if (this.isLiquidationTrigger(decoded)) {
      return OpportunityType.LIQUIDATION;
    }

    return OpportunityType.IGNORE;
  }

  private isSandwichCandidate(decoded: DecodedTransaction): boolean {
    // A transaction is sandwich-worthy if it creates significant price impact
    
    // 1. Must be a swap
    if (!this.isSwap(decoded)) {
      return false;
    }

    // 2. Check if transaction size is large relative to pool depth
    const size = this.estimateSize(decoded);
    const poolDepth = this.estimatePoolDepth(decoded);

    if (poolDepth === 0n) {
      return false;
    }

    // If trade size > 5% of pool depth, it's sandwich-worthy
    const priceImpactThreshold = 50n; // 5% = 50/1000
    const ratio = (size * 1000n) / poolDepth;

    if (ratio > priceImpactThreshold) {
      logger.debug(
        { txHash: decoded.hash, ratio, size, poolDepth },
        'Sandwich candidate detected'
      );
      return true;
    }

    return false;
  }

  private isDexArbitrage(decoded: DecodedTransaction): boolean {
    // DEX arbitrage opportunities come from price imbalances
    // This requires cross-pool price comparison (simplified here)
    
    if (!this.isSwap(decoded)) {
      return false;
    }

    // In a real implementation, you would:
    // 1. Get the input/output tokens
    // 2. Query prices across multiple DEXs
    // 3. Calculate if arbitrage is profitable
    
    // For now, we'll mark it as potential arbitrage if it's a multi-hop swap
    return this.isMultiHopSwap(decoded);
  }

  private isBackrunCandidate(decoded: DecodedTransaction): boolean {
    // Backrun opportunities occur when a transaction creates a price imbalance
    // that can be exploited immediately after
    
    if (!this.isSwap(decoded)) {
      return false;
    }

    // Large swaps that don't meet sandwich threshold might be backrun candidates
    const size = this.estimateSize(decoded);
    const poolDepth = this.estimatePoolDepth(decoded);

    if (poolDepth === 0n) {
      return false;
    }

    // If trade size is 1-5% of pool depth
    const ratio = (size * 1000n) / poolDepth;
    return ratio > 10n && ratio <= 50n;
  }

  private isLiquidationTrigger(decoded: DecodedTransaction): boolean {
    // Check if this is a lending protocol interaction that might trigger liquidations
    const lendingProtocols = ['aave', 'compound', 'maker'];
    
    return (
      decoded.protocol !== undefined &&
      lendingProtocols.some((p) => decoded.protocol!.toLowerCase().includes(p))
    );
  }

  private isSwap(decoded: DecodedTransaction): boolean {
    const swapMethods = [
      'swap',
      'swapExact',
      'exactInput',
      'exactOutput',
      'exchange',
    ];

    return swapMethods.some((method) =>
      decoded.method.toLowerCase().includes(method.toLowerCase())
    );
  }

  private isMultiHopSwap(decoded: DecodedTransaction): boolean {
    // Check if path has more than 2 tokens (multi-hop)
    if (decoded.params.path && Array.isArray(decoded.params.path)) {
      return decoded.params.path.length > 2;
    }

    return false;
  }

  private extractProtocols(decoded: DecodedTransaction): string[] {
    const protocols: string[] = [];
    
    if (decoded.protocol) {
      protocols.push(decoded.protocol);
    }

    return protocols;
  }

  private extractTokens(decoded: DecodedTransaction): string[] {
    const tokens: string[] = [];

    // From path parameter (Uniswap V2 style)
    if (decoded.params.path && Array.isArray(decoded.params.path)) {
      return decoded.params.path;
    }

    // From individual token parameters (Uniswap V3 style)
    if (decoded.params.tokenIn) {
      tokens.push(decoded.params.tokenIn);
    }
    if (decoded.params.tokenOut) {
      tokens.push(decoded.params.tokenOut);
    }

    return tokens;
  }

  private estimateSize(decoded: DecodedTransaction): bigint {
    if (decoded.params.amountIn) {
      return BigInt(decoded.params.amountIn);
    }

    if (decoded.params.amountOut) {
      return BigInt(decoded.params.amountOut);
    }

    return decoded.value;
  }

  private estimatePoolDepth(decoded: DecodedTransaction): bigint {
    // In a real implementation, this would query pool reserves
    // For now, return a mock value based on known pools
    
    const tokens = this.extractTokens(decoded);
    if (tokens.length < 2) {
      return 0n;
    }

    const cacheKey = tokens.sort().join('-');
    
    if (this.poolDepthCache.has(cacheKey)) {
      return this.poolDepthCache.get(cacheKey)!;
    }

    // Mock depth (in reality, fetch from chain)
    const mockDepth = 1000000000000000000000n; // 1000 ETH
    this.poolDepthCache.set(cacheKey, mockDepth);
    
    return mockDepth;
  }

  private calculateUrgency(
    decoded: DecodedTransaction,
    type: OpportunityType
  ): 'high' | 'medium' | 'low' {
    // Sandwich and liquidation are time-critical
    if (type === OpportunityType.SANDWICH || type === OpportunityType.LIQUIDATION) {
      return 'high';
    }

    // Backrun is medium urgency
    if (type === OpportunityType.BACKRUN) {
      return 'medium';
    }

    // DEX arbitrage depends on gas price competition
    if (type === OpportunityType.DEX_ARBITRAGE) {
      const gasPrice = decoded.gasPrice || decoded.maxFeePerGas || 0n;
      // If gas price is high, others are competing - high urgency
      if (gasPrice > 50000000000n) {
        // > 50 gwei
        return 'high';
      }
      return 'medium';
    }

    return 'low';
  }

  private extractMetadata(
    decoded: DecodedTransaction,
    type: OpportunityType
  ): Record<string, any> {
    const metadata: Record<string, any> = {
      gasPrice: decoded.gasPrice?.toString(),
      method: decoded.method,
    };

    if (type === OpportunityType.SANDWICH) {
      metadata.victimTx = decoded.hash;
      metadata.priceImpact = this.calculatePriceImpact(decoded);
    }

    if (type === OpportunityType.DEX_ARBITRAGE) {
      metadata.path = decoded.params.path;
    }

    return metadata;
  }

  private calculatePriceImpact(decoded: DecodedTransaction): number {
    const size = this.estimateSize(decoded);
    const poolDepth = this.estimatePoolDepth(decoded);

    if (poolDepth === 0n) return 0;

    // Simplified price impact calculation
    // Real calculation: -ln(1 - x/k) where x is size and k is liquidity
    const ratio = Number(size) / Number(poolDepth);
    return Math.min(ratio * 100, 100); // Cap at 100%
  }

  // Update pool depth cache (call this periodically)
  updatePoolDepth(tokenA: string, tokenB: string, depth: bigint): void {
    const cacheKey = [tokenA, tokenB].sort().join('-');
    this.poolDepthCache.set(cacheKey, depth);
  }
}
