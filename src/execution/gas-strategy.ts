import { GasStrategy, Opportunity } from '../types';
import { logger } from '../utils/logger';

export class GasStrategyEngine {
  constructor(private maxGasRatio: number) {}

  async calculateGasStrategy(
    opportunity: Opportunity,
    estimatedProfit: bigint,
    baseFee: bigint
  ): Promise<GasStrategy> {
    // Estimate competitor bids based on opportunity type and profit
    const competitorBid = this.estimateCompetitorBid(opportunity, estimatedProfit);

    // Calculate our bid to win
    const minGasToWin = this.calculateMinGasToWin(competitorBid);

    // Apply maximum gas ratio constraint
    const maxAllowedGas = this.calculateMaxAllowedGas(estimatedProfit);

    // Determine final gas parameters
    const maxPriorityFee = minGasToWin < maxAllowedGas ? minGasToWin : maxAllowedGas;
    const maxFeePerGas = baseFee + maxPriorityFee;

    // Estimate gas limit (with 20% buffer)
    const gasLimit = this.estimateGasLimit(opportunity);

    const strategy: GasStrategy = {
      baseFee,
      maxPriorityFee,
      maxFeePerGas,
      gasLimit,
    };

    logger.debug({ strategy, profit: estimatedProfit }, 'Gas strategy calculated');

    return strategy;
  }

  private estimateCompetitorBid(opportunity: Opportunity, profit: bigint): bigint {
    // Different strategies for different opportunity types
    
    switch (opportunity.type) {
      case 'SANDWICH':
        // Sandwich attacks are highly competitive
        // Competitors might bid up to 80% of profit
        return (profit * 80n) / 100n;

      case 'LIQUIDATION':
        // Liquidations are competitive but capped by liquidation bonus
        return (profit * 60n) / 100n;

      case 'DEX_ARBITRAGE':
        // Arbitrage competition depends on visibility
        // Public mempool = high competition
        return (profit * 70n) / 100n;

      case 'BACKRUN':
        // Backrun is less competitive
        return (profit * 40n) / 100n;

      default:
        return (profit * 50n) / 100n;
    }
  }

  private calculateMinGasToWin(competitorBid: bigint): bigint {
    // To win, we need to bid slightly more than competitors
    // Add 10% buffer
    return (competitorBid * 110n) / 100n;
  }

  private calculateMaxAllowedGas(profit: bigint): bigint {
    // Never bid more than maxGasRatio of profit
    const maxGasRatioBigInt = BigInt(Math.floor(this.maxGasRatio * 100));
    return (profit * maxGasRatioBigInt) / 100n;
  }

  private estimateGasLimit(opportunity: Opportunity): bigint {
    // Base gas estimates for different operation types
    let baseGas = 100000n; // Default

    switch (opportunity.type) {
      case 'SANDWICH':
        // Front-run + victim tx + back-run
        baseGas = 500000n;
        break;

      case 'DEX_ARBITRAGE':
        // Multiple swaps + flash loan
        baseGas = 400000n;
        break;

      case 'BACKRUN':
        // Single operation after victim
        baseGas = 200000n;
        break;

      case 'LIQUIDATION':
        // Liquidation call + collateral claim
        baseGas = 300000n;
        break;
    }

    // Add 20% buffer for safety
    return (baseGas * 120n) / 100n;
  }

  // Adaptive gas strategy based on network conditions
  async calculateAdaptiveGas(
    opportunity: Opportunity,
    profit: bigint,
    networkCongestion: number // 0-1 scale
  ): Promise<GasStrategy> {
    // Get current base fee (in real implementation, fetch from network)
    const baseFee = await this.getCurrentBaseFee();

    // Adjust competition estimate based on congestion
    const competitorBid = this.estimateCompetitorBid(opportunity, profit);
    const adjustedBid = BigInt(
      Math.floor(Number(competitorBid) * (1 + networkCongestion * 0.5))
    );

    const minGasToWin = this.calculateMinGasToWin(adjustedBid);
    const maxAllowedGas = this.calculateMaxAllowedGas(profit);

    const maxPriorityFee = minGasToWin < maxAllowedGas ? minGasToWin : maxAllowedGas;
    const maxFeePerGas = baseFee + maxPriorityFee;
    const gasLimit = this.estimateGasLimit(opportunity);

    return {
      baseFee,
      maxPriorityFee,
      maxFeePerGas,
      gasLimit,
    };
  }

  private async getCurrentBaseFee(): Promise<bigint> {
    // In real implementation, fetch from latest block
    // For now, return a typical value
    return 30000000000n; // 30 gwei
  }

  // Validate that gas strategy won't lose money
  validateStrategy(strategy: GasStrategy, profit: bigint): boolean {
    const totalGasCost = strategy.maxFeePerGas * strategy.gasLimit;

    if (totalGasCost >= profit) {
      logger.warn(
        { gasCost: totalGasCost, profit },
        'Gas cost exceeds profit - strategy invalid'
      );
      return false;
    }

    // Ensure we're not bidding more than maxGasRatio
    const gasRatio = Number(totalGasCost) / Number(profit);
    if (gasRatio > this.maxGasRatio) {
      logger.warn({ gasRatio, maxRatio: this.maxGasRatio }, 'Gas ratio too high');
      return false;
    }

    return true;
  }
}
