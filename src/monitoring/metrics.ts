import { Metrics, OpportunityType, StrategyMetrics } from '../types';
import { logger } from '../utils/logger';

export class MetricsTracker {
  private metrics: Metrics = {
    opportunitiesSeen: 0,
    opportunitiesExecuted: 0,
    successfulExecutions: 0,
    failedExecutions: 0,
    totalProfitWei: 0n,
    totalGasSpent: 0n,
    averageSuccessRate: 0,
    strategyBreakdown: new Map(),
  };

  private recentExecutions: Array<{
    success: boolean;
    timestamp: number;
  }> = [];

  recordOpportunitySeen(type: OpportunityType): void {
    this.metrics.opportunitiesSeen++;
    this.initializeStrategyIfNeeded(type);
  }

  recordExecution(
    type: OpportunityType,
    success: boolean,
    profitWei: bigint,
    gasSpent: bigint
  ): void {
    this.metrics.opportunitiesExecuted++;

    if (success) {
      this.metrics.successfulExecutions++;
      this.metrics.totalProfitWei += profitWei;
    } else {
      this.metrics.failedExecutions++;
    }

    this.metrics.totalGasSpent += gasSpent;

    // Update strategy breakdown
    this.updateStrategyMetrics(type, success, profitWei);

    // Track recent executions for kill switch
    this.recentExecutions.push({
      success,
      timestamp: Date.now(),
    });

    // Keep only last 100 executions
    if (this.recentExecutions.length > 100) {
      this.recentExecutions.shift();
    }

    // Update average success rate
    this.updateSuccessRate();

    logger.info(
      {
        type,
        success,
        profit: profitWei,
        totalProfit: this.metrics.totalProfitWei,
        successRate: this.metrics.averageSuccessRate,
      },
      'Execution recorded'
    );
  }

  private initializeStrategyIfNeeded(type: OpportunityType): void {
    if (!this.metrics.strategyBreakdown.has(type)) {
      this.metrics.strategyBreakdown.set(type, {
        count: 0,
        successful: 0,
        totalProfit: 0n,
        averageProfit: 0n,
      });
    }
  }

  private updateStrategyMetrics(
    type: OpportunityType,
    success: boolean,
    profit: bigint
  ): void {
    const strategy = this.metrics.strategyBreakdown.get(type);
    if (!strategy) return;

    strategy.count++;
    
    if (success) {
      strategy.successful++;
      strategy.totalProfit += profit;
      strategy.averageProfit = strategy.totalProfit / BigInt(strategy.successful);
    }
  }

  private updateSuccessRate(): void {
    if (this.metrics.opportunitiesExecuted === 0) {
      this.metrics.averageSuccessRate = 0;
      return;
    }

    this.metrics.averageSuccessRate =
      this.metrics.successfulExecutions / this.metrics.opportunitiesExecuted;
  }

  getMetrics(): Metrics {
    return { ...this.metrics };
  }

  getRecentFailureCount(windowMs: number = 60000): number {
    const cutoff = Date.now() - windowMs;
    
    return this.recentExecutions.filter(
      (exec) => !exec.success && exec.timestamp > cutoff
    ).length;
  }

  getConsecutiveFailures(): number {
    let count = 0;
    
    for (let i = this.recentExecutions.length - 1; i >= 0; i--) {
      if (!this.recentExecutions[i].success) {
        count++;
      } else {
        break;
      }
    }
    
    return count;
  }

  // Get profitability by strategy
  getStrategyPerformance(type: OpportunityType): StrategyMetrics | null {
    return this.metrics.strategyBreakdown.get(type) || null;
  }

  // Get overall profitability
  getNetProfit(): bigint {
    return this.metrics.totalProfitWei;
  }

  // Export metrics for monitoring/dashboard
  exportMetrics(): string {
    const data = {
      ...this.metrics,
      totalProfitWei: this.metrics.totalProfitWei.toString(),
      totalGasSpent: this.metrics.totalGasSpent.toString(),
      strategyBreakdown: Array.from(this.metrics.strategyBreakdown.entries()).map(
        ([type, metrics]) => ({
          type,
          ...metrics,
          totalProfit: metrics.totalProfit.toString(),
          averageProfit: metrics.averageProfit.toString(),
        })
      ),
      timestamp: new Date().toISOString(),
    };

    return JSON.stringify(data, null, 2);
  }

  // Reset metrics (useful for testing)
  reset(): void {
    this.metrics = {
      opportunitiesSeen: 0,
      opportunitiesExecuted: 0,
      successfulExecutions: 0,
      failedExecutions: 0,
      totalProfitWei: 0n,
      totalGasSpent: 0n,
      averageSuccessRate: 0,
      strategyBreakdown: new Map(),
    };
    this.recentExecutions = [];
    
    logger.info('Metrics reset');
  }
}
