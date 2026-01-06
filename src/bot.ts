import { ethers } from 'ethers';
import { loadConfig } from './config';
import { MempoolListener } from './mempool/listener';
import { TransactionDecoder } from './mempool/decoder';
import { OpportunityClassifier } from './classifier/opportunity';
import { TransactionSimulator } from './simulator';
import { ProfitCalculator } from './profit/calculator';
import { GasStrategyEngine } from './execution/gas-strategy';
import { FlashLoanExecutor } from './execution/flash-loan';
import { MEVExecutor } from './execution/executor';
import { MetricsTracker } from './monitoring/metrics';
import { KillSwitch } from './monitoring/kill-switch';
import { PendingTransaction, ExecutionPlan, OpportunityType } from './types';
import { logger } from './utils/logger';

export class MEVBot {
  private config = loadConfig();
  private provider: ethers.WebSocketProvider;
  private signer: ethers.Wallet;

  // Core modules
  private mempoolListener: MempoolListener;
  private decoder: TransactionDecoder;
  private classifier: OpportunityClassifier;
  private simulator: TransactionSimulator;
  private profitCalculator: ProfitCalculator;
  private gasStrategy: GasStrategyEngine;
  private flashLoanExecutor: FlashLoanExecutor;
  private executor: MEVExecutor;
  
  // Monitoring
  private metricsTracker: MetricsTracker;
  private killSwitch: KillSwitch;

  private isRunning = false;
  private lastHealthCheck = 0;

  constructor() {
    // Initialize provider and signer
    this.provider = new ethers.WebSocketProvider(this.config.rpc.wss);
    this.signer = new ethers.Wallet(this.config.executor.privateKey, this.provider);

    // Initialize modules
    this.decoder = new TransactionDecoder();
    this.classifier = new OpportunityClassifier();
    this.simulator = new TransactionSimulator(this.config.rpc.http);
    
    this.profitCalculator = new ProfitCalculator(
      this.config.thresholds.minProfitWei,
      this.config.thresholds.minProfitRatio,
      this.config.thresholds.maxSlippage
    );

    this.gasStrategy = new GasStrategyEngine(this.config.thresholds.maxGasRatio);

    // Initialize flash loan executor (requires contract deployment)
    const executorAbi: ethers.InterfaceAbi = [];
    this.flashLoanExecutor = new FlashLoanExecutor(
      this.provider,
      this.config.executor.address,
      executorAbi
    );

    this.executor = new MEVExecutor(
      this.provider,
      this.signer,
      this.config.flashbots.relayUrl,
      this.config.flashbots.authKey
    );

    this.metricsTracker = new MetricsTracker();
    this.killSwitch = new KillSwitch(
      this.metricsTracker,
      this.config.safety.killSwitchConsecutiveFailures,
      this.config.safety.enableKillSwitch
    );

    this.mempoolListener = new MempoolListener(
      this.config.rpc.wss,
      this.handlePendingTransaction.bind(this),
      this.config.mempool.minTxValueWei,
      this.config.mempool.minGasPriceGwei
    );

    logger.info('MEV Bot initialized');
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Bot already running');
      return;
    }

    logger.info('🚀 Starting MEV Bot...');
    this.isRunning = true;

    // Start health check
    this.startHealthCheck();

    // Start mempool listener
    await this.mempoolListener.start();

    logger.info('✅ MEV Bot is now running');
  }

  async stop(): Promise<void> {
    logger.info('🛑 Stopping MEV Bot...');
    this.isRunning = false;

    this.mempoolListener.stop();

    logger.info('MEV Bot stopped');
  }

  private async handlePendingTransaction(tx: PendingTransaction): Promise<void> {
    try {
      // Step 1: Decode transaction
      const decoded = this.decoder.decode(tx);
      if (!decoded) {
        return; // Not an economic transaction
      }

      // Step 2: Classify opportunity
      const opportunity = this.classifier.classify(decoded);
      this.metricsTracker.recordOpportunitySeen(opportunity.type);

      if (opportunity.type === OpportunityType.IGNORE) {
        return;
      }

      logger.debug(
        {
          type: opportunity.type,
          hash: tx.hash,
          urgency: opportunity.urgency,
        },
        'Opportunity detected'
      );

      // Step 3: Check kill switch
      const currentBlock = await this.provider.getBlockNumber();
      if (!this.killSwitch.checkAdvanced(currentBlock, this.lastHealthCheck)) {
        logger.warn('Kill switch active - skipping opportunity');
        return;
      }

      // Step 4: Build execution plan
      const plan = await this.buildExecutionPlan(opportunity);
      if (!plan) {
        return; // Not profitable
      }

      // Step 5: Execute
      await this.executeStrategy(plan);
    } catch (error) {
      logger.error({ error, txHash: tx.hash }, 'Error handling transaction');
    }
  }

  private async buildExecutionPlan(
    opportunity: any
  ): Promise<ExecutionPlan | null> {
    try {
      // Build transaction requests for our strategy
      const ourTxs = this.buildStrategyTransactions(opportunity);

      // Simulate to get profit
      const simulation = await this.simulator.simulate(opportunity, ourTxs);
      
      if (!simulation.success) {
        logger.debug({ reason: simulation.revertReason }, 'Simulation failed');
        return null;
      }

      // Calculate profit with all fees
      const currentBlock = await this.provider.getBlock('latest');
      const baseFee = currentBlock?.baseFeePerGas || 30000000000n;
      
      const profit = this.profitCalculator.calculate(
        simulation,
        baseFee,
        opportunity.size
      );

      if (!profit || !this.profitCalculator.isProfitable(profit)) {
        logger.debug({ profit }, 'Not profitable after fees');
        return null;
      }

      // Calculate gas strategy
      const gasStrategy = await this.gasStrategy.calculateGasStrategy(
        opportunity,
        profit.netProfit,
        baseFee
      );

      if (!this.gasStrategy.validateStrategy(gasStrategy, profit.netProfit)) {
        logger.debug('Gas strategy invalid');
        return null;
      }

      // Determine execution path
      const executionPath = this.executor.selectExecutionPath({
        opportunity,
        profit,
        executionPath: 'public',
        gasStrategy,
        steps: [],
      });

      // Build complete execution plan
      const plan: ExecutionPlan = {
        opportunity,
        profit,
        executionPath,
        gasStrategy,
        flashLoanProvider: this.flashLoanExecutor.selectBestProvider(opportunity.size) as 'aave' | 'balancer' | 'uniswap-v3',
        steps: this.buildExecutionSteps(opportunity),
      };

      logger.info(
        {
          type: opportunity.type,
          profit: profit.netProfit,
          path: executionPath,
        },
        'Execution plan created'
      );

      return plan;
    } catch (error) {
      logger.error({ error }, 'Failed to build execution plan');
      return null;
    }
  }

  private buildStrategyTransactions(opportunity: any): ethers.TransactionRequest[] {
    // Build mock transactions for simulation
    // In reality, these would be proper swap/arbitrage transactions
    return [
      {
        to: opportunity.tx.to,
        data: '0x',
        value: 0n,
      },
    ];
  }

  private buildExecutionSteps(opportunity: any): any[] {
    // Build execution steps based on opportunity type
    return [
      {
        type: 'swap',
        protocol: opportunity.protocols[0] || 'UniswapV2',
        params: {},
      },
    ];
  }

  private async executeStrategy(plan: ExecutionPlan): Promise<void> {
    try {
      const receipt = await this.executor.execute(plan);

      const success = receipt.status === 1;
      const gasSpent = receipt.gasUsed * (receipt.gasPrice || 0n);

      this.metricsTracker.recordExecution(
        plan.opportunity.type,
        success,
        success ? plan.profit.netProfit : 0n,
        gasSpent
      );

      if (success) {
        logger.info(
          {
            hash: receipt.hash,
            profit: plan.profit.netProfit,
            gas: gasSpent,
          },
          '✅ Strategy executed successfully'
        );
      } else {
        logger.error({ hash: receipt.hash }, '❌ Strategy execution failed');
      }
    } catch (error) {
      logger.error({ error, plan }, 'Execution error');
      
      this.metricsTracker.recordExecution(
        plan.opportunity.type,
        false,
        0n,
        0n
      );
    }
  }

  private startHealthCheck(): void {
    setInterval(async () => {
      try {
        const block = await this.provider.getBlockNumber();
        this.lastHealthCheck = block;
        
        logger.debug({ block }, 'Health check');
      } catch (error) {
        logger.error({ error }, 'Health check failed');
      }
    }, 10000); // Every 10 seconds
  }

  // Get current metrics
  getMetrics() {
    return this.metricsTracker.getMetrics();
  }

  // Get kill switch status
  getKillSwitchStatus() {
    return this.killSwitch.getStatus();
  }
}
