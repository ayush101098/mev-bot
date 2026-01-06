import { MetricsTracker } from './metrics';
import { logger } from '../utils/logger';

export class KillSwitch {
  private isActive: boolean = false;
  private enabled: boolean;

  constructor(
    private metricsTracker: MetricsTracker,
    private consecutiveFailureThreshold: number,
    enabled: boolean = true
  ) {
    this.enabled = enabled;
  }

  check(): boolean {
    if (!this.enabled) {
      return true; // Always pass if disabled
    }

    if (this.isActive) {
      logger.warn('Kill switch is ACTIVE - blocking execution');
      return false;
    }

    // Check consecutive failures
    const consecutiveFailures = this.metricsTracker.getConsecutiveFailures();
    
    if (consecutiveFailures >= this.consecutiveFailureThreshold) {
      this.activate('Consecutive failure threshold reached');
      return false;
    }

    return true;
  }

  private activate(reason: string): void {
    this.isActive = true;
    
    logger.error(
      {
        reason,
        consecutiveFailures: this.metricsTracker.getConsecutiveFailures(),
        metrics: this.metricsTracker.getMetrics(),
      },
      '🚨 KILL SWITCH ACTIVATED 🚨'
    );

    // Emit alert (in production, send to monitoring service)
    this.emitAlert(reason);
  }

  deactivate(): void {
    if (!this.isActive) {
      logger.info('Kill switch already inactive');
      return;
    }

    logger.warn('Deactivating kill switch - resuming operations');
    this.isActive = false;
  }

  isActivated(): boolean {
    return this.isActive;
  }

  private emitAlert(reason: string): void {
    // In production, this would:
    // 1. Send email/SMS notification
    // 2. Post to Slack/Discord
    // 3. Trigger PagerDuty alert
    // 4. Log to centralized monitoring
    
    logger.error({ reason }, 'ALERT: Kill switch activated');
  }

  // Check for additional safety conditions
  checkAdvanced(currentBlock: number, lastHealthCheck: number): boolean {
    if (!this.enabled) {
      return true;
    }

    if (this.isActive) {
      return false;
    }

    // Check 1: RPC health
    if (currentBlock - lastHealthCheck > 10) {
      this.activate('RPC appears unhealthy - no new blocks');
      return false;
    }

    // Check 2: Success rate drop
    const metrics = this.metricsTracker.getMetrics();
    if (
      metrics.opportunitiesExecuted > 10 &&
      metrics.averageSuccessRate < 0.3
    ) {
      this.activate('Success rate dropped below 30%');
      return false;
    }

    // Check 3: Negative PnL
    const netProfit = this.metricsTracker.getNetProfit();
    if (netProfit < -1000000000000000000n) {
      // -1 ETH
      this.activate('Net profit is negative (> 1 ETH loss)');
      return false;
    }

    return true;
  }

  // Manual override
  forceActivate(reason: string): void {
    this.activate(`Manual override: ${reason}`);
  }

  // Get status for monitoring
  getStatus(): {
    active: boolean;
    enabled: boolean;
    consecutiveFailures: number;
    threshold: number;
  } {
    return {
      active: this.isActive,
      enabled: this.enabled,
      consecutiveFailures: this.metricsTracker.getConsecutiveFailures(),
      threshold: this.consecutiveFailureThreshold,
    };
  }
}
