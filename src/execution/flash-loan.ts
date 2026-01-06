import { ethers } from 'ethers';
import { ExecutionPlan } from '../types';
import { logger } from '../utils/logger';

export interface FlashLoanProvider {
  name: string;
  address: string;
  fee: number; // in basis points
}

export class FlashLoanExecutor {
  private providers: Map<string, FlashLoanProvider> = new Map();
  private executorContract: ethers.Contract | null = null;

  constructor(
    _provider: ethers.Provider,
    private executorAddress: string,
    private executorAbi: ethers.InterfaceAbi
  ) {
    this.initializeProviders();
    this.executorContract = new ethers.Contract(
      executorAddress,
      this.executorAbi,
      _provider
    );
  }

  private initializeProviders(): void {
    // Aave V2
    this.providers.set('aave', {
      name: 'Aave V2',
      address: '0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9',
      fee: 9, // 0.09%
    });

    // Balancer V2
    this.providers.set('balancer', {
      name: 'Balancer V2',
      address: '0xBA12222222228d8Ba445958a75a0704d566BF2C8',
      fee: 0, // 0%
    });

    // Uniswap V3 (varies by pool)
    this.providers.set('uniswap-v3', {
      name: 'Uniswap V3',
      address: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
      fee: 0, // 0% (but pays swap fee)
    });
  }

  async executeWithFlashLoan(
    plan: ExecutionPlan,
    signer: ethers.Signer
  ): Promise<ethers.TransactionReceipt> {
    const provider = plan.flashLoanProvider || 'balancer'; // Prefer zero-fee
    const flashLoanProvider = this.providers.get(provider);

    if (!flashLoanProvider) {
      throw new Error(`Unknown flash loan provider: ${provider}`);
    }

    logger.info(
      {
        provider: flashLoanProvider.name,
        profit: plan.profit.netProfit,
        type: plan.opportunity.type,
      },
      'Executing flash loan strategy'
    );

    // Build flash loan transaction
    const tx = await this.buildFlashLoanTx(plan, flashLoanProvider, signer);

    // Send transaction
    const response = await signer.sendTransaction(tx);
    logger.info({ hash: response.hash }, 'Flash loan transaction sent');

    // Wait for confirmation
    const receipt = await response.wait();
    
    if (!receipt) {
      throw new Error('Transaction receipt is null');
    }

    logger.info(
      {
        hash: receipt.hash,
        gasUsed: receipt.gasUsed,
        status: receipt.status,
      },
      'Flash loan transaction confirmed'
    );

    return receipt;
  }

  private async buildFlashLoanTx(
    plan: ExecutionPlan,
    provider: FlashLoanProvider,
    _signer: ethers.Signer
  ): Promise<ethers.TransactionRequest> {
    if (!this.executorContract) {
      throw new Error('Executor contract not initialized');
    }

    // Encode the execution steps as calldata
    const executionData = this.encodeExecutionSteps(plan);

    // Build transaction based on provider
    let txData: string;

    if (provider.name === 'Aave V2') {
      txData = await this.buildAaveFlashLoan(plan, executionData);
    } else if (provider.name === 'Balancer V2') {
      txData = await this.buildBalancerFlashLoan(plan, executionData);
    } else {
      txData = await this.buildUniswapV3FlashLoan(plan, executionData);
    }

    return {
      to: this.executorAddress,
      data: txData,
      gasLimit: plan.gasStrategy.gasLimit,
      maxFeePerGas: plan.gasStrategy.maxFeePerGas,
      maxPriorityFeePerGas: plan.gasStrategy.maxPriorityFee,
      type: 2, // EIP-1559
    };
  }

  private async buildAaveFlashLoan(
    plan: ExecutionPlan,
    executionData: string
  ): Promise<string> {
    if (!this.executorContract) {
      throw new Error('Executor contract not initialized');
    }

    // Get token addresses and amounts
    const tokens = plan.opportunity.tokens;
    const amounts = [plan.opportunity.size]; // Borrow amount

    // Aave flash loan interface
    // flashLoan(address receiverAddress, address[] assets, uint256[] amounts, bytes params)
    return this.executorContract.interface.encodeFunctionData('executeAaveFlashLoan', [
      tokens,
      amounts,
      executionData,
    ]);
  }

  private async buildBalancerFlashLoan(
    plan: ExecutionPlan,
    executionData: string
  ): Promise<string> {
    if (!this.executorContract) {
      throw new Error('Executor contract not initialized');
    }

    const tokens = plan.opportunity.tokens;
    const amounts = [plan.opportunity.size];

    // Balancer flash loan interface
    // flashLoan(address recipient, address[] tokens, uint256[] amounts, bytes userData)
    return this.executorContract.interface.encodeFunctionData(
      'executeBalancerFlashLoan',
      [tokens, amounts, executionData]
    );
  }

  private async buildUniswapV3FlashLoan(
    plan: ExecutionPlan,
    executionData: string
  ): Promise<string> {
    if (!this.executorContract) {
      throw new Error('Executor contract not initialized');
    }

    // Uniswap V3 uses flash from pool
    // This is more complex as you need to specify the pool
    
    return this.executorContract.interface.encodeFunctionData(
      'executeUniswapV3Flash',
      [plan.opportunity.tokens[0], plan.opportunity.size, executionData]
    );
  }

  private encodeExecutionSteps(plan: ExecutionPlan): string {
    // Encode each step as a call
    const encodedSteps: string[] = [];

    for (const step of plan.steps) {
      switch (step.type) {
        case 'swap':
          encodedSteps.push(this.encodeSwap(step.protocol, step.params));
          break;
        case 'liquidate':
          encodedSteps.push(this.encodeLiquidation(step.protocol, step.params));
          break;
        case 'transfer':
          encodedSteps.push(this.encodeTransfer(step.params));
          break;
      }
    }

    // Pack into bytes
    return ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes[]'],
      [encodedSteps]
    );
  }

  private encodeSwap(_protocol: string, params: any): string {
    // Encode swap based on protocol
    // This is simplified - real implementation would handle each protocol
    
    const swapInterface = new ethers.Interface([
      'function swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut)',
    ]);

    return swapInterface.encodeFunctionData('swap', [
      params.tokenIn,
      params.tokenOut,
      params.amountIn,
      params.minAmountOut,
    ]);
  }

  private encodeLiquidation(_protocol: string, params: any): string {
    const liquidateInterface = new ethers.Interface([
      'function liquidate(address user, address collateral, address debt, uint256 amount)',
    ]);

    return liquidateInterface.encodeFunctionData('liquidate', [
      params.user,
      params.collateral,
      params.debt,
      params.amount,
    ]);
  }

  private encodeTransfer(params: any): string {
    const transferInterface = new ethers.Interface([
      'function transfer(address to, uint256 amount)',
    ]);

    return transferInterface.encodeFunctionData('transfer', [params.to, params.amount]);
  }

  // Estimate total cost including flash loan fee
  estimateTotalCost(amount: bigint, provider: string): bigint {
    const flashLoanProvider = this.providers.get(provider);
    if (!flashLoanProvider) {
      return amount;
    }

    const feeBasisPoints = BigInt(flashLoanProvider.fee);
    const fee = (amount * feeBasisPoints) / 10000n;
    
    return amount + fee;
  }

  // Choose best provider based on amount and fees
  selectBestProvider(amount: bigint): string {
    let bestProvider = 'balancer';
    let lowestCost = this.estimateTotalCost(amount, 'balancer');

    for (const name of this.providers.keys()) {
      const cost = this.estimateTotalCost(amount, name);
      if (cost < lowestCost) {
        lowestCost = cost;
        bestProvider = name;
      }
    }

    return bestProvider;
  }
}
