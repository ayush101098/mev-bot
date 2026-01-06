import { SimulationResult, ProfitCalculation } from '../types';
import { logger } from '../utils/logger';

export class ProfitCalculator {
  constructor(
    private minProfitWei: bigint,
    private minProfitRatio: number,
    private maxSlippage: number
  ) {}

  calculate(
    simulation: SimulationResult,
    gasPrice: bigint,
    flashLoanAmount: bigint = 0n
  ): ProfitCalculation | null {
    if (!simulation.success) {
      return null;
    }

    const grossProfit = simulation.profitWei;

    // 1. Flash loan fee (typically 0.09% for Aave, 0% for some others)
    const flashLoanFee = this.calculateFlashLoanFee(flashLoanAmount);

    // 2. Swap fees (typically 0.3% per swap)
    const swapFees = this.calculateSwapFees(grossProfit);

    // 3. Gas cost
    const gasCost = simulation.gasUsed * gasPrice;

    // 4. Priority fee (for competitive execution)
    const priorityFee = this.calculatePriorityFee(gasPrice, grossProfit);

    // 5. Slippage buffer (protect against price movements)
    const slippageBuffer = this.calculateSlippageBuffer(grossProfit);

    // Calculate net profit
    const netProfit =
      grossProfit - flashLoanFee - swapFees - gasCost - priorityFee - slippageBuffer;

    // Calculate profit ratio
    const profitRatio = Number(netProfit) / Number(grossProfit);

    // Risk adjustments
    const expectedValue = this.calculateExpectedValue(netProfit, simulation);

    const calculation: ProfitCalculation = {
      grossProfit,
      flashLoanFee,
      swapFees,
      gasCost,
      priorityFee,
      slippageBuffer,
      netProfit,
      profitRatio,
      expectedValue,
    };

    logger.debug({ calculation }, 'Profit calculation complete');

    return calculation;
  }

  isProfitable(calculation: ProfitCalculation): boolean {
    // Check absolute profit threshold
    if (calculation.netProfit < this.minProfitWei) {
      logger.debug(
        { netProfit: calculation.netProfit, minProfit: this.minProfitWei },
        'Profit below minimum threshold'
      );
      return false;
    }

    // Check profit ratio
    if (calculation.profitRatio < this.minProfitRatio) {
      logger.debug(
        { profitRatio: calculation.profitRatio, minRatio: this.minProfitRatio },
        'Profit ratio too low'
      );
      return false;
    }

    // Check expected value (after risk adjustments)
    if (calculation.expectedValue < this.minProfitWei) {
      logger.debug(
        { expectedValue: calculation.expectedValue },
        'Expected value below threshold'
      );
      return false;
    }

    return true;
  }

  private calculateFlashLoanFee(amount: bigint): bigint {
    if (amount === 0n) return 0n;

    // Aave charges 0.09% (9 basis points)
    const basisPoints = 9n;
    return (amount * basisPoints) / 10000n;
  }

  private calculateSwapFees(amount: bigint): bigint {
    // Assume 0.3% per swap (Uniswap V2 standard)
    // In reality, this depends on the DEX and fee tier
    const basisPoints = 30n; // 0.3%
    return (amount * basisPoints) / 10000n;
  }

  private calculatePriorityFee(gasPrice: bigint, profit: bigint): bigint {
    // In competitive scenarios, we may need to bid up to capture the opportunity
    // Rule: never bid more than a fraction of the profit
    
    // Start with base priority fee
    const basePriorityFee = gasPrice / 10n; // 10% of gas price
    
    // Cap at 20% of profit
    const maxPriorityFee = profit / 5n;
    
    return basePriorityFee < maxPriorityFee ? basePriorityFee : maxPriorityFee;
  }

  private calculateSlippageBuffer(profit: bigint): bigint {
    // Reserve a buffer for potential slippage
    // This protects against price movements between simulation and execution
    const slippageBasisPoints = BigInt(Math.floor(this.maxSlippage * 10000));
    return (profit * slippageBasisPoints) / 10000n;
  }

  private calculateExpectedValue(
    netProfit: bigint,
    simulation: SimulationResult
  ): bigint {
    // Apply risk adjustments to get expected value
    
    // 1. Reorg probability penalty (higher on mainnet)
    const reorgProbability = 0.05; // 5% chance of reorg
    const reorgPenalty = BigInt(Math.floor(Number(netProfit) * reorgProbability));

    // 2. Execution failure penalty
    const failureProbability = 0.02; // 2% chance of failure
    const failurePenalty = BigInt(Math.floor(Number(netProfit) * failureProbability));

    // 3. Gas volatility buffer
    const gasVolatility = 0.1; // 10% gas price volatility
    const gasBuffer = BigInt(
      Math.floor(Number(simulation.gasUsed) * Number(simulation.gasUsed) * gasVolatility)
    );

    const expectedValue = netProfit - reorgPenalty - failurePenalty - gasBuffer;

    return expectedValue > 0n ? expectedValue : 0n;
  }

  // Calculate efficiency metric (profit per gas unit)
  calculateEfficiency(calculation: ProfitCalculation, gasUsed: bigint): number {
    if (gasUsed === 0n) return 0;
    return Number(calculation.netProfit) / Number(gasUsed);
  }

  // Update thresholds dynamically based on market conditions
  updateThresholds(newMinProfit: bigint, newMinRatio: number): void {
    this.minProfitWei = newMinProfit;
    this.minProfitRatio = newMinRatio;
    logger.info(
      { minProfit: newMinProfit, minRatio: newMinRatio },
      'Updated profit thresholds'
    );
  }
}
