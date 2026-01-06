import { ethers } from 'ethers';
// @ts-ignore - Flashbots types may not be perfect
import { FlashbotsProvider } from '@flashbots/ethers-provider-bundle';
import { ExecutionPlan } from '../types';
import { logger } from '../utils/logger';

export class MEVExecutor {
  private flashbotsProvider: FlashbotsProvider | null = null;

  constructor(
    private provider: ethers.Provider,
    private signer: ethers.Signer,
    private flashbotsRelayUrl: string,
    private flashbotsAuthKey: string
  ) {
    this.initializeFlashbots();
  }

  private async initializeFlashbots(): Promise<void> {
    try {
      const authSigner = new ethers.Wallet(this.flashbotsAuthKey);
      
      this.flashbotsProvider = await FlashbotsProvider.create(
        this.provider,
        authSigner,
        this.flashbotsRelayUrl
      );

      logger.info('Flashbots provider initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize Flashbots');
    }
  }

  async execute(plan: ExecutionPlan): Promise<ethers.TransactionReceipt> {
    logger.info(
      {
        type: plan.opportunity.type,
        profit: plan.profit.netProfit,
        path: plan.executionPath,
      },
      'Executing MEV strategy'
    );

    switch (plan.executionPath) {
      case 'public':
        return await this.executePublic(plan);
      
      case 'flashbots':
        return await this.executeFlashbots(plan);
      
      case 'bundle':
        return await this.executeBundle(plan);
      
      default:
        throw new Error(`Unknown execution path: ${plan.executionPath}`);
    }
  }

  private async executePublic(plan: ExecutionPlan): Promise<ethers.TransactionReceipt> {
    logger.info('Executing via public mempool');

    // Build transaction
    const tx = await this.buildTransaction(plan);

    // Send to mempool
    const response = await this.signer.sendTransaction(tx);
    logger.info({ hash: response.hash }, 'Transaction sent to public mempool');

    // Wait for confirmation
    const receipt = await response.wait();
    
    if (!receipt) {
      throw new Error('Transaction receipt is null');
    }

    return receipt;
  }

  private async executeFlashbots(
    plan: ExecutionPlan
  ): Promise<ethers.TransactionReceipt> {
    if (!this.flashbotsProvider) {
      throw new Error('Flashbots provider not initialized');
    }

    logger.info('Executing via Flashbots');

    const tx = await this.buildTransaction(plan);

    // Get current block
    const currentBlock = await this.provider.getBlockNumber();
    const targetBlock = currentBlock + 1;

    // Create bundle
    const signedBundle = await this.flashbotsProvider.signBundle([
      { signer: this.signer, transaction: tx },
    ]);

    // Simulate bundle first
    const simulation = await this.flashbotsProvider.simulate(
      signedBundle,
      targetBlock
    );

    if ('error' in simulation) {
      throw new Error(`Simulation failed: ${simulation.error.message}`);
    }

    logger.debug({ simulation }, 'Bundle simulation successful');

    // Send bundle
    const bundleReceipt = await this.flashbotsProvider.sendRawBundle(
      signedBundle,
      targetBlock
    );

    logger.info({ targetBlock }, 'Bundle sent to Flashbots');

    // Wait for inclusion
    const receipt = await this.waitForBundleInclusion(bundleReceipt, targetBlock);

    return receipt;
  }

  private async executeBundle(plan: ExecutionPlan): Promise<ethers.TransactionReceipt> {
    if (!this.flashbotsProvider) {
      throw new Error('Flashbots provider not initialized');
    }

    logger.info('Executing as bundle with victim transaction');

    // Build our transactions (front-run and back-run for sandwich)
    const ourTxs = await this.buildBundleTransactions(plan);

    const currentBlock = await this.provider.getBlockNumber();
    const targetBlock = currentBlock + 1;

    // Create bundle including victim transaction
    // Note: In practice, you'd include the victim's pending tx
    const bundle = ourTxs.map((tx) => ({
      signer: this.signer,
      transaction: tx,
    }));

    const signedBundle = await this.flashbotsProvider.signBundle(bundle);

    // Simulate
    const simulation = await this.flashbotsProvider.simulate(
      signedBundle,
      targetBlock
    );

    if ('error' in simulation) {
      throw new Error(`Bundle simulation failed: ${simulation.error.message}`);
    }

    // Send bundle
    const bundleReceipt = await this.flashbotsProvider.sendRawBundle(
      signedBundle,
      targetBlock
    );

    logger.info({ targetBlock, bundleSize: bundle.length }, 'Bundle sent');

    return await this.waitForBundleInclusion(bundleReceipt, targetBlock);
  }

  private async buildTransaction(plan: ExecutionPlan): Promise<ethers.TransactionRequest> {
    // Build transaction from execution plan
    return {
      to: plan.steps[0].params.to || ethers.ZeroAddress,
      data: plan.steps[0].params.data || '0x',
      value: plan.opportunity.tx.value || 0n,
      gasLimit: plan.gasStrategy.gasLimit,
      maxFeePerGas: plan.gasStrategy.maxFeePerGas,
      maxPriorityFeePerGas: plan.gasStrategy.maxPriorityFee,
      type: 2,
    };
  }

  private async buildBundleTransactions(
    plan: ExecutionPlan
  ): Promise<ethers.TransactionRequest[]> {
    // For sandwich attacks, we need front-run and back-run
    const transactions: ethers.TransactionRequest[] = [];

    if (plan.opportunity.type === 'SANDWICH') {
      // Front-run transaction (buy)
      transactions.push(await this.buildTransaction(plan));

      // Victim transaction would go here (from mempool)
      
      // Back-run transaction (sell)
      transactions.push(await this.buildTransaction(plan));
    } else {
      transactions.push(await this.buildTransaction(plan));
    }

    return transactions;
  }

  private async waitForBundleInclusion(
    bundleReceipt: any,
    targetBlock: number
  ): Promise<ethers.TransactionReceipt> {
    // Wait for bundle to be included
    const maxWaitBlocks = 3;

    for (let i = 0; i < maxWaitBlocks; i++) {
      const currentBlock = await this.provider.getBlockNumber();
      
      if (currentBlock < targetBlock + i) {
        await this.waitForBlock(targetBlock + i);
      }

      const resolution = await bundleReceipt.wait();
      
      if (resolution === 0) {
        logger.info({ block: targetBlock + i }, 'Bundle included');
        
        // Get transaction receipt
        // Note: This is simplified - you'd need to track your tx hash
        const receipt = await this.provider.getTransactionReceipt(bundleReceipt.bundleHash);
        
        if (!receipt) {
          throw new Error('Could not get transaction receipt');
        }
        
        return receipt as ethers.TransactionReceipt;
      } else if (resolution === 1) {
        logger.warn({ block: targetBlock + i }, 'Bundle not included, retrying');
      }
    }

    throw new Error('Bundle was not included after max wait time');
  }

  private async waitForBlock(blockNumber: number): Promise<void> {
    return new Promise((resolve) => {
      const checkBlock = async () => {
        const current = await this.provider.getBlockNumber();
        if (current >= blockNumber) {
          resolve();
        } else {
          setTimeout(checkBlock, 1000);
        }
      };
      checkBlock();
    });
  }

  // Determine best execution path
  selectExecutionPath(plan: ExecutionPlan): 'public' | 'flashbots' | 'bundle' {
    // High profit opportunities should go through Flashbots to avoid front-running
    if (plan.profit.netProfit > 1000000000000000000n) {
      // > 1 ETH
      return 'flashbots';
    }

    // Sandwich attacks must be bundled
    if (plan.opportunity.type === 'SANDWICH') {
      return 'bundle';
    }

    // Time-sensitive opportunities
    if (plan.opportunity.urgency === 'high') {
      return 'flashbots';
    }

    // Low-value, low-competition opportunities can go public
    return 'public';
  }
}
