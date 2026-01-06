import { ethers } from 'ethers';
import { Opportunity, SimulationResult } from '../types';
import { logger } from '../utils/logger';

export class TransactionSimulator {
  private provider: ethers.JsonRpcProvider;

  constructor(rpcUrl: string) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl);
  }

  async simulate(opportunity: Opportunity, ourTxs: ethers.TransactionRequest[]): Promise<SimulationResult> {
    try {
      // Get current block for state forking
      const currentBlock = await this.provider.getBlockNumber();
      
      logger.debug({ block: currentBlock, oppType: opportunity.type }, 'Starting simulation');

      // Simulate victim transaction first
      const victimResult = await this.simulateSingleTx(opportunity.tx, currentBlock);
      
      if (!victimResult.success) {
        return {
          success: false,
          profitWei: 0n,
          gasUsed: 0n,
          newBalances: new Map(),
          revertReason: 'Victim transaction would revert',
        };
      }

      // Simulate our transactions in order
      let totalGasUsed = 0n;
      const balancesBefore = await this.getBalances(ourTxs, currentBlock);

      for (const ourTx of ourTxs) {
        const result = await this.simulateSingleTx(ourTx, currentBlock);
        
        if (!result.success) {
          return {
            success: false,
            profitWei: 0n,
            gasUsed: totalGasUsed,
            newBalances: new Map(),
            revertReason: result.revertReason || 'Our transaction would revert',
          };
        }

        totalGasUsed += result.gasUsed;
      }

      // Get final balances
      const balancesAfter = await this.getBalances(ourTxs, currentBlock + 1);

      // Calculate profit
      const profit = this.calculateProfit(balancesBefore, balancesAfter);

      return {
        success: true,
        profitWei: profit,
        gasUsed: totalGasUsed,
        newBalances: balancesAfter,
      };
    } catch (error) {
      logger.error({ error, opportunity: opportunity.type }, 'Simulation failed');
      
      return {
        success: false,
        profitWei: 0n,
        gasUsed: 0n,
        newBalances: new Map(),
        revertReason: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  private async simulateSingleTx(
    tx: ethers.TransactionRequest,
    _atBlock: number
  ): Promise<{ success: boolean; gasUsed: bigint; revertReason?: string }> {
    try {
      // Use eth_call to simulate the transaction
      await this.provider.call(tx);

      // If call succeeds, estimate gas
      const gasEstimate = await this.provider.estimateGas(tx);

      return {
        success: true,
        gasUsed: gasEstimate,
      };
    } catch (error: any) {
      // Extract revert reason if available
      let revertReason = 'Unknown revert';
      
      if (error.data) {
        try {
          // Try to decode revert reason
          revertReason = ethers.toUtf8String('0x' + error.data.slice(138));
        } catch {
          revertReason = error.data;
        }
      } else if (error.message) {
        revertReason = error.message;
      }

      return {
        success: false,
        gasUsed: 0n,
        revertReason,
      };
    }
  }

  private async getBalances(
    txs: ethers.TransactionRequest[],
    atBlock: number
  ): Promise<Map<string, bigint>> {
    const balances = new Map<string, bigint>();

    // Get ETH balance for all involved addresses
    for (const tx of txs) {
      if (tx.from) {
        const balance = await this.provider.getBalance(tx.from, atBlock);
        balances.set(`${tx.from}-ETH`, balance);
      }
    }

    // In a real implementation, also get token balances
    // This would require knowing which tokens are involved and calling balanceOf

    return balances;
  }

  private calculateProfit(
    balancesBefore: Map<string, bigint>,
    balancesAfter: Map<string, bigint>
  ): bigint {
    let totalProfit = 0n;

    // Calculate ETH profit
    for (const [key, balanceAfter] of balancesAfter.entries()) {
      const balanceBefore = balancesBefore.get(key) || 0n;
      const profit = balanceAfter - balanceBefore;
      totalProfit += profit;
    }

    return totalProfit;
  }

  // Simulate with state override (advanced)
  async simulateWithStateOverride(
    opportunity: Opportunity,
    ourTxs: ethers.TransactionRequest[],
    _stateOverrides: Record<string, any>
  ): Promise<SimulationResult> {
    // This would use eth_call with state override parameter
    // Useful for testing different scenarios (e.g., different pool reserves)
    
    // Not all RPC providers support this, but Foundry/Anvil does
    logger.warn('State override simulation not fully implemented');
    
    return this.simulate(opportunity, ourTxs);
  }

  // Helper: Simulate on a local fork (Foundry/Anvil)
  async simulateOnFork(
    forkRpcUrl: string,
    opportunity: Opportunity,
    ourTxs: ethers.TransactionRequest[]
  ): Promise<SimulationResult> {
    // Create temporary provider for fork
    const forkProvider = new ethers.JsonRpcProvider(forkRpcUrl);
    const originalProvider = this.provider;
    
    try {
      this.provider = forkProvider;
      return await this.simulate(opportunity, ourTxs);
    } finally {
      this.provider = originalProvider;
    }
  }
}
